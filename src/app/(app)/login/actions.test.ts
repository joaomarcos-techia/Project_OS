import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  assertLoginAllowed: vi.fn(),
  assertPasswordResetAllowed: vi.fn(),
  checkLoginByAuditTrail: vi.fn(),
  tissPasswordAge: vi.fn(),
  createPasswordResetRedirectUrl: vi.fn(),
  createServerClient: vi.fn(),
  ensurePasswordAuthenticatedSignupAuthBinding: vi.fn(),
  readOwnedSignupReference: vi.fn(),
  signup: { SIGNUP_AUTH_ENABLED: true, SIGNUP_IDENTITY_ENABLED: true },
  getAal: vi.fn(),
  getClientIp: vi.fn(),
  hashEmail: vi.fn(),
  headers: vi.fn(),
  isRole: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
  metricsEmit: vi.fn(),
  postLoginRedirect: vi.fn(),
  readAuthoritativeProfile: vi.fn(),
  readSignupAuthBinding: vi.fn(),
  resolvePreTenantOnboarding: vi.fn(),
  recordLoginAttempt: vi.fn(),
  redirect: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  cookieSet: vi.fn(),
  lookupPartnerResume: vi.fn(),
  readPlatformSetting: vi.fn(),
  dbExecute: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: mocks.headers,
  cookies: async () => ({ set: mocks.cookieSet }),
}));
vi.mock('@/lib/auth/partner-resume', () => ({
  lookupPartnerResume: mocks.lookupPartnerResume,
}));
// A retomada usa o leitor real com a configuração e o banco simulados.
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: mocks.dbExecute } }));
vi.mock('@/lib/platform-settings', () => ({ readPlatformSetting: mocks.readPlatformSetting }));
vi.mock('@/contexts/identity/internal/password-reset-email', () => ({
  sendPasswordResetEmail: mocks.sendPasswordResetEmail,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/env', () => ({ env: mocks.signup }));
vi.mock('@/contexts/onboarding', () => ({
  readOwnedSignupReference: mocks.readOwnedSignupReference,
  ensurePasswordAuthenticatedSignupAuthBinding: mocks.ensurePasswordAuthenticatedSignupAuthBinding,
  readSignupAuthBinding: mocks.readSignupAuthBinding,
}));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: mocks.createServerClient,
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  readAuthoritativeProfile: mocks.readAuthoritativeProfile,
}));
vi.mock('@/lib/auth/pretenant-onboarding', () => ({
  resolvePreTenantOnboarding: mocks.resolvePreTenantOnboarding,
}));
vi.mock('@/lib/auth/email-hash', () => ({ hashEmail: mocks.hashEmail }));
vi.mock('@/lib/auth/login-audit', () => ({
  recordLoginAttempt: mocks.recordLoginAttempt,
  readLastAccessSummary: vi.fn(async () => ({ previousSuccessAt: null, failuresSince: 0 })),
}));
vi.mock('@/lib/auth/login-attempts-fallback', () => ({
  checkLoginByAuditTrail: mocks.checkLoginByAuditTrail,
}));
vi.mock('@/lib/auth/security-profile/password-lifecycle', () => ({
  tissPasswordAge: mocks.tissPasswordAge,
}));
vi.mock('@/app/(app)/_lib/tiss-footprint', () => ({ readTissFootprintLazy: vi.fn() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  assertLoginAllowed: mocks.assertLoginAllowed,
  assertPasswordResetAllowed: mocks.assertPasswordResetAllowed,
  getClientIp: mocks.getClientIp,
}));
vi.mock('@/lib/auth/policies', () => ({ postLoginRedirect: mocks.postLoginRedirect }));
vi.mock('@/lib/auth/mfa', () => ({ getAal: mocks.getAal }));
vi.mock('@/lib/auth/roles', () => ({ isRole: mocks.isRole }));
vi.mock('@/lib/http/application-url', () => ({
  createPasswordResetRedirectUrl: mocks.createPasswordResetRedirectUrl,
}));
vi.mock('@/lib/observability/logger', () => ({
  logger: { error: mocks.loggerError, warn: mocks.loggerWarn },
}));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: mocks.metricsEmit } }));

import type * as PartnerResume from '@/lib/auth/partner-resume';

import { forgotPasswordAction } from './actions';

const PREVIOUS = { error: null, sent: false };

