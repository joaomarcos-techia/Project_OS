/**
 * C9: a retirada só termina quando o nome do login sai da conta no Auth, porque é dele que o portal depende para
 * conectar. O que o banco faz no recolhimento é provado em `scripts/security/partner-api-db.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: m.execute } }));
vi.mock('@/lib/audit/log', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/observability/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/auth/supabase-admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: m.getUserById, updateUserById: m.updateUserById } },
  }),
}));

const { retirePartnerLogins } = await import('./partner-reconcile');

const LOGIN = `qoro_p_${'a'.repeat(32)}`;

/** Banco simulado pelo texto da consulta. */
function database(
  opts: {
    retired?: number;
    pending?: string[];
    active?: string | null;
    directWrite?: 'ok' | 'recusado';
  } = {},
) {
  const seen: string[] = [];
  let marked = opts.pending ?? [];
  m.execute.mockImplementation(async (query: unknown) => {
    const text = JSON.stringify(query);
    if (text.includes('login_recolhe')) {
      seen.push('recolhe');
      return [{ n: opts.retired ?? 0 }];
    }
    if (text.includes('UPDATE auth.users')) {
      seen.push('tira no banco');
      if (opts.directWrite === 'recusado') throw new Error('permission denied');
      if (opts.directWrite === 'ok') marked = [];
      return [];
    }
    if (text.includes('raw_app_meta_data')) {
      seen.push('pendentes');
      return marked.map((userId) => ({ userId }));
    }
    seen.push('religado');
    return opts.active ? [{ login: opts.active }] : [];
  });
  return seen;
}

const account = (marker: unknown) => ({
  data: { user: { app_metadata: { qoro_partner: marker } } },
  error: null,
});
const written = () => m.updateUserById.mock.calls.map((call) => call[1].app_metadata.qoro_partner);

beforeEach(() => {
  vi.resetAllMocks();
  m.getUserById.mockResolvedValue(account({ password: 'set', invite: 'convite', login: LOGIN }));
  m.updateUserById.mockResolvedValue({ error: null });
});

describe('retirePartnerLogins', () => {
  it('com a API do Auth fora, a marca sai pelo banco e nada fica pendente', async () => {
    m.updateUserById.mockResolvedValue({ error: new Error('auth fora') });
    database({ retired: 1, pending: ['conta'], directWrite: 'ok' });
    await expect(retirePartnerLogins()).resolves.toBeUndefined();
    expect(m.updateUserById).not.toHaveBeenCalled();
  });

  it('com a escrita no banco recusada, a marca sai pela API do Auth', async () => {
    database({ retired: 1, pending: ['conta'], directWrite: 'recusado' });
    await retirePartnerLogins();
    expect(written()).toEqual([{ password: 'set', invite: 'convite' }]);
  });

  it('tira da conta só o nome do login e mantém a marca de parceiro', async () => {
    database({ retired: 1, pending: ['conta'] });
    await retirePartnerLogins();
    expect(written()).toEqual([{ password: 'set', invite: 'convite' }]);
  });

  it('repete o recolhimento depois de confirmado, para a sessão que reconectou', async () => {
    const seen = database({ retired: 1 });
    await retirePartnerLogins();
    expect(seen).toEqual(['recolhe', 'recolhe', 'tira no banco', 'pendentes']);
    expect(m.getUserById).not.toHaveBeenCalled();
  });

  it('não apaga o login que um aceite novo religou enquanto a marca saía', async () => {
    database({ pending: ['conta'], active: LOGIN });
    await retirePartnerLogins();
    expect(written().at(-1)).toEqual({
      password: 'set',
      invite: 'convite',
      login: LOGIN,
      grant: expect.any(String),
    });
  });

  it('falha no Auth tenta as demais contas e é devolvida a quem chamou', async () => {
    database({ pending: ['primeira', 'segunda'] });
    m.updateUserById.mockResolvedValueOnce({ error: new Error('auth fora') });
    await expect(retirePartnerLogins()).rejects.toThrow('auth fora');
    expect(m.updateUserById).toHaveBeenCalledTimes(2);
  });
});
