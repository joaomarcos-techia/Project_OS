/**
 * Aceite do convite de contador ou agência (T-PAR-02).
 *
 * O token do link só diz QUAL convite é. Para aceitar, a pessoa precisa de uma sessão cujo e-mail
 * confirmado é o convidado, de senha própria e de segundo fator (DJ-13). O banco reconfere e-mail,
 * prazo, elegibilidade e "equipe OU parceiro" em `parceiro_convite_aceitar`.
 *
 * Conta nova é criada pelo servidor sem confirmação e sem senha; a posse do e-mail é provada por um
 * código de uso único. Este fluxo não apaga conta (a limpeza das órfãs é do `partner-reconcile`), e
 * o código nunca volta para o navegador.
 *
 * O passo é sempre recalculado no servidor: a tela não decide em que etapa está.
 */
import 'server-only';

import { createHash, randomUUID } from 'node:crypto';

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';

import { challengeAndVerify, enrollTotp, getAal, verifyTotpEnroll } from '@/lib/auth/mfa';
import {
  isPartnerInviteToken,
  PARTNER_METADATA_KEY,
  partnerGrantOf,
  partnerLoginOf,
} from '@/lib/auth/partner-account';
import type { PartnerKind } from '@/lib/auth/partner-capabilities';
import { createAdminClient, findAdminUserByEmail } from '@/lib/auth/supabase-admin';
import { clearSupabaseSessionSelector, createServerClient } from '@/lib/auth/supabase-server';
import { readAuthoritativeProfile } from '@/lib/auth/tenant-context';
import { normalizeEmail } from '@/lib/crypto/encryption';
import { allowDbPartner, dbAdmin } from '@/lib/db';
import { sendTransactionalEmail } from '@/lib/email/resend';
import { renderPartnerCodeEmail } from '@/lib/email/templates/partner-invite';
import { logger } from '@/lib/observability/logger';
import { getPlatformSetting, readPlatformSetting } from '@/lib/platform-settings';
import { trialAccessErrorFrom } from '@/lib/trial-access/policy';

import { provisionPartnerLogin } from './partner-login';
import { PARTNER_FLAG } from './partner-seats';

export type PartnerInviteStep =
  | 'closed'
  | 'invalid'
  | 'unavailable'
  | 'staff'
  | 'wrong_account'
  | 'error'
  | 'send_code'
  | 'login'
  | 'password'
  | 'mfa_enroll'
  | 'mfa_verify'
  | 'confirm'
  | 'accepted';

export interface PartnerInviteState {
  step: PartnerInviteStep;
  /** Presente só quando a ação recusou o pedido antes de consultar o convite. */
  ok?: false;
  invite?: { clinicName: string; kind: PartnerKind; emailMasked: string };
}

export type PartnerAcceptResult = { ok: true } | { ok: false; error: string };

const FAILED = 'Não foi possível concluir agora. Tente novamente em instantes.';
const CHANGED = 'Este convite mudou de situação. Confira a tela e tente de novo.';

export interface PartnerInviteRow {
  id: string;
  status: string;
  kind: PartnerKind;
  email: string;
  expired: boolean;
  userId: string | null;
  clinicName: string;
  eligible: boolean;
}

