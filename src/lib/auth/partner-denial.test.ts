/**
 * T-PAR-03 — contador e agência são recusados pelas portas da clínica NO SERVIDOR.
 *
 * Identidade de parceiro não tem `profile`: o hook do Auth não injeta claims e a porta única
 * responde NO_PROFILE. Aqui exercitamos a porta de verdade (só Auth e banco são dublês) e as
 * guardas de ação, página e recurso. Não substitui a prova rota a rota com sessão real, que
 * depende do login do parceiro (T-PAR-02).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const PARTNER = '11111111-1111-1111-8111-111111111111';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/impersonation', () => ({ resolveImpersonation: vi.fn(async () => null) }));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: PARTNER } }, error: null }) },
  }),
}));
vi.mock('@/lib/db', () => {
  const chain = () => {
    const query: Record<string, unknown> = {};
    for (const method of ['from', 'innerJoin', 'leftJoin', 'where']) query[method] = () => query;
    query.limit = () => Promise.resolve([]); // não há profile para a identidade de parceiro
    return query;
  };
  const db = {
    select: chain,
    execute: async () => [],
    transaction: async (run: (tx: unknown) => unknown) => run(db),
  };
  return { dbAdmin: db };
});

beforeEach(() => vi.resetModules());

describe('identidade de parceiro (sem profile) nas portas da clínica', () => {
  it('a porta única responde NO_PROFILE e não há usuário atual', async () => {
    const { authenticate, getCurrentUser } = await import('./tenant-context');
    await expect(authenticate()).resolves.toEqual({ ok: false, reason: 'NO_PROFILE' });
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it('nega toda permissão da equipe em Server Action', async () => {
    const { authorizeAction } = await import('./action-guard');
    const { ALL_PERMISSIONS } = await import('./permissions');
    for (const permission of ALL_PERMISSIONS) {
      for (const mode of ['fresh', 'cached'] as const) {
        await expect(authorizeAction(permission, mode)).resolves.toMatchObject({
          ok: false,
          reason: 'NO_PROFILE',
          httpStatus: 401,
        });
      }
    }
  });

  it('nega as guardas que lançam, usadas pelos casos de uso', async () => {
    const guards = await import('./tenant-context');
    const { PERMISSIONS } = await import('./permissions');
    for (const guard of [
      () => guards.requireUser(),
      () => guards.requireClinicId(),
      () => guards.requireRole(['owner']),
      () => guards.requireCachedPermission(PERMISSIONS.VIEW_PATIENT),
      () => guards.requireCachedAnyPermission([PERMISSIONS.VIEW_PATIENT]),
      () => guards.requireFreshPermission(PERMISSIONS.MANAGE_PARTNERS),
      () => guards.requireSuperAdmin(),
    ]) {
      await expect(guard()).rejects.toMatchObject({ reason: 'NO_PROFILE' });
    }
  });

  it('URL direta: página e recurso mandam ao login sem devolver clínica', async () => {
    const { pageGate, requirePageUser, resourceGate } = await import('./page-guard');
    const { PERMISSIONS } = await import('./permissions');
    for (const gate of [
      () => pageGate([PERMISSIONS.VIEW_PATIENT]),
      () => resourceGate([PERMISSIONS.VIEW_PRONTUARIO]),
      () => requirePageUser(),
    ]) {
      await expect(gate()).rejects.toThrow('NEXT_REDIRECT /login');
    }
  });
});
