import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

/* eslint-disable-next-line boundaries/element-types -- superfície pública do Scheduling (schema), mesma exceção de list-slots.ts. */
import { procedures } from '@/contexts/scheduling';

import { normalizeSlotWindow, SLOT_MAX_DURATION_MIN, slotLookupWindow } from './list-slots';

describe('slotLookupWindow (A2)', () => {
  it('SLOT_MAX_DURATION_MIN é o teto do CHECK de duração do CATÁLOGO, que dá a duração do slot', () => {
    const check = getTableConfig(procedures).checks.find(
      (c) => c.name === 'procedures_duracao_chk',
    );
    const rendered = new PgDialect().sqlToQuery(check!.value).sql;
    expect(/"duracao_padrao_min" <= (\d+)$/u.exec(rendered)?.[1]).toBe(
      String(SLOT_MAX_DURATION_MIN),
    );
  });

  it('vai de 1 min antes do menor instante ao maior instante + duração + 1 min', () => {
    const a = new Date('2026-12-10T12:00:00.000Z');
    const b = new Date('2026-12-11T00:00:00.000Z');
    expect(slotLookupWindow([b, a], 90)).toEqual({
      from: new Date('2026-12-10T11:59:00.000Z'),
      to: new Date('2026-12-11T01:31:00.000Z'),
    });
  });

  it('duração ausente ou inválida usa o teto do catálogo', () => {
    const a = new Date('2026-12-10T12:00:00.000Z');
    const expected = new Date(a.getTime() + (SLOT_MAX_DURATION_MIN + 1) * 60_000);
    expect(slotLookupWindow([a], Number.NaN).to).toEqual(expected);
    expect(slotLookupWindow([a], 0).to).toEqual(expected);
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
