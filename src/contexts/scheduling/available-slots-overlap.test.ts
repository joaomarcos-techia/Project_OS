/**
 * QORO-1202-07 A1 — a busca de disponibilidade não oferece horário em uso.
 *
 * Reproduz os dois casos do Orion (TEMPORAL-R1): consulta em andamento quando a busca começa e
 * consulta que atravessa a meia-noite; mais as fronteiras válidas (fim exclusivo) e a preservação
 * dos filtros de clínica, profissional e ocupação.
 *
 * `getAvailableSlots` roda de verdade. Só a transação é sintética: ela devolve linhas fictícias e,
 * para `appointments`, aplica a cláusula WHERE que o Drizzle renderiza para o PostgreSQL. Uma
 * conjunção que o filtro não reconheça derruba o teste, então o filtro não inventa semântica.
 * O que NÃO prova: o plano e a execução no PostgreSQL real (prova de banco em janela própria).
 */
import type { SQL } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withTenant } = vi.hoisted(() => ({ withTenant: vi.fn() }));

vi.mock('@/lib/db/tenant', () => ({ withTenant }));

import { getAvailableSlots } from './queries';
import {
  APPOINTMENT_MAX_DURATION_MIN,
  appointments,
  clinicHolidays,
  doctorAvailability,
} from './schema';

const dialect = new PgDialect();
const TZ = 'America/Sao_Paulo'; // UTC-3, sem horário de verão desde 2019
const CLINIC = '00000000-0000-4000-8000-0000000000c1';
const DOCTOR = '00000000-0000-4000-8000-0000000000d1';
const OTHER = '00000000-0000-4000-8000-0000000000d2';
// 06/12/2026 é domingo (weekday 0); 07/12/2026, segunda (weekday 1).
const SUNDAY = '2026-12-06';
const MONDAY = '2026-12-07';

interface BusyRow {
  doctorId: string;
  scheduledAt: Date;
  durationMin: number;
  clinicId?: string;
  slotOccupiesInstant?: boolean;
}
interface AvailabilityRow {
  doctorId: string;
  unitId: string | null;
  weekday: number;
  startTime: string;
  endTime: string;
}

