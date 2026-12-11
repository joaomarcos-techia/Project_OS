'use server';

/**
 * Server Actions do aceite do convite de parceiro (T-PAR-02). Públicas: quem chega ainda não é
 * ninguém na clínica. A autorização é o token do convite mais a sessão do e-mail convidado, e cada
 * passo é reconferido em `partner-accept`.
 */
import { headers } from 'next/headers';
import { z } from 'zod';

import {
  confirmPartnerCode,
  confirmPartnerInvite,
  enrollPartnerMfa,
  inviteTokenHashHex,
  partnerMfaUserId,
  readPartnerInvite,
  sendPartnerCode,
  setPartnerPassword,
  verifyPartnerMfa,
  type PartnerAcceptResult,
  type PartnerInviteState,
  type PartnerMfaEnrollment,
} from '@/contexts/identity/internal/partner-accept';
import { isPartnerInviteToken } from '@/lib/auth/partner-account';
import { assertInviteAcceptAllowed, assertMfaAllowed, getClientIp } from '@/lib/auth/rate-limit';
import { clearSupabaseSessionSelector, createServerClient } from '@/lib/auth/supabase-server';

const RATE_LIMITED = 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';

const PasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'A senha deve ter ao menos 8 caracteres.')
      .max(256)
      .regex(/[a-zA-Z]/, 'A senha deve conter ao menos uma letra.')
      .regex(/\d/, 'A senha deve conter ao menos um número.')
      .regex(/[^a-zA-Z0-9]/, 'A senha deve conter ao menos um símbolo.'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: 'As senhas não conferem.' });

async function allowedByIp(): Promise<boolean> {
  return (await assertInviteAcceptAllowed(getClientIp(await headers()))).ok;
}

/** Código por e-mail também é contado por convite: trocar de IP não multiplica tentativas. */
async function allowedForCode(token: unknown): Promise<boolean> {
  if (!(await allowedByIp())) return false;
  if (!isPartnerInviteToken(token)) return true;
  const key = `parceiro-${inviteTokenHashHex(token).slice(0, 32)}`;
  return (await assertInviteAcceptAllowed(key)).ok;
}

const limited = { ok: false as const, error: RATE_LIMITED };

export async function readPartnerInviteAction(token: string): Promise<PartnerInviteState> {
  return readPartnerInvite(token);
}

export async function sendPartnerCodeAction(token: string): Promise<PartnerAcceptResult> {
  return (await allowedForCode(token)) ? sendPartnerCode(token) : limited;
}

export async function confirmPartnerCodeAction(
  token: string,
  code: string,
): Promise<PartnerAcceptResult> {
  return (await allowedForCode(token)) ? confirmPartnerCode(token, String(code).trim()) : limited;
}

export async function setPartnerPasswordAction(
  token: string,
  password: string,
  confirm: string,
): Promise<PartnerAcceptResult> {
  const parsed = PasswordSchema.safeParse({ password, confirm });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }
  return (await allowedByIp()) ? setPartnerPassword(token, parsed.data.password) : limited;
}

export async function enrollPartnerMfaAction(token: string): Promise<PartnerMfaEnrollment> {
  return (await allowedByIp()) ? enrollPartnerMfa(token) : limited;
}

export async function verifyPartnerMfaAction(
  token: string,
  code: string,
  factorId?: string,
): Promise<PartnerAcceptResult> {
  const userId = await partnerMfaUserId(token);
  if (userId && !(await assertMfaAllowed(userId, getClientIp(await headers()))).ok) {
    return limited;
  }
  return verifyPartnerMfa(token, String(code).trim(), factorId);
}

export async function acceptPartnerInviteAction(token: string): Promise<PartnerAcceptResult> {
  return (await allowedByIp()) ? confirmPartnerInvite(token) : limited;
}

/** Sai só da sessão deste navegador, para entrar como o e-mail convidado. */
export async function leavePartnerSessionAction(): Promise<PartnerAcceptResult> {
  const supabase = await createServerClient({ cookieWrites: 'required' });
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) return { ok: false, error: 'Não foi possível sair desta conta. Tente de novo.' };
  await clearSupabaseSessionSelector();
  return { ok: true };
}
