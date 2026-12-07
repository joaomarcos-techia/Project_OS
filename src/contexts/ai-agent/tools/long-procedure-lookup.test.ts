/**
 * QORO-1202-07 A2 (QA1 D4) — procedimentos longos nos quatro caminhos que conferem instantes pedidos:
 * prepare_appointment (instante e candidatos) e reschedule_appointment (instante e candidatos).
 *
 * A agenda sintética aplica o contrato A2 da busca: só devolve o slot que cabe inteiro em [from, to)
 * e começa no piso ou depois. Assim o teste falha se um caminho voltar a pedir um período que corta o
 * fim do slot (a antiga janela ±1h perdia um slot de 90 min). O casamento pelo início segue com
 * tolerância menor que 60 s.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Tx } from '@/lib/db';

import type * as PendingActionModule from '../internal/pending-action';

const mocks = vi.hoisted(() => ({
  listSlots: vi.fn(),
  listProcedures: vi.fn(),
  lookupAppointment: vi.fn(),
  proposePendingAction: vi.fn(),
}));

vi.mock('@/contexts/scheduling', () => ({
  schedulingApiV1: {
    listSlots: mocks.listSlots,
    listProcedures: mocks.listProcedures,
    lookupAppointment: mocks.lookupAppointment,
  },
}));
vi.mock('../internal/pending-action', async (importOriginal) => ({
  ...(await importOriginal<typeof PendingActionModule>()),
  proposePendingAction: mocks.proposePendingAction,
}));
vi.mock('@/contexts/payments', () => ({
  paymentsApiV1: { previewDepositForBooking: async () => null },
}));

import './prepare-appointment';
import './reschedule-appointment';
import { getTool, type ToolContext } from './registry';

const CLINIC = '11111111-1111-4111-8111-111111111111';
const PATIENT = '77777777-7777-4777-8777-777777777777';
const PROCEDURE = '55555555-5555-4555-8555-555555555555';
const DOCTOR = '66666666-6666-4666-8666-666666666666';
const APPOINTMENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
// Quinta 03/12/2026 09h em São Paulo (UTC-3, sem horário de verão). "Amanhã" = sexta 04/12.
const NOW = new Date('2026-12-03T12:00:00.000Z');
const sp = (hm: string) => new Date(`2026-12-04T${hm}-03:00`);
// Instante do modelo que não coincide com nenhum candidato nem com a hora deles: mantém o modo
// candidatos no reagendamento (reconcileRequestedTime colapsa em instante quando coincide).
const MODEL_ELSEWHERE = '2026-12-20T10:00:00-03:00';

const ctx: ToolContext = {
  tx: {} as Tx,
  clinicId: CLINIC,
  conversationId: '22222222-2222-4222-8222-222222222222',
  eventId: '33333333-3333-4333-8333-333333333333',
  aiRequestId: '44444444-4444-4444-8444-444444444444',
  patientId: PATIENT,
  patientNome: 'Paciente Fictícia',
  identityAmbiguous: false,
  verifiedPhone: '5511999990000',
  currentMessage: 'quero marcar',
  canScheduleAnonymous: false,
  maxDaysAhead: 30,
  clinicTimeZone: 'America/Sao_Paulo',
  pendingAppointmentProcedureName: null,
  canDisclosePayments: false,
};

/** Agenda com o contrato A2: slot inteiro dentro de [from, to) e início no piso ou depois. */
function agenda(starts: Date[], durationMin: number) {
  mocks.listSlots.mockImplementation(async (opts: { from: Date; to: Date; notBefore?: Date }) =>
    starts
      .map((start) => ({ start, end: new Date(start.getTime() + durationMin * 60_000) }))
      .filter(
        ({ start, end }) =>
          start >= opts.from && end <= opts.to && (!opts.notBefore || start >= opts.notBefore),
      )
      .map(({ start, end }) => ({
        doctorId: DOCTOR,
        unitId: null,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        durationMin,
      })),
  );
}

const prepare = (input: { scheduled_at?: string }, message = 'quero marcar') =>
  getTool('prepare_appointment')!.handler(input, { ...ctx, currentMessage: message });