/** Instante da hora local de São Paulo. */
const sp = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00.000-03:00`);
const iso = (ymd: string, hm: string) => sp(ymd, hm).toISOString();
const availability = (weekday: number, startTime: string, endTime: string): AvailabilityRow => ({
  doctorId: DOCTOR,
  unitId: null,
  weekday,
  startTime,
  endTime,
});

/** Filtra as linhas pela cláusula WHERE renderizada; conjunção desconhecida é erro. */
function applyWhere(clause: SQL, rows: BusyRow[]): BusyRow[] {
  const { sql: text, params } = dialect.sqlToQuery(clause);
  const param = (ref: string) => params[Number(ref) - 1];
  const instant = (ref: string) => new Date(param(ref) as string | Date).getTime();
  const conjuncts = text.replace(/^\((.*)\)$/su, '$1').split(' and ');
  const tests = conjuncts.map((c): ((r: BusyRow) => boolean) => {
    let m = c.match(/^"appointments"\."clinic_id" = \$(\d+)$/u);
    if (m) {
      const v = param(m[1]!);
      return (r) => (r.clinicId ?? CLINIC) === v;
    }
    m = c.match(/^"appointments"\."doctor_id" = \$(\d+)$/u);
    if (m) {
      const v = param(m[1]!);
      return (r) => r.doctorId === v;
    }
    m = c.match(/^"appointments"\."slot_occupies_instant" = \$(\d+)$/u);
    if (m) {
      const v = param(m[1]!);
      return (r) => (r.slotOccupiesInstant ?? true) === v;
    }
    m = c.match(/^"appointments"\."scheduled_at" >= \$(\d+)$/u);
    if (m) {
      const v = instant(m[1]!);
      return (r) => r.scheduledAt.getTime() >= v;
    }
    m = c.match(/^"appointments"\."scheduled_at" < \$(\d+)$/u);
    if (m) {
      const v = instant(m[1]!);
      return (r) => r.scheduledAt.getTime() < v;
    }
    m = c.match(
      /^"appointments"\."scheduled_at" \+ "appointments"\."duration_min" \* interval '1 minute' > \$(\d+)::timestamptz$/u,
    );
    if (m) {
      const v = instant(m[1]!);
      return (r) => r.scheduledAt.getTime() + r.durationMin * 60_000 > v;
    }
    throw new Error(`conjunção não reconhecida pelo filtro sintético: ${c}`);
  });
  return rows.filter((r) => tests.every((test) => test(r)));
}

/** Transação sintética para `getAvailableSlots`; guarda a cláusula de `appointments`. */
function fakeTx(availabilityRows: AvailabilityRow[], busyRows: BusyRow[]) {
  const captured: { busyWhere?: SQL | undefined } = {};
  const tx = {
    execute: vi.fn(async () => [{ timezone: TZ }]),
    select: vi.fn(() => {
      let table: unknown;
      let where: SQL | undefined;
      const rows = (): unknown[] => {
        if (table === doctorAvailability) return availabilityRows;
        if (table === clinicHolidays) return [];
        if (table === appointments) {
          captured.busyWhere = where;
          return applyWhere(where!, busyRows).map(({ doctorId, scheduledAt, durationMin }) => ({
            doctorId,
            scheduledAt,
            durationMin,
          }));
        }
        throw new Error('tabela inesperada na busca de disponibilidade');
      };
      const chain = {
        from: (t: unknown) => {
          table = t;
          return chain;
        },
        where: (clause: SQL) => {
          where = clause;
          return chain;
        },
        limit: () => chain,
        then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => {
          try {
            return Promise.resolve(rows()).then(resolve, reject);
          } catch (error) {
            return Promise.reject(error).then(resolve, reject);
          }
        },
      };
      return chain;
    }),
  };
  withTenant.mockImplementation(async (_clinicId: string, run: (t: unknown) => unknown) => run(tx));
  return captured;
}

/** Inícios oferecidos dentro de [from, to). */
async function offeredIn(from: Date, to: Date, opts: { doctorId?: string; notBefore?: Date } = {}) {
  const slots = await getAvailableSlots({ clinicId: CLINIC, from, to, ...opts });
  return slots
    .map((s) => s.startAt)
    .filter((at) => at >= from.toISOString() && at < to.toISOString());
}

beforeEach(() => {
  withTenant.mockReset();
});

describe('getAvailableSlots — A1: ocupação sobreposta à busca', () => {
  it('consulta em andamento quando a busca começa bloqueia 09h; só 09h30 (Orion A1, caso 1)', async () => {
    fakeTx(
      [availability(1, '08:00', '12:00')],
      [{ doctorId: DOCTOR, scheduledAt: sp(MONDAY, '08:45'), durationMin: 30 }],
    );
    const from = sp(MONDAY, '09:00');
    const to = sp(MONDAY, '10:00');
    expect(await offeredIn(from, to, { doctorId: DOCTOR })).toEqual([iso(MONDAY, '09:30')]);
    // O preparo por busca usa o primeiro horário devolvido com o piso de oferta.
    const first = await getAvailableSlots({
      clinicId: CLINIC,
      from,
      to,
      doctorId: DOCTOR,
      notBefore: from,
    });
    expect(first[0]?.startAt).toBe(iso(MONDAY, '09:30'));
  });

  it('fronteira: consulta que termina exatamente no início da busca não bloqueia 09h', async () => {
    fakeTx(
      [availability(1, '08:00', '12:00')],
      [{ doctorId: DOCTOR, scheduledAt: sp(MONDAY, '08:30'), durationMin: 30 }],
    );
    expect(await offeredIn(sp(MONDAY, '09:00'), sp(MONDAY, '10:00'), { doctorId: DOCTOR })).toEqual(
      [iso(MONDAY, '09:00'), iso(MONDAY, '09:30')],
    );
  });

  it('fronteira: horário que começa exatamente no fim da consulta segue livre', async () => {
    fakeTx(
      [availability(1, '08:00', '12:00')],
      [{ doctorId: DOCTOR, scheduledAt: sp(MONDAY, '08:45'), durationMin: 45 }],
    );
    expect(await offeredIn(sp(MONDAY, '09:00'), sp(MONDAY, '10:00'), { doctorId: DOCTOR })).toEqual(
      [iso(MONDAY, '09:30')],
    );
  });

  it('consulta que atravessa a meia-noite bloqueia 00h de segunda; só 00h30 (Orion A1, caso 2)', async () => {
    fakeTx(
      [availability(1, '00:00', '02:00')],
      [{ doctorId: DOCTOR, scheduledAt: sp(SUNDAY, '23:45'), durationMin: 30 }],
    );
    expect(await offeredIn(sp(SUNDAY, '23:00'), sp(MONDAY, '01:00'), { doctorId: DOCTOR })).toEqual(
      [iso(MONDAY, '00:30')],
    );
  });

  it('busca que começa na segunda encontra a consulta iniciada no domingo', async () => {
    fakeTx(
      [availability(1, '00:00', '02:00')],
      [{ doctorId: DOCTOR, scheduledAt: sp(SUNDAY, '23:45'), durationMin: 30 }],
    );
    expect(await offeredIn(sp(MONDAY, '00:00'), sp(MONDAY, '01:00'), { doctorId: DOCTOR })).toEqual(
      [iso(MONDAY, '00:30')],
    );
  });

  it('ocupação de outro profissional, de outra clínica ou que não ocupa o instante não bloqueia', async () => {
    fakeTx(
      [availability(1, '08:00', '12:00')],
      [
        { doctorId: OTHER, scheduledAt: sp(MONDAY, '08:45'), durationMin: 30 },
        {
          doctorId: DOCTOR,
          scheduledAt: sp(MONDAY, '08:45'),
          durationMin: 30,
          clinicId: '00000000-0000-4000-8000-0000000000c2',
        },
        {
          doctorId: DOCTOR,
          scheduledAt: sp(MONDAY, '08:45'),
          durationMin: 30,
          slotOccupiesInstant: false,
        },
      ],
    );
    expect(await offeredIn(sp(MONDAY, '09:00'), sp(MONDAY, '10:00'))).toEqual([
      iso(MONDAY, '09:00'),
      iso(MONDAY, '09:30'),
    ]);
  });

  it('o filtro enviado ao banco é de sobreposição e mantém clínica, profissional e ocupação', async () => {
    const captured = fakeTx([availability(1, '08:00', '12:00')], []);
    const from = sp(MONDAY, '09:00');
    const to = sp(MONDAY, '10:00');
    await getAvailableSlots({ clinicId: CLINIC, from, to, doctorId: DOCTOR });
    const { sql: text, params } = dialect.sqlToQuery(captured.busyWhere!);
    expect(text).toMatch(
      /"appointments"\."scheduled_at" \+ "appointments"\."duration_min" \* interval '1 minute' > \$\d+::timestamptz/u,
    );
    expect(text).toContain('"appointments"."scheduled_at" < $');
    expect(params).toEqual(
      expect.arrayContaining([CLINIC, DOCTOR, true, to.toISOString(), from.toISOString()]),
    );
    // Piso só de índice: o início mais antigo que ainda pode sobrepor (teto do CHECK do schema).
    expect(params).toContain(
      new Date(from.getTime() - APPOINTMENT_MAX_DURATION_MIN * 60_000).toISOString(),
    );
  });

  it('nenhum parâmetro do filtro chega ao driver como Date cru (QA1 D1)', async () => {
    // drizzle-orm/postgres-js troca o serializador de timestamptz por identidade; um Date cru num
    // `sql` sem coluna chegaria ao Bind do postgres-js e quebraria em Buffer.byteLength.
    const captured = fakeTx([availability(1, '08:00', '12:00')], []);
    await getAvailableSlots({
      clinicId: CLINIC,
      from: sp(MONDAY, '09:00'),
      to: sp(MONDAY, '10:00'),
      doctorId: DOCTOR,
    });
    const { params } = dialect.sqlToQuery(captured.busyWhere!);
    expect(
      params.filter((p) => p instanceof Date || (typeof p === 'object' && p !== null)),
    ).toEqual([]);
    expect(params.every((p) => ['string', 'boolean', 'number'].includes(typeof p))).toBe(true);
  });
});

describe('getAvailableSlots — A2: cada oferta cabe no período pedido', () => {
  const TUESDAY = '2026-12-08'; // weekday 2
  /** Pares [início, fim] devolvidos pela busca, SEM filtro do teste. */
  async function raw(from: Date, to: Date, opts: { notBefore?: Date } = {}) {
    const slots = await getAvailableSlots({
      clinicId: CLINIC,
      from,
      to,
      doctorId: DOCTOR,
      ...opts,
    });
    return slots.map((s) => [s.startAt, s.endAt]);
  }

  it('expediente 13h30–15h30, busca 14h–15h, blocos de 30 min: só 14h e 14h30 (Orion A2, caso 1)', async () => {
    fakeTx([availability(1, '13:30', '15:30')], []);
    expect(await raw(sp(MONDAY, '14:00'), sp(MONDAY, '15:00'))).toEqual([
      [iso(MONDAY, '14:00'), iso(MONDAY, '14:30')],
      [iso(MONDAY, '14:30'), iso(MONDAY, '15:00')],
    ]);
  });

  it('segunda até 00h de terça não oferece horário de terça (Orion A2, caso 2)', async () => {
    fakeTx([availability(1, '08:00', '09:00'), availability(2, '08:00', '10:00')], []);
    expect(await raw(sp(MONDAY, '08:00'), sp(TUESDAY, '00:00'))).toEqual([
      [iso(MONDAY, '08:00'), iso(MONDAY, '08:30')],
      [iso(MONDAY, '08:30'), iso(MONDAY, '09:00')],
    ]);
  });

  it('bloco que começa antes do período ou termina depois dele fica de fora', async () => {
    fakeTx([availability(1, '13:30', '15:30')], []);
    // 14h começa antes de 14h15; 15h termina 15h30, depois de 15h15.
    expect(await raw(sp(MONDAY, '14:15'), sp(MONDAY, '15:15'))).toEqual([
      [iso(MONDAY, '14:30'), iso(MONDAY, '15:00')],
    ]);
  });

  it('piso de antecedência anterior ao período não faz o início recuar', async () => {
    fakeTx([availability(1, '13:30', '15:30')], []);
    expect(
      await raw(sp(MONDAY, '14:00'), sp(MONDAY, '15:00'), { notBefore: sp(MONDAY, '13:00') }),
    ).toEqual([
      [iso(MONDAY, '14:00'), iso(MONDAY, '14:30')],
      [iso(MONDAY, '14:30'), iso(MONDAY, '15:00')],
    ]);
  });

  it('piso de antecedência dentro do período corta separadamente', async () => {
    fakeTx([availability(1, '13:30', '15:30')], []);
    expect(
      await raw(sp(MONDAY, '14:00'), sp(MONDAY, '15:00'), { notBefore: sp(MONDAY, '14:15') }),
    ).toEqual([[iso(MONDAY, '14:30'), iso(MONDAY, '15:00')]]);
  });

  it('a proteção A1 continua: ocupação 13h45–14h15 bloqueia 14h dentro do período', async () => {
    fakeTx(
      [availability(1, '13:30', '15:30')],
      [{ doctorId: DOCTOR, scheduledAt: sp(MONDAY, '13:45'), durationMin: 30 }],
    );
    expect(await raw(sp(MONDAY, '14:00'), sp(MONDAY, '15:00'))).toEqual([
      [iso(MONDAY, '14:30'), iso(MONDAY, '15:00')],
    ]);
  });

  it('Relatórios: janela passada de dia inteiro, sem piso, mantém a capacidade do dia e só dele', async () => {
    // Mesmo formato de relatorios/data.ts: [início do dia, início do dia seguinte), sem notBefore.
    const PAST_MONDAY = '2020-01-06';
    const PAST_TUESDAY = '2020-01-07';
    fakeTx([availability(1, '08:00', '12:00'), availability(2, '08:00', '12:00')], []);
    const slots = await getAvailableSlots({
      clinicId: CLINIC,
      from: sp(PAST_MONDAY, '00:00'),
      to: sp(PAST_TUESDAY, '00:00'),
    });
    expect(slots).toHaveLength(8);
    expect(slots.reduce((sum, s) => sum + s.durationMin, 0)).toBe(240);
    expect(slots.every((s) => s.startAt.startsWith('2020-01-06T'))).toBe(true);
  });
});

describe('APPOINTMENT_MAX_DURATION_MIN — coincide com o CHECK do schema (QA1 D2)', () => {
  it('o CHECK appointments_duration_chk usa exatamente o teto da constante', () => {
    const check = getTableConfig(appointments).checks.find(
      (c) => c.name === 'appointments_duration_chk',
    );
    expect(check).toBeDefined();
    const rendered = dialect.sqlToQuery(check!.value).sql;
    expect(rendered).toBe(
      `"appointments"."duration_min" > 0 AND "appointments"."duration_min" <= ${APPOINTMENT_MAX_DURATION_MIN}`,
    );
  });
});
