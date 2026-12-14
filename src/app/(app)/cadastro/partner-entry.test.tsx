import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  signOut: vi.fn(),
  setting: vi.fn(),
  execute: vi.fn(),
  owned: vi.fn(),
  bind: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error('REDIRECT:' + url);
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/env', () => ({
  env: { SIGNUP_ENABLED: true, SIGNUP_AUTH_ENABLED: true, SIGNUP_IDENTITY_ENABLED: true },
}));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: async () => ({
    auth: { signInWithPassword: m.auth, getUser: m.auth, signOut: m.signOut },
  }),
}));
vi.mock('@/lib/auth/tenant-context', () => ({ readAuthoritativeProfile: async () => null }));
vi.mock('@/lib/auth/rate-limit', () => ({
  getClientIp: () => '127.0.0.1',
  assertLoginAllowed: async () => ({ ok: true }),
}));
vi.mock('@/lib/auth/email-hash', () => ({ hashEmail: () => 'synthetic' }));
vi.mock('@/lib/auth/login-audit', () => ({
  recordLoginAttempt: vi.fn(),
  readLastAccessSummary: async () => null,
}));
vi.mock('@/lib/auth/login-attempts-fallback', () => ({}));
vi.mock('@/app/(app)/_lib/tiss-footprint', () => ({}));
vi.mock('@/lib/observability/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/email/resend', () => ({}));
vi.mock('@/lib/auth/supabase-admin', () => ({}));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: m.execute } }));
vi.mock('@/lib/platform-settings', () => ({ readPlatformSetting: m.setting }));
vi.mock('@/contexts/identity/internal/password-reset-email', () => ({}));
vi.mock('@/contexts/onboarding/internal/signup-draft', () => ({
  readOwnedSignupReference: m.owned,
}));
vi.mock('@/contexts/onboarding/internal/signup-session', () => ({}));
vi.mock('@/contexts/onboarding', async () => ({
  readOwnedSignupReference: m.owned,
  ensurePasswordAuthenticatedSignupAuthBinding: m.bind,
  readSignupAuthBinding: (await import('@/contexts/onboarding/internal/signup-auth-binding'))
    .readSignupAuthBinding,
  resolveSignupDraftEntry: (await import('@/contexts/onboarding/internal/signup-auth-admin'))
    .resolveSignupDraftEntry,
}));
vi.mock('./signup-questions', () => ({ SignupQuestions: () => <div data-form="start" /> }));
vi.mock('./continuar/continue-signup-form', () => ({
  ContinueSignupForm: () => <div data-form="continue" />,
}));

import { loginAction } from '../login/actions';
import ContinueSignupPage from './continuar/page';
import CadastroPage from './page';

// S2-20 e TC-PAR-35. Em cada linha, o destino do login e o acesso direto às duas páginas.
// A conta de parceiro também traz um cadastro válido anterior, para testar a precedência.
const cases = [
  ['ligada', 'pendente', 'convite', 'fechado', 'fechado'],
  ['ligada', 'ativo', 'convite', 'fechado', 'fechado'],
  ['ligada', 'suspenso', 'neutro', 'fechado', 'fechado'],
  ['ligada', 'revogado', 'neutro', 'aberto', 'fechado'],
  ['ligada', 'expirado', 'neutro', 'aberto', 'fechado'],
  ['ligada', 'cancelado', 'neutro', 'aberto', 'fechado'],
  ['ligada', 'marcada', 'portal', 'fechado', 'fechado'],
  ['ligada', 'sem nada', 'neutro', 'aberto', 'fechado'],
  ['ligada', 'rascunho próprio', 'continuar', 'aberto', 'aberto'],
  ['desligada', 'pendente', 'neutro', 'fechado', 'fechado'],
  ['desligada', 'ativo', 'neutro', 'fechado', 'fechado'],
  ['desligada', 'suspenso', 'neutro', 'fechado', 'fechado'],
  ['desligada', 'revogado', 'neutro', 'aberto', 'fechado'],
  ['desligada', 'expirado', 'neutro', 'aberto', 'fechado'],
  ['desligada', 'cancelado', 'neutro', 'aberto', 'fechado'],
  ['desligada', 'marcada', 'portal', 'fechado', 'fechado'],
  ['desligada', 'sem nada', 'neutro', 'aberto', 'fechado'],
  ['desligada', 'rascunho próprio', 'continuar', 'aberto', 'aberto'],
  ['ilegível', 'pendente', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'ativo', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'suspenso', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'revogado', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'expirado', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'cancelado', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'marcada', 'portal', 'fechado', 'fechado'],
  ['ilegível', 'sem nada', 'erro', 'fechado', 'fechado'],
  ['ilegível', 'rascunho próprio', 'erro', 'fechado', 'fechado'],
] as const;
const routes = {
  convite: '/parceiro/convite',
  neutro: '/sem-acesso',
  portal: '/parceiro',
  continuar: '/cadastro/continuar',
};
const dialect = new PgDialect();
const email = 'verified@example.invalid';
const id = '11111111-1111-4111-8111-111111111111';

