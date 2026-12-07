import { beforeEach, describe, expect, it, vi } from 'vitest';

// Conversor de fuso real (`slot-resolver`): é ele que transformaria 31/09 em 01/10.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/contexts/ai-agent/queries', () => ({ getFailedJobChargeRef: vi.fn() }));
vi.mock('@/contexts/payments', () => ({ paymentsApiV1: { getPayableCharge: vi.fn() } }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: vi.fn() } }));
vi.mock('@/contexts/patient/queries', () => ({
  getPatientSummaryById: vi.fn(),
  listPatients: vi.fn(),
}));
vi.mock('@/contexts/scheduling/actions', () => ({
  cancelRecurringSeries: vi.fn(),
  createAppointment: vi.fn(),
  createDoctorAbsence: vi.fn(),
  createRecurringAppointments: vi.fn(),
  createWalkInAppointment: vi.fn(),
  recoverAppointment: vi.fn(),
}));
vi.mock('@/contexts/scheduling/queries', () => ({
  listAppointments: vi.fn(),
  getProcedure: vi.fn(),
}));
vi.mock('@/contexts/tenancy/queries', () => ({ getClinicTimezone: vi.fn() }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireCachedPermission: vi.fn(),
  requireClinicId: vi.fn(),
  requireUser: vi.fn(),
}));

import { getPatientSummaryById } from '@/contexts/patient/queries';
import {
  createAppointment,
  createDoctorAbsence,
  createRecurringAppointments,
  createWalkInAppointment,
} from '@/contexts/scheduling/actions';
import { getProcedure, listAppointments } from '@/contexts/scheduling/queries';
import { getClinicTimezone } from '@/contexts/tenancy/queries';
import { requireCachedPermission, requireClinicId, requireUser } from '@/lib/auth/tenant-context';

import { criarAtendimento, criarAusenciaMedicaAction } from './actions';

const base = {
  patientId: 'paciente-ficticio',
  procedureId: 'procedimento-ficticio',
  doctorId: 'profissional-ficticio',
};
const agendar = (date: string, time = '09:00') =>
  criarAtendimento({ ...base, modo: 'agendar', date, time });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ userId: 'recepcao-ficticia' } as never);
  vi.mocked(requireCachedPermission).mockResolvedValue(undefined as never);
  vi.mocked(requireClinicId).mockResolvedValue('clinica-ficticia');
  vi.mocked(getPatientSummaryById).mockResolvedValue({ nome: 'Pessoa Fictícia' } as never);
  vi.mocked(getProcedure).mockResolvedValue({ id: 'procedimento-ficticio' } as never);
  vi.mocked(getClinicTimezone).mockResolvedValue('America/Sao_Paulo');
  vi.mocked(listAppointments).mockResolvedValue([]);
  vi.mocked(createAppointment).mockResolvedValue({
    id: 'atendimento-ficticio',
    scheduledAt: '2026-01-01T12:00:00.000Z',
  } as never);
});

describe('criarAtendimento recusa dia ou hora inexistente antes de gravar', () => {
  it.each([
    ['31/09 (caso da Íris)', '2026-09-31', '09:00'],
    ['29/02 fora de ano bissexto', '2026-02-29', '09:00'],
    ['31/04', '2026-04-31', '09:00'],
    ['mês 13', '2026-13-01', '09:00'],
    ['dia 00', '2026-10-00', '09:00'],
    ['hora 24', '2026-10-01', '24:00'],
    ['minuto 60', '2026-10-01', '09:60'],
  ])('%s', async (_case, date, time) => {
    await expect(agendar(date, time)).resolves.toEqual({
      ok: false,
      message: 'Informe data e hora válidas.',
    });
    expect(createAppointment).not.toHaveBeenCalled();
    expect(createRecurringAppointments).not.toHaveBeenCalled();
    // Nem a consulta de duplicidade, que leria outro dia.
    expect(listAppointments).not.toHaveBeenCalled();
    expect(getPatientSummaryById).not.toHaveBeenCalled();
  });

  it('recorrência com dia inexistente também não grava', async () => {
    const res = await criarAtendimento({
      ...base,
      modo: 'agendar',
      date: '2026-09-31',
      time: '09:00',
      recurrence: { intervalWeeks: 1, occurrences: 4 },
    });
    expect(res).toEqual({ ok: false, message: 'Informe data e hora válidas.' });
    expect(createRecurringAppointments).not.toHaveBeenCalled();
  });

  it.each([
    ['29/02 em ano bissexto', '2028-02-29', '2028-02-29T12:00:00.000Z'],
    ['30/09', '2026-09-30', '2026-09-30T12:00:00.000Z'],
    ['31/12, virada de ano', '2026-12-31', '2026-12-31T12:00:00.000Z'],
  ])('controle: %s grava no mesmo dia, 09h de São Paulo', async (_case, date, instant) => {
    await expect(agendar(date)).resolves.toMatchObject({ ok: true, modo: 'agendar' });
    expect(createAppointment).toHaveBeenCalledOnce();
    expect(createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ scheduledAt: instant }),
      expect.any(String),
    );
  });

  it('controle: encaixe não usa data e continua gravando', async () => {
    vi.mocked(createWalkInAppointment).mockResolvedValue({
      id: 'encaixe-ficticio',
      scheduledAt: '2026-01-01T12:00:00.000Z',
    } as never);
    await expect(criarAtendimento({ ...base, modo: 'agora' })).resolves.toMatchObject({
      ok: true,
      modo: 'agora',
    });
    expect(createWalkInAppointment).toHaveBeenCalledOnce();
  });
});