export function inviteTokenHashHex(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** dbAdmin: quem abre o link ainda não é ninguém na clínica; a chave é o hash do próprio token. */
export async function readInviteRow(tokenHashHex: string): Promise<PartnerInviteRow | null> {
  const rows = (await dbAdmin.execute(sql`
    SELECT l.id::text AS id, l.status, l.kind, l.convidado_email AS email, l.convite_expira_em <= now() AS expired,
           l.user_id::text AS "userId", c.nome AS "clinicName",
           partner_internal.vagas_elegivel(l.clinic_id) AS eligible
      FROM public.clinic_partner_links l
      JOIN public.clinics c ON c.id = l.clinic_id
     WHERE l.convite_token_sha256 = decode(${tokenHashHex}, 'hex')`)) as unknown as PartnerInviteRow[];
  return rows[0] ?? null;
}

type DbOutcome = 'accepted' | 'expired' | 'invalid' | 'unavailable' | 'staff';

const SQLSTATE_OUTCOME: Record<string, DbOutcome> = {
  QS002: 'unavailable',
  QS005: 'invalid',
  QS007: 'staff',
};

/** A única escrita que cria vínculo ativo. Repetir pela mesma pessoa não repete o efeito. */
export async function acceptInviteLink(tokenHashHex: string, userId: string): Promise<DbOutcome> {
  try {
    const rows = (await dbAdmin.execute(sql`
      SELECT public.parceiro_convite_aceitar(decode(${tokenHashHex}, 'hex'), ${userId}::uuid)::text
             AS link_id`)) as unknown as Array<{ link_id: string | null }>;
    return rows[0]?.link_id ? 'accepted' : 'expired';
  } catch (error) {
    if (trialAccessErrorFrom(error)) return 'unavailable';
    let current: unknown = error;
    for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
      const outcome =
        'code' in current && typeof current.code === 'string'
          ? SQLSTATE_OUTCOME[current.code]
          : undefined;
      if (outcome) return outcome;
      current = 'cause' in current ? current.cause : null;
    }
    throw error;
  }
}

function maskEmail(email: string): string {
  const at = email.indexOf('@');
  return at < 1 ? '***' : `${email[0]}***${email.slice(at)}`;
}

/**
 * Conta que o convite não criou, nunca confirmada, sem login, vínculo nem identidade além do e-mail (S2-06).
 * Só vale com dados positivos do Auth: id e e-mail iguais ao esperado e uma lista de identidades PRESENTE, não
 * vazia e só de e-mail. Dado ausente ou incompleto conserva a conta (nunca é tratado como "sem nada").
 */
async function isForeignUnusedAccount(
  user: User,
  inviteId: string,
  expected: { id: string; email: string },
): Promise<boolean> {
  if (user.id !== expected.id || user.email?.toLowerCase() !== expected.email.toLowerCase()) {
    return false;
  }
  if (user.email_confirmed_at || user.confirmed_at || user.last_sign_in_at) return false;
  const marker: unknown = user.app_metadata?.[PARTNER_METADATA_KEY];
  if (typeof marker === 'object' && marker !== null && Reflect.get(marker, 'invite') === inviteId) {
    return false;
  }
  const identities = user.identities;
  if (!Array.isArray(identities) || identities.length === 0) return false;
  if (identities.some((identity) => identity.provider !== 'email')) return false;
  if (Array.isArray(user.factors) && user.factors.length > 0) return false;
  const links = (await dbAdmin.execute(sql`
    SELECT 1 FROM public.clinic_partner_links WHERE user_id = ${user.id}::uuid LIMIT 1`)) as unknown as unknown[];
  return links.length === 0;
}

/**
 * Leitura atual do Auth imediatamente antes de apagar: a busca por e-mail pode trazer só um resumo antigo.
 * Se a leitura falhar ou o perfil/vínculo aparecer nesse intervalo, a conta fica como está.
 */
async function eligibleForRecreation(
  admin: SupabaseClient['auth']['admin'],
  listed: User,
  inviteId: string,
): Promise<'eligible' | 'keep' | 'unavailable' | 'staff'> {
  const current = await admin.getUserById(listed.id);
  if (current.error || !current.data.user) return 'unavailable';
  if (await readAuthoritativeProfile(listed.id)) return 'staff';
  const eligible = await isForeignUnusedAccount(current.data.user, inviteId, {
    id: listed.id,
    email: listed.email ?? '',
  });
  return eligible ? 'eligible' : 'keep';
}

