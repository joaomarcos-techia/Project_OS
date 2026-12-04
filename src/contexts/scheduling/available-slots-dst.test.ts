/**
 * QORO-1202-08 D2 — vaga ordinária na virada do horário de verão. A vaga não usa o deslocamento
 * da recorrência: início local inexistente não vira vaga, hora repetida fica na primeira
 * ocorrência e toda vaga emitida tem início < fim, com fim − início = `durationMin`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withTenant } = vi.hoisted(() => ({ withTenant: vi.fn() }));

vi.mock('@/lib/db/tenant', () => ({ withTenant }));

import { getAvailableSlots } from './queries';
import { appointments, clinicHolidays, doctorAvailability, procedures } from './schema';
import { localSlotInstants } from './slot-resolver';

const CLINIC = '11111111-1111-4111-8111-111111111111';
const DOCTOR = '22222222-2222-4222-8222-222222222222';
const PROCEDURE = '33333333-3333-4333-8333-333333333333';
const NY = 'America/New_York';
const SP = 'America/Sao_Paulo';

/** Clínica fictícia: uma grade semanal, consultas de 30 min, sem ocupação nem feriado. */
function clinicWith(
  timezone: string,
  grid: { weekday: number; startTime: string; endTime: string },
): void {
  const rows = new Map<unknown, unknown[]>([
    [procedures, [{ dur: 30 }]],
    [doctorAvailability, [{ doctorId: DOCTOR, unitId: null, ...grid }]],
    [appointments, []],
    [clinicHolidays, []],
  ]);
  const select = vi.fn(() => ({
    from: (table: unknown) => ({
      where: () =>
        Object.assign(Promise.resolve(rows.get(table) ?? []), {
          limit: async () => rows.get(table) ?? [],
        }),
    }),
  }));
  withTenant.mockImplementation((_clinicId: string, fn: (tx: unknown) => unknown) =>
    fn({ select, execute: vi.fn(async () => [{ timezone }]) }),
  );
}

const slotsBetween = (from: string, to: string) =>
  getAvailableSlots({
    clinicId: CLINIC,
    doctorId: DOCTOR,
    procedureId: PROCEDURE,
    from: new Date(from),
    to: new Date(to),
  });

const instants = (slots: ReadonlyArray<{ startAt: string; endAt: string }>) =>
  slots.map((s) => [s.startAt, s.endAt]);

beforeEach(() => {
  withTenant.mockReset();
});