describe('checagem de duplicidade usa o dia de calendário da clínica', () => {
  it.each([
    [
      'NY · dia de 23 h',
      'America/New_York',
      '2027-03-14',
      '2027-03-14T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
    ],
    [
      'NY · dia de 25 h',
      'America/New_York',
      '2027-11-07',
      '2027-11-07T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
    ],
    [
      'SP · dia comum',
      'America/Sao_Paulo',
      '2026-12-03',
      '2026-12-03T03:00:00.000Z',
      '2026-12-04T03:00:00.000Z',
    ],
  ])('%s', async (_case, tz, date, from, to) => {
    vi.mocked(getClinicTimezone).mockResolvedValue(tz);
    await agendar(date, '10:00');
    const filter = vi.mocked(listAppointments).mock.calls[0]![1]!;
    expect([filter.from?.toISOString(), filter.to?.toISOString()]).toEqual([from, to]);
  });
});

describe('hora que o fuso pula na virada do horário de verão', () => {
  it('criação direta de 02:30 em 14/03/2027 em Nova York é recusada antes de gravar', async () => {
    vi.mocked(getClinicTimezone).mockResolvedValue('America/New_York');
    await expect(agendar('2027-03-14', '02:30')).resolves.toEqual({
      ok: false,
      message: 'Esse horário não existe no fuso da clínica por causa da mudança de horário.',
    });
    expect(listAppointments).not.toHaveBeenCalled();
    expect(createAppointment).not.toHaveBeenCalled();
    expect(createRecurringAppointments).not.toHaveBeenCalled();
  });

  it.each([
    [
      'NY · 01:59 antes do salto',
      'America/New_York',
      '2027-03-14',
      '01:59',
      '2027-03-14T06:59:00.000Z',
    ],
    [
      'NY · 03:00 depois do salto',
      'America/New_York',
      '2027-03-14',
      '03:00',
      '2027-03-14T07:00:00.000Z',
    ],
    [
      'NY · 01:30 ambígua, primeira ocorrência',
      'America/New_York',
      '2027-11-07',
      '01:30',
      '2027-11-07T05:30:00.000Z',
    ],
    ['SP · 02:30 comum', 'America/Sao_Paulo', '2027-03-14', '02:30', '2027-03-14T05:30:00.000Z'],
  ])('controle: %s grava no instante esperado', async (_case, tz, date, time, instant) => {
    vi.mocked(getClinicTimezone).mockResolvedValue(tz);
    await expect(agendar(date, time)).resolves.toMatchObject({ ok: true });
    expect(createAppointment).toHaveBeenCalledWith(
      expect.objectContaining({ scheduledAt: instant }),
      expect.any(String),
    );
  });
});

describe('ausência médica com hora que o fuso pula (QORO-1202-08 D1)', () => {
  const ausencia = (startsAt: string, endsAt: string) => {
    const form = new FormData();
    form.set('doctorId', 'profissional-ficticio');
    form.set('startsAt', startsAt);
    form.set('endsAt', endsAt);
    form.set('reason', 'Motivo fictício');
    form.set('strategy', 'cancel');
    form.set('idempotencyKey', 'chave-ficticia');
    return criarAusenciaMedicaAction(null, form);
  };

  beforeEach(() => {
    vi.mocked(getClinicTimezone).mockResolvedValue('America/New_York');
    vi.mocked(createDoctorAbsence).mockResolvedValue({
      affected: 0,
      cancelled: 0,
      transferred: 0,
    } as never);
  });

  it.each([
    ['início às 02:30', '2027-03-14T02:30', '2027-03-14T04:00', 'O início da ausência'],
    ['fim às 02:30', '2027-03-14T01:00', '2027-03-14T02:30', 'O fim da ausência'],
  ])(
    '%s de 14/03/2027 em Nova York é recusado antes de cancelar ou transferir consultas',
    async (_case, startsAt, endsAt, quem) => {
      // `expect(await …)` e não `.resolves`: a falha sai como AssertionError, o tipo que o controle no pai exige.
      expect(await ausencia(startsAt, endsAt)).toEqual({
        ok: false,
        message: `${quem} não existe no fuso da clínica por causa da mudança de horário.`,
      });
      expect(createDoctorAbsence).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'atravessando o salto, 01:00 → 04:00',
      '2027-03-14T01:00',
      '2027-03-14T04:00',
      '2027-03-14T06:00:00.000Z',
      '2027-03-14T08:00:00.000Z',
    ],
    [
      '01:30 repetida fica na primeira ocorrência',
      '2027-11-07T01:30',
      '2027-11-07T03:00',
      '2027-11-07T05:30:00.000Z',
      '2027-11-07T08:00:00.000Z',
    ],
  ])(
    'controle: %s entrega o intervalo UTC esperado',
    async (_case, start, end, startsAt, endsAt) => {
      await expect(ausencia(start, end)).resolves.toMatchObject({ ok: true });
      expect(createDoctorAbsence).toHaveBeenCalledWith(
        expect.objectContaining({ startsAt, endsAt }),
        'chave-ficticia',
      );
    },
  );
});