function passwordPending(user: User): boolean {
  const marker: unknown = user.app_metadata?.[PARTNER_METADATA_KEY];
  return (
    typeof marker === 'object' && marker !== null && Reflect.get(marker, 'password') === 'pending'
  );
}

/** Quantos convites concluídos a marca guarda. Ela viaja no token de sessão, por isso é curta. */
const COMPLETED_LIMIT = 10;

const completedKey = (tokenHashHex: string): string => tokenHashHex.slice(0, 16);

/** Convites que chegaram ao fim: aceite no banco, login provisionado e marca gravada. */
function completedInvites(user: User): string[] {
  const marker: unknown = user.app_metadata?.[PARTNER_METADATA_KEY];
  const list: unknown =
    typeof marker === 'object' && marker !== null ? Reflect.get(marker, 'accepted') : undefined;
  return Array.isArray(list) ? list.filter((key): key is string => typeof key === 'string') : [];
}

/** Troca a situação da senha sem perder a marca de origem, que só o `createUser` grava (N-16). */
async function markPartner(
  user: User,
  password: 'pending' | 'set',
  provisioned?: { login: string; tokenHashHex: string },
): Promise<boolean> {
  const marker: unknown = user.app_metadata?.[PARTNER_METADATA_KEY];
  const invite: unknown =
    typeof marker === 'object' && marker !== null ? Reflect.get(marker, 'invite') : undefined;
  // O login de banco da conta (C9) e o convite concluído só entram depois do provisionamento; as demais
  // trocas os preservam. Com eles vem uma concessão nova: é ela que libera o portal que tinha recusado o
  // login em definitivo. Antes do aceite confirmado no banco nada disso é gravado.
  const login = provisioned?.login ?? partnerLoginOf(user);
  const grant = provisioned ? randomUUID() : partnerGrantOf(user);
  const accepted = provisioned
    ? [
        completedKey(provisioned.tokenHashHex),
        ...completedInvites(user).filter((key) => key !== completedKey(provisioned.tokenHashHex)),
      ].slice(0, COMPLETED_LIMIT)
    : completedInvites(user);
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, {
    app_metadata: {
      [PARTNER_METADATA_KEY]: {
        password,
        ...(typeof invite === 'string' ? { invite } : {}),
        ...(login ? { login } : {}),
        ...(grant ? { grant } : {}),
        ...(accepted.length ? { accepted } : {}),
      },
    },
  });
  return !error;
}

async function verifiedTotpFactor(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  return data.totp.find((factor) => factor.status === 'verified')?.id ?? null;
}

interface Resolved {
  state: PartnerInviteState;
  row?: PartnerInviteRow;
  tokenHashHex?: string;
  user?: User | undefined;
  supabase?: SupabaseClient;
}

async function sessionStep(
  supabase: SupabaseClient,
  user: User,
  row: PartnerInviteRow,
): Promise<PartnerInviteStep> {
  if (user.email?.toLowerCase() !== row.email) return 'wrong_account';
  if (await readAuthoritativeProfile(user.id)) return 'staff';
  if (!user.email_confirmed_at) return 'send_code';
  if (passwordPending(user)) return 'password';
  if ((await getAal(supabase)) === 'aal2') return 'confirm';
  return (await verifiedTotpFactor(supabase)) ? 'mfa_verify' : 'mfa_enroll';
}

async function anonymousStep(row: PartnerInviteRow): Promise<PartnerInviteStep> {
  const account = await findAdminUserByEmail(row.email);
  if (account.kind === 'unavailable') return 'error';
  if (account.kind === 'missing') return 'send_code';
  if (await readAuthoritativeProfile(account.user.id)) return 'staff';
  return !account.user.email_confirmed_at || passwordPending(account.user) ? 'send_code' : 'login';
}

