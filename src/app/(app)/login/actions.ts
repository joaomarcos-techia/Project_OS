'use server';

import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';

import { sendPasswordResetEmail } from '@/contexts/identity/internal/password-reset-email';
import {
  ensurePasswordAuthenticatedSignupAuthBinding,
  readSignupAuthBinding,
  readOwnedSignupReference,
} from '@/contexts/onboarding';
import {
  CAPTCHA_ERROR_MESSAGE,
  captchaOptions,
  isCaptchaError,
  readCaptchaToken,
} from '@/lib/auth/captcha';
import { AUTH_UNAVAILABLE_MESSAGE, isAuthServiceUnavailable } from '@/lib/auth/auth-availability';
import { createServerClient } from '@/lib/auth/supabase-server';
import { readAuthoritativeProfile } from '@/lib/auth/tenant-context';
import { hashEmail } from '@/lib/auth/email-hash';
import { isPartnerAccount } from '@/lib/auth/partner-account';
import { lookupPartnerResume } from '@/lib/auth/partner-resume';
import { readTissFootprintLazy } from '@/app/(app)/_lib/tiss-footprint';
import { checkLoginByAuditTrail } from '@/lib/auth/login-attempts-fallback';
import { tissPasswordAge } from '@/lib/auth/security-profile/password-lifecycle';
import { isInTissPasswordScope } from '@/lib/auth/security-profile/password-policy';
import {
  LAST_ACCESS_COOKIE,
  LAST_ACCESS_MAX_AGE_SECONDS,
  encodeLastAccess,
  lastAccessSecret,
} from '@/lib/auth/last-access';
import { readLastAccessSummary, recordLoginAttempt } from '@/lib/auth/login-audit';
import { isTissProfileEnforced } from '@/lib/auth/security-profile/tiss-scope';
import {
  SESSION_ACTIVITY_COOKIE,
  SESSION_ACTIVITY_COOKIE_OPTIONS,
  encodeSessionActivity,
  sessionActivitySecret,
  sessionIdFromAccessToken,
} from '@/lib/auth/session-activity';
import { assertLoginAllowed, assertPasswordResetAllowed, getClientIp } from '@/lib/auth/rate-limit';
import { postLoginRedirect } from '@/lib/auth/policies';
import { resolvePreTenantOnboarding } from '@/lib/auth/pretenant-onboarding';
import { getAal } from '@/lib/auth/mfa';
import { isRole } from '@/lib/auth/roles';
import { env } from '@/lib/env';
import { logger } from '@/lib/observability/logger';
import { metrics } from '@/lib/observability/metrics';

const LoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256),
});

export type LoginActionState = {
  error: string | null;
};

const ForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export type ForgotPasswordActionState = {
  error: string | null;
  sent: boolean;
};

/**
 * Inicia recovery sem revelar se o endereço pertence a uma conta. A mensagem de
 * sucesso é idêntica para usuário ausente, rate-limit e falha do provedor; o
 * detalhe operacional fica somente nos logs sanitizados.
 */
export async function forgotPasswordAction(
  _prev: ForgotPasswordActionState,
  formData: FormData,
): Promise<ForgotPasswordActionState> {
  const parsed = ForgotPasswordSchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) {
    return { error: 'Informe um e-mail válido.', sent: false };
  }

  const email = parsed.data.email;
  const limit = await assertPasswordResetAllowed(getClientIp(await headers()), hashEmail(email));
  if (!limit.ok) {
    metrics.emit('auth.ratelimit.tripped', { route: 'forgot-password' });
    return { error: null, sent: true };
  }

  // O e-mail sai pelo Resend com link no formato que `/auth/confirm` verifica.
  // Antes, `resetPasswordForEmail` mandava o template do painel, cujo
  // `{{ .ConfirmationURL }}` terminava SEMPRE em "Link inválido ou expirado"
  // (ver `password-reset-email.ts`). O desfecho só vira métrica: a resposta
  // continua a mesma para conta inexistente, limite e falha do provedor.
  //
  // O `captchaToken` do formulário deixou de ser repassado: ele ia para o
  // GoTrue, cujo captcha está desligado em todos os projetos — ninguém o
  // verificava. O teto que protege esta rota é o rate limit acima.
  try {
    const outcome = await sendPasswordResetEmail(email);
    if (outcome === 'failed') logger.warn('forgot_password.request_failed', { reason: 'delivery' });
  } catch (error) {
    logger.error('forgot_password.request_failed', {
      reason: error instanceof Error ? error.name : 'unknown',
    });
  }

  return { error: null, sent: true };
}

