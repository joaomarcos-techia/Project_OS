import { setImmediate } from 'node:timers/promises';

import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAdminClient, findAdminUserByEmail } from '@/lib/auth/supabase-admin';
import { getContext, runWithContext } from '@/lib/observability/context';

import { db, dbAdmin, dbWorker } from './index';
import { PartnerScopeError, runInPartnerScope } from './partner-scope';
import { withTenant } from './tenant';

// Drizzle real. Os únicos substitutos são o transporte SQL, o Auth e sua configuração.
const m = vi.hoisted(() => ({
  calls: vi.fn<(id: string | undefined, kind: string) => void>(),
  admin:
    vi.fn<
      (_url: string, _key: string, config: { global: { fetch: typeof fetch } }) => { auth: object }
    >(),
  send: vi.fn<typeof fetch>(),
}));
vi.mock('@/lib/env', () => ({
  env: {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://test@localhost/test',
    NEXT_PUBLIC_SUPABASE_URL: 'https://admin.invalid',
    SUPABASE_SECRET_KEY: 'somente-teste',
  },
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: m.admin }));
vi.mock('./schema', () => ({}));
vi.mock('postgres', () => ({
  default: () => {
    function dispatch(kind: string) {
      m.calls(getContext()?.requestId, kind);
      return [{ role: 'authenticated' }];
    }
    const operation = () => ({
      execute: () => dispatch('execute'),
      then: (resolve: (rows: { role: string }[]) => void) => resolve(dispatch('query')),
    });
    function transaction(work: (tx: object) => Promise<unknown>): Promise<unknown> {
      dispatch('transaction');
      return work(client);
    }
    function reserve(): Promise<typeof operation & { unsafe: typeof operation }> {
      dispatch('reserve');
      return Promise.resolve(client);
    }
    const client = Object.assign(operation, {
      options: { parsers: {}, serializers: {} },
      unsafe: operation,
      begin: transaction,
      savepoint: transaction,
      reserve,
    });
    return client;
  },
}));

beforeEach(() => {
  m.calls.mockClear();
  m.admin.mockReturnValue({ auth: {} });
  vi.stubGlobal('fetch', m.send.mockReset().mockResolvedValue(new Response('{"users":[]}')));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function denied(resource: string, work: () => unknown) {
  const task = runInPartnerScope(async () => {
    await setImmediate();
    return work();
  });
  await expect(task).rejects.toBeInstanceOf(PartnerScopeError);
  await expect(task).rejects.toMatchObject({ code: 'PARTNER_SCOPE_VIOLATION', resource });
}

describe('N-03(b) no portal autenticado', () => {
  it('withTenant recusa antes de iniciar a transação e o escopo externo continua funcional', async () => {
    const fn = vi.fn(async () => 'ok');
    const enter = () => withTenant('clinic', fn);
    await denied('withTenant', enter);
    expect(m.calls).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();
    await expect(enter()).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['db', db],
    ['dbAdmin', dbAdmin],
    ['dbWorker', dbWorker],
  ] as const)('%s, transação, método antecipado, cliente e consulta adiada', async (name, pool) => {
    const execute = pool.execute.bind(pool);
    const transaction = pool.transaction.bind(pool);
    const direct = pool.$client.unsafe;
    const query = pool.$client.unsafe('select 1');
    const prepared = pool.execute(sql`select 1`);
    const fn = vi.fn(async () => 'ok');
    await denied(name, () => execute(sql`select 1`));
    await denied(name, () => transaction(fn));
    await denied(name, () => direct('select 1'));
    await denied(name, () => pool.$client`select 1`);
    await denied(name, () => pool.$client.reserve());
    await denied(name, () => query);
    await denied(name, () => prepared);
    expect(m.calls).not.toHaveBeenCalled();
    expect(fn).not.toHaveBeenCalled();
    await expect(transaction(fn)).resolves.toBe('ok');
    expect(await prepared).toHaveLength(1);
    expect(await query).toHaveLength(1);
    expect(m.calls).toHaveBeenCalledTimes(3);
  });

  it('protege reserva, transação e savepoint obtidos fora do portal', async () => {
    const reserved = await db.$client.reserve();
    await denied('db', () => reserved.unsafe('select 1'));
    await db.$client.begin(async (tx) => {
      await denied('db', () => tx.unsafe('select 1'));
      await tx.savepoint(async (nested) => {
        await denied('db', () => nested`select 1`);
      });
    });
    expect(m.calls.mock.calls.map(([, kind]) => kind)).toEqual([
      'reserve',
      'transaction',
      'transaction',
    ]);
  });

  it('criação administrativa recusa antes do cache e protege o transporte já obtido', async () => {
    await denied('createAdminClient', createAdminClient);
    expect(m.admin).not.toHaveBeenCalled();
    const normal = createAdminClient();
    expect(m.admin).toHaveBeenCalledTimes(1);
    const {
      global: { fetch: send },
    } = m.admin.mock.calls[0]![2];
    await denied('createAdminClient', createAdminClient);
    await denied('createAdminClient', () => send('https://admin.invalid'));
    await denied('createAdminClient', () => findAdminUserByEmail('a@example.test'));
    expect(m.send).not.toHaveBeenCalled();
    expect(createAdminClient()).toBe(normal);
    await expect(findAdminUserByEmail('a@example.test')).resolves.toEqual({ kind: 'missing' });
    expect(m.send).toHaveBeenCalledTimes(1);
  });

  it('isola requisições simultâneas e preserva a recusa no callback e após troca de fluxo', async () => {
    const read = () => db.execute(sql`select 1`);
    const portal = runWithContext({ requestId: 'portal' }, () =>
      runInPartnerScope(async () => {
        await setImmediate();
        return runWithContext({ flow: 'equipe' }, read);
      }),
    );
    const staff = runWithContext({ requestId: 'equipe' }, async () => {
      await setImmediate();
      return read();
    });
    await Promise.all([
      expect(portal).rejects.toBeInstanceOf(PartnerScopeError),
      expect(staff).resolves.toHaveLength(1),
    ]);
    expect(m.calls.mock.calls).toEqual([['equipe', 'query']]);
    expect(await read()).toHaveLength(1);
  });
});