async function resolve(
  token: unknown,
  cookieWrites: 'best-effort' | 'required',
): Promise<Resolved> {
  if (!isPartnerInviteToken(token)) return { state: { step: 'invalid' } };
  // Só `true` literal abre, como na gestão das vagas.
  if ((await getPlatformSetting<unknown>(PARTNER_FLAG, false)) !== true) {
    return { state: { step: 'closed' } };
  }
  const tokenHashHex = inviteTokenHashHex(token);
  const row = await readInviteRow(tokenHashHex);
  // Vencido responde igual a link inexistente: quem tem o link não aprende que o convite existiu.
  if (!row || row.status === 'expirado' || (row.status === 'convidado' && row.expired)) {
    return { state: { step: 'invalid' } };
  }

  const invite = { clinicName: row.clinicName, kind: row.kind, emailMasked: maskEmail(row.email) };
  const supabase = await createServerClient({ cookieWrites });
  const user = (await supabase.auth.getUser()).data.user ?? undefined;
  const base = { row, tokenHashHex, user, supabase };
  const at = (step: PartnerInviteStep): Resolved => ({ ...base, state: { step, invite } });

  if (row.status === 'ativo' && user && row.userId === user.id) {
    // A marca é gravada depois do aceite: se faltou, o último passo é repetido.
    // C9: aceito só se ESTE convite chegou ao fim. Login gravado por um aceite anterior não basta: sem a
    // marca deste, repete o último passo (aceitar, que é idempotente, provisionar e marcar).
    if (partnerLoginOf(user) && completedInvites(user).includes(completedKey(tokenHashHex))) {
      return at('accepted');
    }
    return at(await sessionStep(supabase, user, row));
  }
  if (row.status !== 'convidado') return { state: { step: 'invalid' } };
  if (!row.eligible) return at('unavailable');
  return at(user ? await sessionStep(supabase, user, row) : await anonymousStep(row));
}

export async function readPartnerInvite(token: unknown): Promise<PartnerInviteState> {
  return (await resolve(token, 'best-effort')).state;
}

const failure = (error: string): PartnerAcceptResult => ({ ok: false, error });

function logFailure(event: string, error: unknown): void {
  logger.error(`identity.partner_accept.${event}`, {
    errorName: error instanceof Error ? error.name : 'unknown',
  });
}

/** Cria a conta se faltar e manda o código para o e-mail convidado. */
export async function sendPartnerCode(token: unknown): Promise<PartnerAcceptResult> {
  const { state, row } = await resolve(token, 'best-effort');
  if (state.step !== 'send_code' || !row) return failure(CHANGED);

  try {
    const admin = createAdminClient();
    const account = await findAdminUserByEmail(row.email);
    if (account.kind === 'unavailable') return failure(FAILED);
    const createAccount = async (): Promise<string | null> => {
      const created = await admin.auth.admin.createUser({
        email: row.email,
        email_confirm: false,
        app_metadata: { [PARTNER_METADATA_KEY]: { password: 'pending', invite: row.id } },
      });
      return created.error || !created.data.user ? null : created.data.user.id;
    };
    let userId: string;
    if (account.kind === 'missing') {
      const createdId = await createAccount();
      if (!createdId) return failure(FAILED);
      userId = createdId;
    } else {
      userId = account.user.id;
      if (await readAuthoritativeProfile(userId)) return failure(CHANGED);
      const verdict = await eligibleForRecreation(admin.auth.admin, account.user, row.id);
      if (verdict === 'staff') return failure(CHANGED);
      if (verdict === 'unavailable') return failure(FAILED);
      if (verdict === 'eligible') {
        // S2-06 (N-15): conta não confirmada que este convite não criou, sem perfil, vínculo, login nem
        // outra identidade (dados positivos lidos agora): quem a criou pode ter definido a senha com o
        // e-mail alheio. Apaga e recria.
        const removed = await admin.auth.admin.deleteUser(userId);
        if (removed.error) return failure(FAILED);
        const createdId = await createAccount();
        if (!createdId) return failure(FAILED);
        userId = createdId;
      } else if (
        !account.user.email_confirmed_at &&
        !(await markPartner(account.user, 'pending'))
      ) {
        // P-28: a prova de recovery apaga a senha de conta não confirmada. Marcar antes obriga quem
        // provou o e-mail a escolher a própria (conta que o convite criou, ou que já tem uso).
        return failure(FAILED);
      }
    }
    const generated = await admin.auth.admin.generateLink({ type: 'recovery', email: row.email });
    const code = generated.data.properties?.email_otp;
    if (generated.error || generated.data.user?.id !== userId || !code) return failure(FAILED);
    const message = renderPartnerCodeEmail({ code, clinicName: row.clinicName });
    await sendTransactionalEmail({
      to: row.email,
      ...message,
      idempotencyKey: `partner-code/${createHash('sha256').update(`${userId}|${code}`).digest('hex')}`,
    });
    return { ok: true };
  } catch (error) {
    logFailure('send_code_failed', error);
    return failure(FAILED);
  }
}