export async function loginAction(
  _prev: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) {
    return { error: 'Email ou senha inválidos.' };
  }
  const { email, password } = parsed.data;
  const ip = getClientIp(await headers());

  // Rate limit DUAL (D15) — checa antes de tentar signInWithPassword.
  const emailHash = hashEmail(email);
  const limit = await assertLoginAllowed(ip, emailHash);
  if (!limit.ok) {
    await recordLoginAttempt(emailHash, ip, false);
    // A1/M3: até aqui um bloqueio de rate-limit era INVISÍVEL fora da tabela
    // login_attempts — não dava para alertar sobre brute-force nem medir. Sem
    // PII: nem e-mail, nem hash, nem IP (o hash ainda é pseudônimo de pessoa; a
    // contagem é o que importa para o alerta).
    metrics.emit('auth.ratelimit.tripped', { route: 'login' });
    return { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
  }
  // S8 / requisito 69 da ANS: com o Upstash fora, a memória da instância não limita nada no serverless. A
  // trilha login_attempts dá a mesma contagem a todas as instâncias; se o banco também falhar, o login FECHA.
  if (limit.degraded) {
    const audit = await checkLoginByAuditTrail(emailHash, ip);
    if (audit !== 'allowed') {
      if (audit === 'blocked') await recordLoginAttempt(emailHash, ip, false);
      metrics.emit('auth.ratelimit.tripped', { route: 'login', source: `audit_${audit}` });
      return { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };
    }
  }

  const supabase = await createServerClient({ cookieWrites: 'required', newSession: true });
  // `options` é omitido quando não há token: mandar `{ captchaToken: '' }` faz o
  // GoTrue tratar como token INVÁLIDO, não como ausente.
  const options = captchaOptions(readCaptchaToken(formData));
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
    ...(options ? { options } : {}),
  });
  if (error || !data.user) {
    // Captcha reprovado NÃO é tentativa de credencial: contá-lo como falha de
    // login envenenaria o rate limit por e-mail (um widget expirado bloquearia
    // a conta de quem digitou a senha certa) e o sinal de brute-force.
    if (isCaptchaError(error)) {
      metrics.emit('auth.login.failed', { reason: 'captcha_failed' });
      return { error: CAPTCHA_ERROR_MESSAGE };
    }
    // UX-002: serviço de autenticação fora do ar também NÃO é tentativa de
    // credencial. Dizer "senha inválida" aqui levava a pessoa a trocar a senha
    // e a cair no limite de tentativas por uma queda que não era dela.
    if (isAuthServiceUnavailable(error)) {
      metrics.emit('auth.login.failed', { reason: 'auth_unavailable' });
      logger.warn('auth.login.service_unavailable', {
        status: typeof error?.status === 'number' ? error.status : 0,
        name: error?.name ?? 'unknown',
      });
      return { error: AUTH_UNAVAILABLE_MESSAGE };
    }
    await recordLoginAttempt(emailHash, ip, false);
    // A1: alimenta a saved-search de brute-force (> N/5min). `reason` distingue
    // credencial inválida de bloqueio — são incidentes diferentes.
    metrics.emit('auth.login.failed', { reason: 'invalid_credentials' });
    return { error: 'Email ou senha inválidos.' };
  }
  // R42: o último acesso ANTERIOR é lido antes de registrar este (best-effort; nunca bloqueia o login).
  const lastAccess = await readLastAccessSummary(emailHash).catch(() => null);
  await recordLoginAttempt(emailHash, ip, true);

  // Leitura server-side autoritativa. Não usa PostgREST/Data API: o navegador
  // fica restrito ao Auth/Realtime/Storage e não ganha uma superfície SQL CRUD.
  const profile = await readAuthoritativeProfile(data.user.id);
  if (!profile) {
    // DT-24: parceiro não tem profile e nunca vai para "crie sua clínica".
    if (isPartnerAccount(data.user)) redirect('/parceiro');
    const resume = await lookupPartnerResume(data.user.id, email);
    if (resume === 'pending') redirect('/parceiro/convite');
    if (resume === 'blocked') redirect('/sem-acesso');
    // Sem leitura não há destino seguro: a sessão fica, nada de cadastro, e a pessoa tenta de novo.
    if (resume === 'unavailable') {
      return { error: 'Não foi possível verificar seu acesso agora. Tente entrar novamente.' };
    }
    // S2-20: a ausência de vínculo não autoriza inventar um cadastro de clínica.
    if (!env.SIGNUP_AUTH_ENABLED || !env.SIGNUP_IDENTITY_ENABLED) redirect('/sem-acesso');
    const retry = { error: 'Não foi possível consultar seu cadastro agora. Tente novamente.' };
    const onboarding = await resolvePreTenantOnboarding(supabase);
    if (!onboarding.ok && onboarding.reason === 'unavailable') return retry;
    if (onboarding.ok) {
      if (onboarding.kind === 'redirect') redirect(onboarding.route);
      const currentBinding = readSignupAuthBinding(data.user);
      if (!currentBinding) {
        const owned = await readOwnedSignupReference(onboarding.userId, onboarding.email);
        if (!owned.ok) {
          if (owned.reason === 'gone') redirect('/sem-acesso');
          return retry;
        }
      }
      const binding = await ensurePasswordAuthenticatedSignupAuthBinding({
        userId: onboarding.userId,
        email: onboarding.email,
      });
      if (binding.ok) redirect('/cadastro/continuar');
      if (binding.reason === 'unavailable') return retry;
      if (currentBinding?.passwordState === 'set') {
        await supabase.auth.signOut({ scope: 'local' });
        return { error: 'Não foi possível vincular seu cadastro. Contate o suporte.' };
      }
    }
    await supabase.auth.signOut({ scope: 'local' });
    return { error: 'Profile inválido. Contate o administrador.' };
  }
  if (!profile.role || !isRole(profile.role)) {
    await supabase.auth.signOut({ scope: 'local' });
    return { error: 'Profile inválido. Contate o administrador.' };
  }

  // I-10: profile desativado/deletado NÃO deve "logar e cair num estado inerte".
  // O deny real vem do hook (token sem claims), mas signInWithPassword sucede e a
  // action redirecionaria — criando "logado mas nada funciona" + um
  // record_login_attempt success=true para um desativado. Fecha aqui com mensagem
  // clara. Não fere anti-enumeração: a senha JÁ foi provada correta.
  if (profile.ativo === false || profile.deletedAt != null) {
    await supabase.auth.signOut({ scope: 'local' });
    return { error: 'Acesso desativado. Contate o administrador da clínica.' };
  }

  // S4 (requisito 81 da ANS): no perfil TISS, a senha vence em 90 dias (carência de 90 contada da ativação).
  // Vencida: encerra a sessão recém-aberta e manda o link de troca pelo caminho de recuperação de sempre.
  const age = await tissPasswordAge(data.user.id, profile.clinicId ?? null, {
    readFootprint: readTissFootprintLazy,
  });
  if (age?.kind === 'must_change') {
    await supabase.auth.signOut({ scope: 'local' });
    try {
      await sendPasswordResetEmail(email);
    } catch (error) {
      logger.error('login.password_expired_email_failed', {
        reason: error instanceof Error ? error.name : 'unknown',
      });
    }
    metrics.emit('auth.login.password_expired', {});
    return {
      error:
        'Sua senha venceu (troca a cada 90 dias no perfil de segurança de Convênios). Enviamos um link para o seu e-mail para criar uma nova.',
    };
  }

  const inTissScope = await isInTissPasswordScope(profile.clinicId ?? null, readTissFootprintLazy);

  // S2 (requisito 83 da ANS): com o perfil ligado, todo login grava o registro de atividade desta sessão (assinado,
  // preso ao usuário e à sessão, com o alcance). A porta única bloqueia a sessão do alcance após 10 min sem atividade.
  if (isTissProfileEnforced(process.env)) {
    const sessionId = sessionIdFromAccessToken(data.session?.access_token);
    if (sessionId) {
      try {
        (await cookies()).set(
          SESSION_ACTIVITY_COOKIE,
          encodeSessionActivity(
            { uid: data.user.id, sid: sessionId, at: Date.now(), scope: inTissScope },
            sessionActivitySecret(),
          ),
          SESSION_ACTIVITY_COOKIE_OPTIONS,
        );
      } catch {
        /* sem o registro, vale o login recente; o guarda do shell grava em seguida */
      }
    }
  }

  // R42 (requisito 42 da ANS): aviso de último acesso no perfil TISS. Cookie curto, HttpOnly e assinado (só data e
  // contagem); o layout lê uma vez e apaga. Fora do alcance, nada muda.
  if (lastAccess && inTissScope) {
    try {
      (await cookies()).set(
        LAST_ACCESS_COOKIE,
        encodeLastAccess(
          {
            previousSuccessAt: lastAccess.previousSuccessAt?.toISOString() ?? null,
            failuresSince: lastAccess.failuresSince,
          },
          lastAccessSecret(),
        ),
        {
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/',
          maxAge: LAST_ACCESS_MAX_AGE_SECONDS,
        },
      );
    } catch {
      /* o aviso é informativo: falhar aqui não bloqueia o login */
    }
  }

  const aal = await getAal(supabase);
  const route = postLoginRedirect({
    role: profile.role,
    mfaEnrolledAt: profile.mfaEnrolledAt,
    aal,
  });
  redirect(route);
}