const reschedule = (newAt: string, message = 'quero remarcar a consulta') =>
  getTool('reschedule_appointment')!.handler(
    { appointment_id: APPOINTMENT, new_scheduled_at: newAt },
    { ...ctx, currentMessage: message },
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
  mocks.proposePendingAction.mockImplementation(
    async (_tx: unknown, args: { summary: string; payload: { type: string } }) => ({
      id: '88888888-8888-4888-8888-888888888888',
      action: args.payload.type,
      summary: args.summary,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    }),
  );
  mocks.lookupAppointment.mockResolvedValue({
    id: APPOINTMENT,
    patientId: PATIENT,
    doctorId: DOCTOR,
    procedureId: PROCEDURE,
    scheduledAt: '2026-12-10T13:00:00.000Z',
    status: 'agendado',
    currentDoctorNome: 'Dra. Fictícia',
    snapshotDoctorNome: 'Dra. Fictícia',
    snapshotProcedureName: 'Procedimento Longo',
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each([90, 480])('procedimento de %i min', (durationMin) => {
  beforeEach(() => {
    mocks.listProcedures.mockResolvedValue([
      {
        id: PROCEDURE,
        descricao: 'Procedimento Longo',
        categoria: null,
        valorPadrao: 500,
        duracaoPadraoMin: durationMin,
      },
    ]);
  });

  it('prepare, instante: acha o slot que começa no horário pedido', async () => {
    agenda([sp('10:00:00')], durationMin);
    const out = await prepare({ scheduled_at: sp('10:00:00').toISOString() });
    expect(out).toMatchObject({ status: 'appointment_prepared' });
    expect((out as { summary: string }).summary).toContain('10:00');
  });

  it('prepare, candidatos: só um existe na agenda → prepara esse', async () => {
    agenda([sp('15:00:00')], durationMin);
    const out = await prepare({}, 'pode ser amanhã às 3');
    expect(out).toMatchObject({ status: 'appointment_prepared' });
    expect((out as { summary: string }).summary).toContain('15:00');
  });

  it('prepare, candidatos: os dois existem → pergunta', async () => {
    agenda([sp('03:00:00'), sp('15:00:00')], durationMin);
    const out = await prepare({}, 'pode ser amanhã às 3');
    expect(out).toMatchObject({ status: 'appointment_information_required' });
  });

  it('reschedule, instante: acha o slot que começa no horário pedido', async () => {
    agenda([sp('10:00:00')], durationMin);
    const out = await reschedule('2026-12-04T10:00:00-03:00');
    expect(out).toMatchObject({ status: 'appointment_prepared' });
    expect((out as { summary: string }).summary).toContain('04/12/2026 às 10:00');
  });

  it('reschedule, candidatos: só um existe na agenda → prepara esse', async () => {
    agenda([sp('15:00:00')], durationMin);
    const out = await reschedule(MODEL_ELSEWHERE, 'pode ser amanhã às 3');
    expect(out).toMatchObject({ status: 'appointment_prepared' });
    expect((out as { summary: string }).summary).toContain('04/12/2026 às 15:00');
  });

  it('reschedule, candidatos: os dois existem → pergunta', async () => {
    agenda([sp('03:00:00'), sp('15:00:00')], durationMin);
    const out = await reschedule(MODEL_ELSEWHERE, 'pode ser amanhã às 3');
    expect(out).toMatchObject({ status: 'appointment_information_required' });
  });
});

describe('tolerância de início (< 60 s) com procedimento de 90 min', () => {
  beforeEach(() => {
    mocks.listProcedures.mockResolvedValue([
      {
        id: PROCEDURE,
        descricao: 'Procedimento Longo',
        categoria: null,
        valorPadrao: 500,
        duracaoPadraoMin: 90,
      },
    ]);
  });

  it('slot 30 s antes do horário pedido ainda casa (prepare e reschedule)', async () => {
    agenda([sp('09:59:30')], 90);
    expect(await prepare({ scheduled_at: sp('10:00:00').toISOString() })).toMatchObject({
      status: 'appointment_prepared',
    });
    expect(await reschedule('2026-12-04T10:00:00-03:00')).toMatchObject({
      status: 'appointment_prepared',
    });
  });

  it('slot 61 s depois do horário pedido não casa (prepare e reschedule)', async () => {
    agenda([sp('10:01:01')], 90);
    expect(await prepare({ scheduled_at: sp('10:00:00').toISOString() })).toMatchObject({
      status: 'appointment_unavailable',
    });
    expect(await reschedule('2026-12-04T10:00:00-03:00')).toMatchObject({
      status: 'appointment_unavailable',
    });
  });
});