const BAD_CODE = 'Código inválido ou vencido. Confira o e-mail ou peça um novo.';

export async function confirmPartnerCode(
  token: unknown,
  code: string,
): Promise<PartnerAcceptResult> {
  const { state, row } = await resolve(token, 'best-effort');
  if (state.step !== 'send_code' || !row) return failure(CHANGED);
  if (!/^\d{6,10}$/u.test(code)) return failure(BAD_CODE);

  const account = await findAdminUserByEmail(row.email);
  if (account.kind !== 'found' || (await readAuthoritativeProfile(account.user.id))) {
    return failure(BAD_CODE);
  }
  await clearSupabaseSessionSelector();
  const client = await createServerClient({ cookieWrites: 'required', newSession: true });
  const proof = await client.auth.verifyOtp({ email: row.email, token: code, type: 'recovery' });
  if (proof.error || proof.data.user?.id !== account.user.id) return failure(BAD_CODE);
  return { ok: true };
}

export async function setPartnerPassword(
  token: unknown,
  password: string,
): Promise<PartnerAcceptResult> {
  const { state, user, supabase } = await resolve(token, 'required');
  if (state.step !== 'password' || !user || !supabase) return failure(CHANGED);

  const { error } = await supabase.auth.updateUser({ password });
  // `same_password`: a senha já tinha sido gravada e só a marca falhou na tentativa anterior.
  if (error && error.code !== 'same_password') {
    logger.warn('identity.partner_accept.password_failed', { code: error.code ?? 'unknown' });
    return failure('Não foi possível definir a senha. Escolha outra e tente de novo.');
  }
  // S2-06: sessão aberta antes da senha nova (inclusive de terceiro) tem de cair antes de seguir. Sem
  // confirmação, a marca fica pendente e a nova tentativa repete (`same_password`).
  try {
    const others = await supabase.auth.signOut({ scope: 'others' });
    if (others.error) throw others.error;
  } catch (cause) {
    logFailure('other_sessions_failed', cause);
    return failure(FAILED);
  }
  return (await markPartner(user, 'set')) ? { ok: true } : failure(FAILED);
}

export type PartnerMfaEnrollment =
  | { ok: true; factorId: string; qrCodeSvg: string; secret: string }
  | { ok: false; error: string };

