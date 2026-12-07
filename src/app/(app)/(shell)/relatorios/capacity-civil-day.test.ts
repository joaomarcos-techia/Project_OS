/**
 * QORO-1202-07 A2 (QA1 D1) — Relatórios soma a capacidade livre do PRÓPRIO dia civil da clínica.
 *
 * `getRelatorios` roda de verdade, com o `getAvailableSlots` real (recorte por instante em [from, to)).
 * Sintéticos: o fuso da clínica, a transação de `withTenant` (expediente fictício, sem ocupações nem
 * feriados) e os agregados de banco/financeiro, que não entram na conta de capacidade.
 *
 * Nova York, período de 1 dia:
 * - 07/11/2027, domingo de 25 h (volta do horário de verão): o expediente 23h–23h30 é o último bloco do
 *   dia (08/11 04h00Z–04h30Z). Somar 24 h ao início do dia faria `to` cair às 23h e perder esse bloco.
 * - 14/03/2027, domingo de 23 h (salto): somar 24 h faria `to` cair à 01h de segunda e contar o bloco
 *   00h–00h30 de segunda, que não é do período.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SchedulingQueries from '@/contexts/scheduling/queries';
import { appointments, clinicHolidays, doctorAvailability } from '@/contexts/scheduling/schema';

const CLINIC = '00000000-0000-4000-8000-0000000000c1';
const DOCTOR = '00000000-0000-4000-8000-0000000000d1';

const { TZ, withTenant, getAppointmentStats, getAtendimentosPorSemana } = vi.hoisted(() => ({
  TZ: 'America/New_York',
  withTenant: vi.fn(),
  getAppointmentStats: vi.fn(),
  getAtendimentosPorSemana: vi.fn(),
}));

vi.mock('@/lib/db/tenant', () => ({ withTenant }));
vi.mock('@/contexts/tenancy/queries', () => ({ getClinicTimezone: vi.fn(async () => TZ) }));
vi.mock('@/contexts/billing/api', () => ({ billingApiV1: {} }));
vi.mock('@/contexts/financial/accounting-export', () => ({
  currentMonthInTimeZone: vi.fn(() => '2027-11'),
}));
vi.mock('@/contexts/financial/queries', () => ({
  getFaturamentoPeriodo: vi.fn(),
  getFaturamentoPorSemana: vi.fn(),
  getRecebimentosByAppointment: vi.fn(),
}));
vi.mock('@/contexts/scheduling/queries', async (importOriginal) => ({
  ...(await importOriginal<typeof SchedulingQueries>()),
  getAppointmentStats,
  getAtendimentosPorSemana,
}));

import { getRelatorios } from './data';

/** Transação sintética: fuso, expediente dado e nenhuma ocupação ou feriado. */
function fakeTx(rows: { weekday: number; startTime: string; endTime: string }[]) {
  const tx = {
    execute: vi.fn(async () => [{ timezone: TZ }]),
    select: vi.fn(() => {
      let table: unknown;
      const result = (): unknown[] => {
        if (table === doctorAvailability)
          return rows.map((r) => ({ ...r, doctorId: DOCTOR, unitId: null, clinicId: CLINIC }));
        if (table === appointments || table === clinicHolidays) return [];
        throw new Error('tabela inesperada na busca de disponibilidade');
      };
      const chain = {
        from: (t: unknown) => {
          table = t;
          return chain;
        },
        where: () => chain,
        limit: () => chain,
        then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve().then(result).then(resolve, reject),
      };
      return chain;
    }),
  };
  withTenant.mockImplementation(async (_clinicId: string, run: (t: unknown) => unknown) => run(tx));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  withTenant.mockReset();
  getAppointmentStats.mockResolvedValue({
    total: 0,
    atendido: 0,
    faltou: 0,
    cancelado: 0,
    busyMinutes: 0,
  });
  getAtendimentosPorSemana.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getRelatorios — capacidade do dia civil da clínica (A2, QA1 D1)', () => {
  it('domingo de 25 h (07/11/2027): conta o bloco 23h–23h30 do próprio dia', async () => {
    vi.setSystemTime(new Date('2027-11-07T18:00:00.000Z')); // 13h de domingo em Nova York
    fakeTx([{ weekday: 0, startTime: '23:00', endTime: '23:30' }]);
    const dto = await getRelatorios(CLINIC, 1, { includeFaturamento: false });
    expect(dto.ocupacao.freeMinutes).toBe(30);
    expect(getAppointmentStats).toHaveBeenCalledWith(
      CLINIC,
      new Date('2027-11-07T04:00:00.000Z'),
      new Date('2027-11-08T05:00:00.000Z'), // meia-noite de segunda (EST), não 04h00Z
    );
    expect(dto.toLabel).toBe('07/11');
  });

  it('domingo de 23 h (14/03/2027): conta só o domingo, sem o 00h–00h30 de segunda', async () => {
    vi.setSystemTime(new Date('2027-03-14T18:00:00.000Z')); // 14h de domingo em Nova York (EDT)
    fakeTx([
      { weekday: 0, startTime: '23:00', endTime: '23:30' },
      { weekday: 1, startTime: '00:00', endTime: '00:30' },
    ]);
    const dto = await getRelatorios(CLINIC, 1, { includeFaturamento: false });
    expect(dto.ocupacao.freeMinutes).toBe(30);
    expect(getAppointmentStats).toHaveBeenCalledWith(
      CLINIC,
      new Date('2027-03-14T05:00:00.000Z'),
      new Date('2027-03-15T04:00:00.000Z'), // meia-noite de segunda (EDT), não 05h00Z
    );
    expect(dto.toLabel).toBe('14/03');
  });
});