function form(email: string): FormData {
  const data = new FormData();
  data.set('email', email);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.headers.mockResolvedValue(new Headers());
  mocks.getClientIp.mockReturnValue('203.0.113.7');
  mocks.hashEmail.mockReturnValue('email-hash');
  mocks.assertPasswordResetAllowed.mockResolvedValue({ ok: true });
  mocks.createPasswordResetRedirectUrl.mockReturnValue('https://app.qoro.test/reset-password');
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  mocks.sendPasswordResetEmail.mockResolvedValue('sent');
  mocks.createServerClient.mockResolvedValue({
    auth: { resetPasswordForEmail: mocks.resetPasswordForEmail },
  });
});

describe('forgotPasswordAction', () => {
  it('recusa sintaxe inválida antes do rate limit ou do provedor', async () => {
    const result = await forgotPasswordAction(PREVIOUS, form('email-invalido'));

    expect(result).toEqual({ error: 'Informe um e-mail válido.', sent: false });
    expect(mocks.assertPasswordResetAllowed).not.toHaveBeenCalled();
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('normaliza o e-mail e envia o link pelo caminho próprio, não pelo template do painel', async () => {
    const result = await forgotPasswordAction(PREVIOUS, form('  PESSOA@EXAMPLE.TEST  '));

    expect(mocks.assertPasswordResetAllowed).toHaveBeenCalledWith('203.0.113.7', 'email-hash');
    expect(mocks.hashEmail).toHaveBeenCalledWith('pessoa@example.test');
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith('pessoa@example.test');
    // `resetPasswordForEmail` mandava o template do painel, cujo link sempre
    // terminava em "Link inválido ou expirado" (29/09/2026). Não pode voltar.
    expect(mocks.resetPasswordForEmail).not.toHaveBeenCalled();
    expect(result).toEqual({ error: null, sent: true });
  });

  it.each(['sent', 'no_account', 'failed'] as const)(
    'resposta idêntica em qualquer desfecho (%s) — não revela se a conta existe',
    async (outcome) => {
      mocks.sendPasswordResetEmail.mockResolvedValue(outcome);
      const result = await forgotPasswordAction(PREVIOUS, form('pessoa@example.test'));
      expect(result).toEqual({ error: null, sent: true });
    },
  );

  it('responde genericamente quando o limite está esgotado', async () => {
    mocks.assertPasswordResetAllowed.mockResolvedValue({
      ok: false,
      reason: 'rate_limited',
    });

    const result = await forgotPasswordAction(PREVIOUS, form('pessoa@example.test'));

    expect(result).toEqual({ error: null, sent: true });
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.ratelimit.tripped', {
      route: 'forgot-password',
    });
  });

  it('não expõe falha de envio', async () => {
    mocks.sendPasswordResetEmail.mockResolvedValue('failed');

    const result = await forgotPasswordAction(PREVIOUS, form('pessoa@example.test'));

    expect(result).toEqual({ error: null, sent: true });
    expect(mocks.loggerWarn).toHaveBeenCalledWith('forgot_password.request_failed', {
      reason: 'delivery',
    });
  });

  it('não expõe exceção operacional nem dados pessoais no log', async () => {
    mocks.sendPasswordResetEmail.mockRejectedValue(new Error('auth unavailable'));

    const result = await forgotPasswordAction(PREVIOUS, form('pessoa@example.test'));

    expect(result).toEqual({ error: null, sent: true });
    expect(mocks.loggerError).toHaveBeenCalledWith('forgot_password.request_failed', {
      reason: 'Error',
    });
  });
});

/* ===================================================================== */
/* Captcha do Supabase (ADR-060, O-2b)                                    */
/* ===================================================================== */

