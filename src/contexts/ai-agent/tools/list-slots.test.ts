import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

/* eslint-disable-next-line boundaries/element-types -- superfície pública do Scheduling (schema), mesma exceção de list-slots.ts. */
import { appointments } from '@/contexts/scheduling';

import { normalizeSlotWindow, SLOT_LOOKUP_MARGIN_MS } from './list-slots';

describe('SLOT_LOOKUP_MARGIN_MS (A2)', () => {
  it('cobre o slot mais longo que o CHECK de duration_min permite, além de 1h', () => {
    const check = getTableConfig(appointments).checks.find(
      (c) => c.name === 'appointments_duration_chk',
    );
    const rendered = new PgDialect().sqlToQuery(check!.value).sql;
    const maxMin = Number(/"duration_min" <= (\d+)$/u.exec(rendered)?.[1]);
    expect(maxMin).toBeGreaterThan(0);
    expect(SLOT_LOOKUP_MARGIN_MS).toBeGreaterThanOrEqual((maxMin + 60) * 60_000);
  });
});

const now = new Date('2026-08-13T22:24:18.000Z');

describe('normalizeSlotWindow', () => {
  it('rejeita uma janela inteiramente passada', () => {
    expect(
      normalizeSlotWindow(
        new Date('2026-07-31T12:00:00.000Z'),
        new Date('2026-07-31T15:00:00.000Z'),
        now,
      ),
    ).toBeNull();
  });

  it('corta o início de uma janela que começou no passado', () => {
    const window = normalizeSlotWindow(
      new Date('2026-08-13T20:00:00.000Z'),
      new Date('2026-08-14T12:00:00.000Z'),
      now,
    );
    expect(window?.from.toISOString()).toBe('2026-08-13T22:24:18.000Z');
    expect(window?.to.toISOString()).toBe('2026-08-14T12:00:00.000Z');
  });
});
