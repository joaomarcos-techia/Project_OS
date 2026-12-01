/**
 * Regressão do reuso do código TOTP nas ações privilegiadas do console fora de Convênios (impersonate e revisão do
 * AbacatePay). O Supabase aceita o mesmo código num challenge novo enquanto ele vale (~90 s); antes desta correção,
 * a mesma submissão abria dois impersonates (em clínicas diferentes) e autorizava dois reprocessamentos.
 *
 * A trava (`claimStepUpTx`) é simulada aqui com memória: a semântica no banco (lock por super admin, janela de 5 min,
 * corrida) está provada em scripts/security/health-insurance-platform-db.ts, provas 9–11.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ReviewModule from '@/contexts/billing/internal/abacatepay-review';

const m = vi.hoisted(() => ({
  guard: vi.fn(),
  factors: vi.fn(),
  verify: vi.fn(),
  user: vi.fn(),
  audit: vi.fn(),
  createSession: vi.fn(),
  setCookie: vi.fn(),
  authorize: vi.fn(),
  worker: vi.fn(),
  order: [] as string[],
  used: new Set<string>(),
}));
vi.mock('../_lib/guard', () => ({ guardAdminAccess: m.guard }));
vi.mock('@/lib/auth/supabase-server', () => ({ createServerClient: async () => ({}) }));
vi.mock('@/lib/auth/mfa', () => ({ listFactors: m.factors, challengeAndVerify: m.verify }));
vi.mock('@/lib/auth/tenant-context', () => ({ requireUser: m.user }));
vi.mock('@/lib/audit/super-admin', () => ({ superAdminAction: m.audit }));
vi.mock('@/lib/audit/request-context', () => ({ buildRequestContext: () => ({ ip: null, userAgent: null }) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: () => {
    throw new Error('NEXT_REDIRECT');
  },
}));
vi.mock('@/lib/env', () => ({ assertImpersonationRuntimeReady: () => undefined, env: {} }));
vi.mock('@/lib/impersonation', () => ({
  createImpersonationSessionTx: m.createSession,
  setImpersonationCookie: m.setCookie,
  stopImpersonation: vi.fn(),
}));
vi.mock('@/lib/observability/capture', () => ({ captureBackgroundError: vi.fn() }));
vi.mock('@/contexts/billing/internal/abacatepay-processing', () => ({ reconcileAbacatePayInbox: m.worker }));
vi.mock('@/contexts/billing/internal/abacatepay-review', async (orig) => ({
  ...(await orig<typeof ReviewModule>()),
  authorizeAbacatePayReplayTx: m.authorize,
}));
vi.mock('@/lib/auth/step-up-replay', () => {
  class StepUpReplayError extends Error {
    readonly code = 'step_up_replay';
    constructor() {
      super('Este código do autenticador já foi usado. Aguarde o próximo código e tente de novo.');
    }
  }
  return {
    STEP_UP_REF_FIELD: 'step_up_ref',
    StepUpReplayError,
    stepUpReference: ({ userId, factorId, code }: { userId: string; factorId: string; code: string }) =>
      `${userId}|${factorId}|${code}`,
    claimStepUpTx: async (_tx: unknown, { userId, ref }: { userId: string; ref: string }) => {
      m.order.push('claim');
      const key = `${userId}|${ref}`;
      if (m.used.has(key)) throw new StepUpReplayError();
      m.used.add(key);
    },
  };
});

import { replayAbacatePayReviewAction } from './abacatepay-review';
import { startImpersonationAction } from './impersonation';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const C1 = '22222222-2222-4222-8222-222222222222';
const C2 = '33333333-3333-4333-8333-333333333333';

beforeEach(() => {
  vi.clearAllMocks();
  m.order.length = 0;
  m.used.clear();
  m.guard.mockResolvedValue(undefined);
  m.factors.mockResolvedValue([{ id: 'factor_synthetic', status: 'verified' }]);
  // Como o GoTrue: challenge novo + código ainda válido → aceito de novo.
  m.verify.mockResolvedValue(undefined);
  m.user.mockResolvedValue({ userId: ADMIN });
  m.audit.mockImplementation(async (_o: unknown, fn: (tx: object) => Promise<unknown>) => fn({}));
  m.createSession.mockImplementation(async () => {
    m.order.push('session');
    return 'imp-1';
  });
  m.authorize.mockImplementation(async () => {
    m.order.push('authorize');
    return { approvalId: ADMIN, state: 'queued' };
  });
  m.worker.mockResolvedValue({ scanned: 1, review: 1, applied: 0 });
});

const impersonate = async (clinicId: string, code: string) => {
  const f = new FormData();
  f.set('clinicId', clinicId);
  f.set('code', code);
  try {
    return await startImpersonationAction({ error: null }, f);
  } catch (e) {
    if ((e as Error).message === 'NEXT_REDIRECT') return 'redirect';
    throw e;
  }
};
const replay = (eventId: string, code: string) => {
  const f = new FormData();
  Object.entries({
    accountId: ADMIN,
    eventId,
    clinicId: C1,
    snapshot: 'a'.repeat(64),
    reason: 'provider_recovered',
    evidenceReference: 'INC-SINTETICO-001',
    code,
  }).forEach(([k, v]) => f.set(k, v));
  return replayAbacatePayReviewAction({ error: null }, f);
};

describe('impersonate: um código por sessão', () => {
  it('o mesmo código não abre um segundo impersonate (nem em outra clínica); um código novo abre', async () => {
    expect(await impersonate(C1, '123456')).toBe('redirect');
    expect(await impersonate(C2, '123456')).toEqual({ error: expect.stringMatching(/já foi usado/u) });
    expect(m.createSession).toHaveBeenCalledTimes(1);
    expect(m.setCookie).toHaveBeenCalledTimes(1);
    expect(await impersonate(C2, '654321')).toBe('redirect');
    expect(m.createSession).toHaveBeenCalledTimes(2);
  });

  it('a reserva vem antes da sessão e a referência vai para super_admin_actions', async () => {
    await impersonate(C1, '123456');
    expect(m.order).toEqual(['claim', 'session']);
    expect(m.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'impersonate_start',
        payload: { clinicId: C1, step_up_ref: `${ADMIN}|factor_synthetic|123456` },
      }),
      expect.any(Function),
    );
  });

  it('código inválido no provedor: nada é reservado nem criado', async () => {
    m.verify.mockRejectedValueOnce(new Error('Código inválido.'));
    expect(await impersonate(C1, '123456')).toEqual({ error: 'Código inválido.' });
    expect(m.order).toEqual([]);
  });
});

describe('revisão do AbacatePay: um código por autorização', () => {
  it('o mesmo código não autoriza um segundo reprocessamento; nada é enfileirado na recusa', async () => {
    expect((await replay('log_a', '123456')).error).toBeNull();
    const second = await replay('log_b', '123456');
    expect(second.error).toMatch(/já foi usado/u);
    expect(m.authorize).toHaveBeenCalledTimes(1);
    expect(m.worker).toHaveBeenCalledTimes(1);
    expect((await replay('log_b', '654321')).error).toBeNull();
    expect(m.authorize).toHaveBeenCalledTimes(2);
  });

  it('a reserva vem antes da autorização e a referência vai para super_admin_actions', async () => {
    await replay('log_a', '123456');
    expect(m.order).toEqual(['claim', 'authorize']);
    expect(m.audit.mock.calls[0]![0]).toMatchObject({
      action: 'abacatepay_review_replay_authorized',
      payload: { eventId: 'log_a', step_up_ref: `${ADMIN}|factor_synthetic|123456` },
    });
  });
});