describe('repasse do captchaToken', () => {
  function loginForm(over: Record<string, string> = {}): FormData {
    const data = new FormData();
    data.set('email', 'pessoa@example.test');
    data.set('password', 'senha-correta-123');
    for (const [k, v] of Object.entries(over)) data.set(k, v);
    return data;
  }

  beforeEach(() => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true });
    mocks.createServerClient.mockResolvedValue({
      auth: {
        resetPasswordForEmail: mocks.resetPasswordForEmail,
        signInWithPassword: mocks.signInWithPassword,
        signOut: mocks.signOut,
      },
    });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    });
  });

  it('OMITE options quando não há token — não manda captchaToken vazio', async () => {
    const { loginAction } = await import('./actions');
    await loginAction({ error: null }, loginForm());

    // `{ captchaToken: '' }` seria token INVÁLIDO para o GoTrue, não ausente:
    // com o captcha ligado, todo login falharia.
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'pessoa@example.test',
      password: 'senha-correta-123',
    });
  });

  it('repassa o token quando o widget produziu um', async () => {
    const { loginAction } = await import('./actions');
    await loginAction({ error: null }, loginForm({ captchaToken: '0.tok-do-widget' }));

    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: 'pessoa@example.test',
      password: 'senha-correta-123',
      options: { captchaToken: '0.tok-do-widget' },
    });
  });

  it('captcha reprovado NÃO conta como tentativa de credencial', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: 'captcha_failed', message: 'captcha protection: request disallowed' },
    });

    const { loginAction } = await import('./actions');
    const result = await loginAction({ error: null }, loginForm({ captchaToken: 'gasto' }));

    // O ponto: contar isto em login_attempts deixaria um widget expirado
    // bloquear a conta de quem digitou a senha CERTA, e envenenaria o sinal de
    // brute-force com ruído de configuração.
    expect(mocks.recordLoginAttempt).not.toHaveBeenCalled();
    expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.login.failed', {
      reason: 'captcha_failed',
    });
    expect(result.error).toMatch(/verificação de segurança/i);
    expect(result.error).not.toMatch(/senha/i);
  });

  // UX-002 (docs/otimização_ui_final.md): falha do serviço não vira "senha inválida".
  it.each([
    [
      'rede (AuthRetryableFetchError, status 0)',
      { name: 'AuthRetryableFetchError', status: 0, message: 'fetch failed' },
    ],
    [
      'gateway (AuthRetryableFetchError, 503)',
      { name: 'AuthRetryableFetchError', status: 503, message: 'Service Unavailable' },
    ],
    [
      'erro interno do GoTrue (500)',
      { name: 'AuthApiError', status: 500, message: 'Internal Server Error' },
    ],
  ])(
    'serviço fora do ar (%s) não conta como tentativa e explica a falha',
    async (_caso, authError) => {
      mocks.signInWithPassword.mockResolvedValue({ data: { user: null }, error: authError });

      const { loginAction } = await import('./actions');
      const result = await loginAction({ error: null }, loginForm());

      expect(mocks.recordLoginAttempt).not.toHaveBeenCalled();
      expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.login.failed', {
        reason: 'auth_unavailable',
      });
      expect(result.error).toMatch(/serviço de login/i);
      expect(result.error).toMatch(/não foi verificada/i);
    },
  );

  it('credencial errada (400) continua com a mensagem genérica, não a de serviço', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: {
        name: 'AuthApiError',
        status: 400,
        code: 'invalid_credentials',
        message: 'Invalid login credentials',
      },
    });

    const { loginAction } = await import('./actions');
    const result = await loginAction({ error: null }, loginForm());

    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith('email-hash', '203.0.113.7', false);
    expect(result).toEqual({ error: 'Email ou senha inválidos.' });
  });

  it('credencial inválida continua contando e com a mensagem genérica', async () => {
    const { loginAction } = await import('./actions');
    const result = await loginAction({ error: null }, loginForm());

    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith('email-hash', '203.0.113.7', false);
    expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.login.failed', {
      reason: 'invalid_credentials',
    });
    expect(result).toEqual({ error: 'Email ou senha inválidos.' });
  });

  it('recuperação mantém a resposta indistinguível mesmo com captcha no formulário', async () => {
    // O token ia para o GoTrue, cujo captcha está desligado — ninguém o
    // verificava. O envio agora é nosso; o que protege a rota é o rate limit.
    const data = new FormData();
    data.set('email', 'pessoa@example.test');
    data.set('captchaToken', '0.tok-recovery');
    const result = await forgotPasswordAction(PREVIOUS, data);

    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith('pessoa@example.test');
    expect(result).toEqual({ error: null, sent: true });
  });
});