export async function enrollPartnerMfa(token: unknown): Promise<PartnerMfaEnrollment> {
  const { state, supabase } = await resolve(token, 'required');
  if (state.step !== 'mfa_enroll' || !supabase) return { ok: false, error: CHANGED };
  try {
    // Um cadastro abandonado deixa fator não verificado, que impede o próximo.
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    for (const factor of data.all) {
      if (factor.status === 'unverified') {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    return { ok: true, ...(await enrollTotp(supabase)) };
  } catch (error) {
    logFailure('mfa_enroll_failed', error);
    return { ok: false, error: FAILED };
  }
}

/** Usuário da sessão, só nos passos de segundo fator: é a chave do limite de tentativas. */
export async function partnerMfaUserId(token: unknown): Promise<string | null> {
  const { state, user } = await resolve(token, 'best-effort');
  return state.step === 'mfa_enroll' || state.step === 'mfa_verify' ? (user?.id ?? null) : null;
}

export async function verifyPartnerMfa(
  token: unknown,
  code: string,
  enrollingFactorId: string | undefined,
): Promise<PartnerAcceptResult> {
  const { state, supabase } = await resolve(token, 'required');
  if (!supabase) return failure(CHANGED);
  const wrong = 'Código incorreto. Use o código atual do aplicativo autenticador.';
  if (!/^\d{6}$/u.test(code)) return failure(wrong);
  try {
    if (state.step === 'mfa_enroll' && enrollingFactorId) {
      await verifyTotpEnroll(supabase, enrollingFactorId, code);
    } else if (state.step === 'mfa_verify') {
      const factorId = await verifiedTotpFactor(supabase);
      if (!factorId) return failure(CHANGED);
      await challengeAndVerify(supabase, factorId, code);
    } else {
      return failure(CHANGED);
    }
    return { ok: true };
  } catch {
    return failure(wrong);
  }
}

export async function confirmPartnerInvite(token: unknown): Promise<PartnerAcceptResult> {
  const { state, user, tokenHashHex } = await resolve(token, 'best-effort');
  if (state.step === 'accepted') return { ok: true };
  if (state.step !== 'confirm' || !user || !tokenHashHex) return failure(CHANGED);

  const outcome = await acceptInviteLink(tokenHashHex, user.id);
  if (outcome !== 'accepted') return failure(CHANGED);
  // C9: cada conta de parceiro ganha o PRÓPRIO login de banco (0178). Sem ele o portal não lê nada, então
  // o aceite só termina com o login provisionado e o nome gravado na conta. Repetir é seguro (idempotente).
  let login: string;
  try {
    login = await provisionPartnerLogin((query) => dbAdmin.execute(query), user.id);
    allowDbPartner(login);
  } catch (error) {
    logFailure('login_provision_failed', error);
    return failure(FAILED);
  }
  return (await markPartner(user, 'set', { login, tokenHashHex })) ? { ok: true } : failure(FAILED);
}

export type PartnerResume = 'pending' | 'none' | 'unavailable';

/**
 * Usado pelo login de conta sem profile e sem marca de parceiro, para não mandar quem tem convite a
 * "criar clínica" (DT-24). `pending`: há convite aberto para o e-mail, ou um vínculo já ativo desta conta
 * (aceite confirmado no banco que parou antes do fim). `none`: flag desligada ou ausência confirmada.
 * `unavailable`: a flag ou a consulta não puderam ser lidas, e o login não pode escolher o destino.
 * `userId` e `email` são os do login recém-provado no servidor. Quem ainda não tem login de banco segue
 * pelo `dbAdmin`, fora da rota do portal.
 */
export async function lookupPartnerResume(userId: string, email: string): Promise<PartnerResume> {
  try {
    // Só `true` literal abre. Sem valor padrão: erro ao ler a flag não é flag desligada.
    if ((await readPlatformSetting(PARTNER_FLAG)) !== true) return 'none';
    const open = (await dbAdmin.execute(sql`
      SELECT 1 FROM public.clinic_partner_links
       WHERE convidado_email = ${normalizeEmail(email)} AND status = 'convidado'
         AND convite_expira_em > now()
       LIMIT 1`)) as unknown as unknown[];
    if (open.length > 0) return 'pending';
    const active = (await dbAdmin.execute(sql`
      SELECT 1 FROM public.clinic_partner_links
       WHERE user_id = ${userId}::uuid AND status = 'ativo'
       LIMIT 1`)) as unknown as unknown[];
    return active.length > 0 ? 'pending' : 'none';
  } catch (error) {
    logFailure('resume_lookup_failed', error);
    return 'unavailable';
  }
}