describe('getAvailableSlots na virada do horário de verão', () => {
  it('salto em Nova York (14/03/2027): 02:00 e 02:30 não viram vaga; a primeira depois é 03:00', async () => {
    clinicWith(NY, { weekday: 0, startTime: '00:00:00', endTime: '05:00:00' });
    const slots = await slotsBetween('2027-03-14T05:00:00Z', '2027-03-14T12:00:00Z');
    expect(instants(slots)).toEqual([
      ['2027-03-14T05:00:00.000Z', '2027-03-14T05:30:00.000Z'],
      ['2027-03-14T05:30:00.000Z', '2027-03-14T06:00:00.000Z'],
      ['2027-03-14T06:00:00.000Z', '2027-03-14T06:30:00.000Z'],
      ['2027-03-14T06:30:00.000Z', '2027-03-14T07:00:00.000Z'],
      // 02:00–02:30 e 02:30–03:00 locais não existem nesse dia.
      ['2027-03-14T07:00:00.000Z', '2027-03-14T07:30:00.000Z'],
      ['2027-03-14T07:30:00.000Z', '2027-03-14T08:00:00.000Z'],
      ['2027-03-14T08:00:00.000Z', '2027-03-14T08:30:00.000Z'],
      ['2027-03-14T08:30:00.000Z', '2027-03-14T09:00:00.000Z'],
    ]);
    expect(slots.every((s) => s.durationMin === 30 && s.doctorId === DOCTOR)).toBe(true);
  });

  it('hora repetida em Nova York (07/11/2027): 01:30 na primeira ocorrência, 30 min reais', async () => {
    clinicWith(NY, { weekday: 0, startTime: '00:00:00', endTime: '05:00:00' });
    const slots = await slotsBetween('2027-11-07T04:00:00Z', '2027-11-07T12:00:00Z');
    expect(instants(slots)).toEqual([
      ['2027-11-07T04:00:00.000Z', '2027-11-07T04:30:00.000Z'],
      ['2027-11-07T04:30:00.000Z', '2027-11-07T05:00:00.000Z'],
      ['2027-11-07T05:00:00.000Z', '2027-11-07T05:30:00.000Z'],
      // Antes, o fim 02:00 convertido à parte esticava esta vaga para 90 min reais.
      ['2027-11-07T05:30:00.000Z', '2027-11-07T06:00:00.000Z'],
      ['2027-11-07T07:00:00.000Z', '2027-11-07T07:30:00.000Z'],
      ['2027-11-07T07:30:00.000Z', '2027-11-07T08:00:00.000Z'],
      ['2027-11-07T08:00:00.000Z', '2027-11-07T08:30:00.000Z'],
      ['2027-11-07T08:30:00.000Z', '2027-11-07T09:00:00.000Z'],
      ['2027-11-07T09:00:00.000Z', '2027-11-07T09:30:00.000Z'],
      ['2027-11-07T09:30:00.000Z', '2027-11-07T10:00:00.000Z'],
    ]);
    for (const s of slots) {
      expect(Date.parse(s.endAt) - Date.parse(s.startAt)).toBe(s.durationMin * 60_000);
    }
  });

  it('controle: dia comum em São Paulo continua igual', async () => {
    clinicWith(SP, { weekday: 1, startTime: '09:00:00', endTime: '10:00:00' });
    const slots = await slotsBetween('2027-06-07T03:00:00Z', '2027-06-07T20:00:00Z');
    expect(slots).toEqual([
      {
        doctorId: DOCTOR,
        unitId: null,
        startAt: '2027-06-07T12:00:00.000Z',
        endAt: '2027-06-07T12:30:00.000Z',
        durationMin: 30,
      },
      {
        doctorId: DOCTOR,
        unitId: null,
        startAt: '2027-06-07T12:30:00.000Z',
        endAt: '2027-06-07T13:00:00.000Z',
        durationMin: 30,
      },
    ]);
  });
});

describe('localSlotInstants — conversão de uma vaga, sem a política da recorrência', () => {
  const at = (date: string, startMin: number, endMin: number, timeZone: string) => {
    const r = localSlotInstants({ date, startMin, endMin }, timeZone);
    return r && [r.startAt.toISOString(), r.endAt.toISOString()];
  };

  it.each([
    ['NY · 02:30–03:00 no salto', '2027-03-14', 150, 180, NY],
    ['NY · 02:00–02:30 no salto', '2027-03-14', 120, 150, NY],
    ['SP 2018 · 00:00–00:30, meia-noite que não existiu', '2018-11-04', 0, 30, SP],
    ['duração zero', '2027-06-07', 540, 540, SP],
  ] as const)('%s → sem vaga', (_case, date, startMin, endMin, timeZone) => {
    expect(at(date, startMin, endMin, timeZone)).toBeNull();
  });

  it.each([
    [
      'NY · 03:00, primeiro horário válido depois do salto',
      '2027-03-14',
      180,
      210,
      NY,
      ['2027-03-14T07:00:00.000Z', '2027-03-14T07:30:00.000Z'],
    ],
    [
      'NY · 01:30–02:00, fim local no salto',
      '2027-03-14',
      90,
      120,
      NY,
      ['2027-03-14T06:30:00.000Z', '2027-03-14T07:00:00.000Z'],
    ],
    [
      'NY · 01:00–02:00 na hora repetida',
      '2027-11-07',
      60,
      120,
      NY,
      ['2027-11-07T05:00:00.000Z', '2027-11-07T06:00:00.000Z'],
    ],
    [
      'SP 2018 · 01:00, primeiro instante do dia',
      '2018-11-04',
      60,
      90,
      SP,
      ['2018-11-04T03:00:00.000Z', '2018-11-04T03:30:00.000Z'],
    ],
    [
      'SP · dia comum',
      '2027-06-07',
      540,
      570,
      SP,
      ['2027-06-07T12:00:00.000Z', '2027-06-07T12:30:00.000Z'],
    ],
  ] as const)('%s', (_case, date, startMin, endMin, timeZone, expected) => {
    expect(at(date, startMin, endMin, timeZone)).toEqual(expected);
  });
});