describe('login de usuário verificado pré-tenant', () => {
  function loginForm(): FormData {
    const data = new FormData();
    data.set('email', 'verified@example.invalid');
    data.set('password', 'senha-correta-123');
    return data;
  }

  beforeEach(() => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: '11111111-1111-4111-8111-111111111111' } },
      error: null,
    });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.createServerClient.mockResolvedValue({
      auth: {
        signInWithPassword: mocks.signInWithPassword,
        signOut: mocks.signOut,
      },
    });
    mocks.readAuthoritativeProfile.mockResolvedValue(null);
    mocks.resolvePreTenantOnboarding.mockResolvedValue({
      ok: true,
      kind: 'pretenant',
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'verified@example.invalid',
    });
    mocks.lookupPartnerResume.mockResolvedValue('none');
    mocks.signup.SIGNUP_AUTH_ENABLED = true;
    mocks.readOwnedSignupReference.mockResolvedValue({ ok: true, signupRef: 'a'.repeat(64) });
    mocks.ensurePasswordAuthenticatedSignupAuthBinding.mockResolvedValue({ ok: true });
    mocks.readSignupAuthBinding.mockReturnValue(null);
    mocks.isRole.mockReturnValue(true);
    mocks.getAal.mockResolvedValue('aal1');
    mocks.postLoginRedirect.mockReturnValue('/dashboard');
    mocks.redirect.mockImplementation((destination: string) => {
      throw new Error(`REDIRECT:${destination}`);
    });
  });

  it('parceiro sem perfil de equipe vai para a área dele, nunca para o cadastro de clínica', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          app_metadata: { qoro_partner: { password: 'set' } },
        },
      },
      error: null,
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/parceiro');
    expect(mocks.resolvePreTenantOnboarding).not.toHaveBeenCalled();
  });

  // Convite aberto ou aceite que parou depois do banco (sessão perdida): conta sem marca.
  const SIGNUP = [
    ['ligado', { ok: true, kind: 'pretenant' }],
    ['desligado', { ok: false, reason: 'unavailable' }],
  ] as const;
  const onboardingAs = (onboarding: (typeof SIGNUP)[number][1]) =>
    mocks.resolvePreTenantOnboarding.mockResolvedValue({
      ...onboarding,
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'verified@example.invalid',
    });

  it.each(SIGNUP)(
    'cadastro %s: quem tem convite a concluir volta a ele, sem sair da sessão (DT-24)',
    async (_signup, onboarding) => {
      onboardingAs(onboarding);
      mocks.lookupPartnerResume.mockResolvedValue('pending');
      const form = loginForm();
      form.set('userId', '99999999-9999-4999-8999-999999999999');
      const { loginAction } = await import('./actions');

      await expect(loginAction({ error: null }, form)).rejects.toThrow(
        'REDIRECT:/parceiro/convite',
      );
      // A pendência é procurada pela identidade que o Auth devolveu, não por dado do formulário.
      expect(mocks.lookupPartnerResume).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        'verified@example.invalid',
      );
      expect(mocks.resolvePreTenantOnboarding).not.toHaveBeenCalled();
      expect(mocks.signOut).not.toHaveBeenCalled();
    },
  );

  it('senha errada não consulta convite nem aceite inacabado', async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { status: 400, code: 'invalid_credentials', name: 'AuthApiError' },
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
      error: 'Email ou senha inválidos.',
    });
    expect(mocks.lookupPartnerResume).not.toHaveBeenCalled();
  });

  describe('retomada do convite com a leitura de verdade', () => {
    beforeEach(async () => {
      const actual = await vi.importActual<typeof PartnerResume>('@/lib/auth/partner-resume');
      mocks.lookupPartnerResume.mockImplementation(actual.lookupPartnerResume);
      mocks.readPlatformSetting.mockResolvedValue(true);
      mocks.dbExecute.mockResolvedValue([{ achou: 1 }]);
    });

    const down = () => Promise.reject(new Error('rede'));
    const READS = [
      ['do interruptor', () => mocks.readPlatformSetting.mockImplementationOnce(down)],
      ['do vínculo', () => mocks.dbExecute.mockImplementationOnce(down)],
    ] as const;

    it.each(
      SIGNUP.flatMap(([signup, onboarding]) =>
        READS.map(([read, fail]) => [signup, read, onboarding, fail] as const),
      ),
    )(
      'cadastro %s, falha na leitura %s: pede nova tentativa, mantém a sessão e depois retoma',
      async (_signup, _read, onboarding, fail) => {
        onboardingAs(onboarding);
        fail();
        const { loginAction } = await import('./actions');

        await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
          error: 'Não foi possível verificar seu acesso agora. Tente entrar novamente.',
        });
        expect(mocks.loggerError).toHaveBeenCalledWith(
          'identity.partner_accept.resume_lookup_failed',
          expect.anything(),
        );
        expect(mocks.redirect).not.toHaveBeenCalled();
        expect(mocks.resolvePreTenantOnboarding).not.toHaveBeenCalled();
        expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).not.toHaveBeenCalled();
        expect(mocks.signOut).not.toHaveBeenCalled();

        // A leitura voltou.
        await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
          'REDIRECT:/parceiro/convite',
        );
        expect(mocks.signOut).not.toHaveBeenCalled();
      },
    );

    const ABSENT = [
      [
        'interruptor desligado e ausência confirmada',
        () => {
          mocks.readPlatformSetting.mockResolvedValue(false);
          mocks.dbExecute.mockResolvedValue([]);
        },
      ],
      ['nenhum vínculo', () => mocks.dbExecute.mockResolvedValue([])],
    ] as const;

    it.each(ABSENT)('%s: segue o caminho normal, com cadastro ligado', async (_why, absent) => {
      absent();
      const { loginAction } = await import('./actions');
      await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
        'REDIRECT:/cadastro/continuar',
      );
    });

    it.each(ABSENT)(
      '%s: abre o hub neutro sem encerrar a sessão com cadastro desligado',
      async (_why, absent) => {
        mocks.signup.SIGNUP_AUTH_ENABLED = false;
        onboardingAs(SIGNUP[1][1]);
        absent();
        const { loginAction } = await import('./actions');
        await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
          'REDIRECT:/sem-acesso',
        );
        expect(mocks.signOut).not.toHaveBeenCalled();
        expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).not.toHaveBeenCalled();
      },
    );
  });

  it('sem marca e sem cadastro próprio confirmado não instala marca nem cria clínica', async () => {
    mocks.readOwnedSignupReference.mockResolvedValue({ ok: false, reason: 'gone' });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/sem-acesso');
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).not.toHaveBeenCalled();
  });

  it.each(['cadastro', 'referência'])(
    'uma falha de leitura de %s não comprova ausência',
    async (where) => {
      const failed = { ok: false, reason: 'unavailable' };
      if (where === 'cadastro') mocks.resolvePreTenantOnboarding.mockResolvedValue(failed);
      else mocks.readOwnedSignupReference.mockResolvedValue(failed);
      const { loginAction } = await import('./actions');
      await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
        error: expect.stringContaining('Tente novamente'),
      });
      expect(mocks.signOut).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
      expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).not.toHaveBeenCalled();
    },
  );

  it('revalida marker ready para reparar uma recriação interrompida', async () => {
    mocks.readSignupAuthBinding.mockReturnValue({
      signupRef: 'a'.repeat(64),
      passwordState: 'set',
    });
    const { loginAction } = await import('./actions');

    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
      'REDIRECT:/cadastro/continuar',
    );
    expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).toHaveBeenCalledOnce();
  });

  it('mantém a sessão quando a leitura do cadastro pronto fica indisponível', async () => {
    mocks.readSignupAuthBinding.mockReturnValue({
      signupRef: 'a'.repeat(64),
      passwordState: 'set',
    });
    mocks.ensurePasswordAuthenticatedSignupAuthBinding.mockResolvedValue({
      ok: false,
      reason: 'unavailable',
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
      error: 'Não foi possível consultar seu cadastro agora. Tente novamente.',
    });
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).toHaveBeenCalledOnce();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('retoma cadastro somente depois da seam server-only', async () => {
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
      'REDIRECT:/cadastro/continuar',
    );
    expect(mocks.resolvePreTenantOnboarding).toHaveBeenCalled();
    expect(mocks.ensurePasswordAuthenticatedSignupAuthBinding).toHaveBeenCalledWith({
      userId: '11111111-1111-4111-8111-111111111111',
      email: 'verified@example.invalid',
    });
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('fecha a sessão quando a compatibilidade pré-tenant não prova o draft possuído', async () => {
    mocks.ensurePasswordAuthenticatedSignupAuthBinding.mockResolvedValue({
      ok: false,
      reason: 'obfuscated',
    });
    const { loginAction } = await import('./actions');

    await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
      error: 'Profile inválido. Contate o administrador.',
    });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('preserva redirect de profile/MFA decidido pela seam em caso de corrida', async () => {
    mocks.resolvePreTenantOnboarding.mockResolvedValue({
      ok: true,
      kind: 'redirect',
      route: '/login/mfa',
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/login/mfa');
  });

  it.each(['invalid_session', 'email_unverified', 'profile_denied'])(
    'fecha sessão quando a seam recusa: %s',
    async (reason) => {
      mocks.resolvePreTenantOnboarding.mockResolvedValue({ ok: false, reason });
      const { loginAction } = await import('./actions');
      await expect(loginAction({ error: null }, loginForm())).resolves.toEqual({
        error: 'Profile inválido. Contate o administrador.',
      });
      expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    },
  );

  it('mantém o caminho existente de profile válido e MFA', async () => {
    mocks.readAuthoritativeProfile.mockResolvedValue({
      role: 'owner',
      ativo: true,
      deletedAt: null,
      mfaEnrolledAt: null,
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/dashboard');
    expect(mocks.resolvePreTenantOnboarding).not.toHaveBeenCalled();
    expect(mocks.getAal).toHaveBeenCalled();
    expect(mocks.postLoginRedirect).toHaveBeenCalledWith({
      role: 'owner',
      mfaEnrolledAt: null,
      aal: 'aal1',
    });
  });
});

describe('S8 / requisito 69: Upstash degradado consulta a trilha no banco', () => {
  function loginForm(): FormData {
    const data = new FormData();
    data.set('email', 'pessoa@example.test');
    data.set('password', 'senha-correta-123');
    return data;
  }

  beforeEach(() => {
    mocks.createServerClient.mockResolvedValue({
      auth: { signInWithPassword: mocks.signInWithPassword, signOut: mocks.signOut },
    });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    });
  });

  it('limitador normal: não consulta a trilha', async () => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true });
    const { loginAction } = await import('./actions');
    await loginAction({ error: null }, loginForm());
    expect(mocks.checkLoginByAuditTrail).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).toHaveBeenCalledOnce();
  });

  it('degradado e a trilha libera: segue para a senha', async () => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true, degraded: true });
    mocks.checkLoginByAuditTrail.mockResolvedValue('allowed');
    const { loginAction } = await import('./actions');
    await loginAction({ error: null }, loginForm());
    expect(mocks.checkLoginByAuditTrail).toHaveBeenCalledWith('email-hash', '203.0.113.7');
    expect(mocks.signInWithPassword).toHaveBeenCalledOnce();
  });

  it('degradado e a trilha bloqueia: não tenta a senha, conta a tentativa', async () => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true, degraded: true });
    mocks.checkLoginByAuditTrail.mockResolvedValue('blocked');
    const { loginAction } = await import('./actions');
    const result = await loginAction({ error: null }, loginForm());
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.recordLoginAttempt).toHaveBeenCalledWith('email-hash', '203.0.113.7', false);
    expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.ratelimit.tripped', {
      route: 'login',
      source: 'audit_blocked',
    });
    expect(result).toEqual({
      error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    });
  });

  it('Upstash e banco fora: o login FECHA (nunca tentativa ilimitada)', async () => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true, degraded: true });
    mocks.checkLoginByAuditTrail.mockResolvedValue('unavailable');
    const { loginAction } = await import('./actions');
    const result = await loginAction({ error: null }, loginForm());
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.metricsEmit).toHaveBeenCalledWith('auth.ratelimit.tripped', {
      route: 'login',
      source: 'audit_unavailable',
    });
    expect(result.error).toMatch(/Muitas tentativas/u);
  });
});

