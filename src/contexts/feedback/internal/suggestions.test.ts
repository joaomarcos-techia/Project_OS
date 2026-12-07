import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { beforeEach, expect, it, vi } from 'vitest';

const { withTenant } = vi.hoisted(() => ({ withTenant: vi.fn() }));
vi.mock('@/lib/db/tenant', () => ({ withTenant }));

import { listOwnFeedbackSuggestions } from './suggestions';

const clinicId = '10000000-0000-4000-8000-000000000001';
const userId = '20000000-0000-4000-8000-000000000001';
const id = '40000000-0000-4000-8000-000000000001';
let where: SQL | undefined;

beforeEach(() => {
  where = undefined;
  withTenant.mockReset();
  withTenant.mockImplementation((_clinic: string, run: (tx: unknown) => unknown) => {
    const query = {
      from: () => query,
      where: (condition: SQL) => {
        where = condition;
        return query;
      },
      orderBy: () => query,
      limit: async () => [],
    };
    return run({ select: () => query });
  });
});

async function parameters(cursor?: string): Promise<unknown[]> {
  await listOwnFeedbackSuggestions(clinicId, userId, cursor);
  return new PgDialect().sqlToQuery(where!).params;
}

it.each([
  '2026-12-03T14:05:09.123456Z',
  '2028-02-29T23:59:59.999999Z', // bissexto
  '2026-01-01T00:00:00.000001Z',
])('cursor válido %s chega à consulta com os microssegundos intactos', async (at) => {
  expect(await parameters(`${at}_${id}`)).toEqual([clinicId, userId, at, id]);
});

it.each([
  '2026-02-31T12:00:00.123456Z',
  '2026-02-29T12:00:00.123456Z',
  '2026-13-03T12:00:00.123456Z',
  '2026-00-10T12:00:00.123456Z',
  '2026-12-03T25:61:00.123456Z',
  '2026-12-03T23:59:60.123456Z',
  '0000-01-01T00:00:00.123456Z',
])('data impossível %s volta à primeira página', async (at) => {
  expect(await parameters(`${at}_${id}`)).toEqual(await parameters());
});
