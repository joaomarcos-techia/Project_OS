/**
 * TEMPO-D2 — a checagem de duplicidade de `criarAtendimento` procura no dia civil inteiro da clínica.
 * Dias de 23 h e 25 h (Nova York em 2027 e São Paulo histórico) e um dia comum como controle.
 * Somente dados fictícios.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  createAppointment,
  getClinicTimezone,
  getPatientSummaryById,
  getProcedure,
  listAppointments,
} = vi.hoisted(() => ({
  createAppointment: vi.fn(),
  getClinicTimezone: vi.fn(),
  getPatientSummaryById: vi.fn(),
  getProcedure: vi.fn(),
  listAppointments: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/contexts/ai-agent/queries', () => ({ getFailedJobChargeRef: vi.fn() }));
vi.mock('@/contexts/payments', () => ({ paymentsApiV1: { getPayableCharge: vi.fn() } }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: vi.fn() } }));
vi.mock('@/contexts/patient/queries', () => ({ getPatientSummaryById, listPatients: vi.fn() }));
vi.mock('@/contexts/scheduling/actions', () => ({
  cancelRecurringSeries: vi.fn(),
  createAppointment,
  createDoctorAbsence: vi.fn(),
  createRecurringAppointments: vi.fn(),
  createWalkInAppointment: vi.fn(),
  recoverAppointment: vi.fn(),
}));
vi.mock('@/contexts/scheduling/queries', () => ({ getProcedure, listAppointments }));
vi.mock('@/contexts/tenancy/queries', () => ({ getClinicTimezone }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireCachedPermission: vi.fn(async () => undefined),
  requireClinicId: vi.fn(async () => '00000000-0000-4000-8000-0000000000c1'),
  requireUser: vi.fn(async () => ({ userId: 'usuario-ficticio' })),
}));

import { criarAtendimento } from './actions';

const CLINIC_ID = '00000000-0000-4000-8000-0000000000c1';
const PATIENT_ID = '00000000-0000-4000-8000-0000000000a1';
const DOCTOR_ID = '00000000-0000-4000-8000-0000000000d1';
const PROCEDURE_ID = '00000000-0000-4000-8000-0000000000e1';

function agendar(date: string) {
  return criarAtendimento({
    modo: 'agendar',
    date,
    time: '10:00',
    patientId: PATIENT_ID,
    procedureId: PROCEDURE_ID,
    doctorId: DOCTOR_ID,
  });
}

/** Atendimentos ativos já gravados da mesma paciente; a consulta devolve os que caem em [from, to). */
function ativosGravados(...scheduledAt: string[]) {
  listAppointments.mockImplementation(async (_clinicId: string, q: { from: Date; to: Date }) =>
    scheduledAt
      .map((iso) => ({ patientId: PATIENT_ID, scheduledAt: new Date(iso) }))
      .filter((a) => a.scheduledAt >= q.from && a.scheduledAt < q.to),
  );
}

describe('criarAtendimento — duplicidade no dia civil da clínica (TEMPO-D2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPatientSummaryById.mockResolvedValue({ id: PATIENT_ID, nome: 'Paciente Fictícia' });
    getProcedure.mockResolvedValue({ id: PROCEDURE_ID });
    createAppointment.mockResolvedValue({ id: 'atendimento-novo' });
    listAppointments.mockResolvedValue([]);
  });

  it.each([
    // Nova York, dia de 23 h e dia de 25 h.
    ['America/New_York', '2027-03-14', '2027-03-14T05:00:00.000Z', '2027-03-15T04:00:00.000Z'],
    ['America/New_York', '2027-11-07', '2027-11-07T04:00:00.000Z', '2027-11-08T05:00:00.000Z'],
    // São Paulo histórico: 04/11/2018 não teve meia-noite (começa à 01:00); 16/02/2019 teve 25 h.
    ['America/Sao_Paulo', '2018-11-04', '2018-11-04T03:00:00.000Z', '2018-11-05T02:00:00.000Z'],
    ['America/Sao_Paulo', '2019-02-16', '2019-02-16T02:00:00.000Z', '2019-02-17T03:00:00.000Z'],
    // Dia comum (controle).
    ['America/Sao_Paulo', '2026-12-03', '2026-12-03T03:00:00.000Z', '2026-12-04T03:00:00.000Z'],
  ])('%s, %s: procura em [%s, %s)', async (tz, date, from, to) => {
    getClinicTimezone.mockResolvedValue(tz);

    await agendar(date);

    expect(listAppointments).toHaveBeenCalledWith(
      CLINIC_ID,
      expect.objectContaining({
        from: new Date(from),
        to: new Date(to),
        restrictToDoctorId: DOCTOR_ID,
      }),
    );
  });

  it('acha a consulta das 23h30 no dia de 25 h (07/11/2027 em Nova York)', async () => {
    getClinicTimezone.mockResolvedValue('America/New_York');
    ativosGravados('2027-11-08T04:30:00.000Z'); // 23h30 de 07/11, já no horário padrão

    await expect(agendar('2027-11-07')).resolves.toEqual({
      ok: false,
      message: 'Paciente Fictícia já tem um atendimento ativo com este profissional neste dia.',
    });
    expect(createAppointment).not.toHaveBeenCalled();
  });

  it('não bloqueia o dia de 23 h por uma consulta à 00h30 do dia seguinte (Nova York)', async () => {
    getClinicTimezone.mockResolvedValue('America/New_York');
    ativosGravados('2027-03-15T04:30:00.000Z'); // 00h30 de 15/03

    await expect(agendar('2027-03-14')).resolves.toMatchObject({
      ok: true,
      id: 'atendimento-novo',
      createdCount: 1,
    });
    expect(createAppointment).toHaveBeenCalledTimes(1);
  });
});