describe('S4 / requisito 81: senha vencida no perfil TISS', () => {
  function loginForm(): FormData {
    const data = new FormData();
    data.set('email', 'pessoa@example.test');
    data.set('password', 'SenhaForte7!');
    return data;
  }

  beforeEach(() => {
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true });
    mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.createServerClient.mockResolvedValue({
      auth: { signInWithPassword: mocks.signInWithPassword, signOut: mocks.signOut },
    });
    mocks.readAuthoritativeProfile.mockResolvedValue({
      role: 'gestor',
      ativo: true,
      deletedAt: null,
      clinicId: 'clinic-tiss',
      mfaEnrolledAt: null,
    });
    mocks.isRole.mockReturnValue(true);
    mocks.getAal.mockResolvedValue('aal1');
    mocks.postLoginRedirect.mockReturnValue('/dashboard');
    mocks.redirect.mockImplementation((d: string) => {
      throw new Error(`REDIRECT:${d}`);
    });
    mocks.sendPasswordResetEmail.mockResolvedValue('sent');
  });

  it('vencida: encerra a sessão, manda o link de troca e explica', async () => {
    mocks.tissPasswordAge.mockResolvedValue({ kind: 'must_change' });
    const { loginAction } = await import('./actions');
    const out = await loginAction({ error: null }, loginForm());
    expect(mocks.tissPasswordAge).toHaveBeenCalledWith('u-1', 'clinic-tiss', expect.anything());
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith('pessoa@example.test');
    expect(out.error).toMatch(/Sua senha venceu.*90 dias/u);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('dentro do prazo ou fora do alcance: segue para o painel', async () => {
    for (const age of [{ kind: 'ok', daysLeft: 40 }, null]) {
      mocks.tissPasswordAge.mockResolvedValueOnce(age);
      const { loginAction } = await import('./actions');
      await expect(loginAction({ error: null }, loginForm())).rejects.toThrow(
        'REDIRECT:/dashboard',
      );
    }
    expect(mocks.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});

describe('S2 / requisito 83: o login grava o registro de atividade desta sessão (perfil TISS ligado)', () => {
  const SESSION = 'sess-login-1';
  const token = `h.${Buffer.from(JSON.stringify({ session_id: SESSION })).toString('base64url')}.s`;
  function loginForm(): FormData {
    const data = new FormData();
    data.set('email', 'pessoa@example.test');
    data.set('password', 'SenhaForte7!');
    return data;
  }

  beforeEach(() => {
    vi.stubEnv('TISS_SECURITY_PROFILE_ENFORCE', 'true');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'chave-sintetica-do-servidor-com-mais-de-32-caracteres');
    mocks.cookieSet.mockReset();
    mocks.assertLoginAllowed.mockResolvedValue({ ok: true });
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: 'u-1' }, session: { access_token: token } },
      error: null,
    });
    mocks.createServerClient.mockResolvedValue({
      auth: { signInWithPassword: mocks.signInWithPassword, signOut: mocks.signOut },
    });
    mocks.readAuthoritativeProfile.mockResolvedValue({
      role: 'gestor',
      ativo: true,
      deletedAt: null,
      clinicId: 'clinic-tiss',
      mfaEnrolledAt: null,
    });
    mocks.isRole.mockReturnValue(true);
    mocks.getAal.mockResolvedValue('aal1');
    mocks.postLoginRedirect.mockReturnValue('/dashboard');
    mocks.tissPasswordAge.mockResolvedValue(null);
    mocks.redirect.mockImplementation((d: string) => {
      throw new Error(`REDIRECT:${d}`);
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  async function activityCookie() {
    const { SESSION_ACTIVITY_COOKIE, decodeSessionActivity, sessionActivitySecret } =
      await import('@/lib/auth/session-activity');
    const call = mocks.cookieSet.mock.calls.find(([name]) => name === SESSION_ACTIVITY_COOKIE);
    return call ? decodeSessionActivity(call[1] as string, sessionActivitySecret()) : null;
  }

  it('no alcance: registro assinado, preso ao usuário e à sessão, com scope=true', async () => {
    vi.stubEnv('TISS_SECURITY_PROFILE_SCOPE', 'platform');
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/dashboard');
    const a = await activityCookie();
    expect(a).toMatchObject({ uid: 'u-1', sid: SESSION, scope: true });
    expect(Math.abs(a!.at - Date.now())).toBeLessThan(5_000);
  });

  it('clínica sem Convênios: registro com scope=false (a porta única nunca bloqueia essa sessão)', async () => {
    const { readTissFootprintLazy } = await import('@/app/(app)/_lib/tiss-footprint');
    vi.mocked(readTissFootprintLazy).mockResolvedValue({
      moduleEnabled: false,
      hasTissData: false,
    });
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/dashboard');
    expect(await activityCookie()).toMatchObject({ uid: 'u-1', sid: SESSION, scope: false });
  });

  it('perfil desligado: nenhum cookie novo', async () => {
    vi.stubEnv('TISS_SECURITY_PROFILE_ENFORCE', '');
    const { loginAction } = await import('./actions');
    await expect(loginAction({ error: null }, loginForm())).rejects.toThrow('REDIRECT:/dashboard');
    expect(mocks.cookieSet).not.toHaveBeenCalled();
  });
});