describe.each(cases)('parceiros %s, %s', (flag, state, login, start, continuation) => {
  function arrange() {
    vi.clearAllMocks();
    if (flag === 'ilegível') m.setting.mockRejectedValue(new Error('indisponível'));
    else m.setting.mockResolvedValue(flag === 'ligada');
    const draft = !['sem nada', 'revogado', 'expirado', 'cancelado'].includes(state);
    const signupRef = 'a'.repeat(64);
    m.auth.mockResolvedValue({
      data: {
        user: {
          id,
          email,
          email_confirmed_at: '2026-01-01T00:00:00Z',
          app_metadata: {
            ...(state === 'marcada' ? { qoro_partner: {} } : {}),
            ...(draft
              ? {
                  qoro_self_service_signup: {
                    version: 1,
                    kind: 'self_service',
                    signup_ref: signupRef,
                    password_state: 'set',
                  },
                }
              : {}),
          },
        },
      },
      error: null,
    });
    m.owned.mockResolvedValue(
      draft ? { ok: true, signupRef, credentialState: 'completed' } : { ok: false, reason: 'gone' },
    );
    m.bind.mockResolvedValue({ ok: true });
    m.execute.mockImplementation(async (query: SQL) => {
      const { sql, params } = dialect.sqlToQuery(query);
      if (sql.includes('convidado_email') && params[0] === email) {
        return state === 'pendente' ||
          (state === 'expirado' && !sql.includes('convite_expira_em > now()'))
          ? [{ achou: 1 }]
          : [];
      }
      if (
        sql.includes('user_id') &&
        params[0] === id &&
        (state === 'ativo' ||
          state === 'suspenso' ||
          state === 'revogado' ||
          state === 'cancelado') &&
        sql.includes("'" + state + "'")
      )
        return [{ status: state }];
      return [];
    });
  }

  it('login preserva a sessão', async () => {
    arrange();
    const form = new FormData();
    form.set('email', email);
    form.set('password', 'exemplo-local');
    const attempt = loginAction({ error: null }, form);
    if (login === 'erro')
      await expect(attempt).resolves.toEqual({
        error: expect.stringContaining('verificar seu acesso'),
      });
    else await expect(attempt).rejects.toThrow('REDIRECT:' + routes[login]);
    expect(m.signOut).not.toHaveBeenCalled();
    expect(m.bind).toHaveBeenCalledTimes(login === 'continuar' ? 1 : 0);
  });
  it('entrada direta no cadastro', async () => {
    arrange();
    const html = renderToStaticMarkup(await CadastroPage());
    expect(html.includes('data-form="start"')).toBe(start === 'aberto');
    expect(html.includes('Cadastro indisponível')).toBe(start === 'fechado');
  });
  it('continuação direta do cadastro', async () => {
    arrange();
    const html = renderToStaticMarkup(await ContinueSignupPage());
    expect(html.includes('data-form="continue"')).toBe(continuation === 'aberto');
    expect(html.includes('Não foi possível retomar o cadastro')).toBe(continuation === 'fechado');
    if (continuation === 'fechado') expect(m.owned).not.toHaveBeenCalled();
  });
});
