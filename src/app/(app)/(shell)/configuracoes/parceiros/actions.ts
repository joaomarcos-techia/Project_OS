'use server';

/**
 * Server Actions das vagas de parceiro (T-ORI-03). Só `manage:partners`; a regra e a trilha moram no
 * banco (migration 0177) e a orquestração em Identity (`partner-seats`). O e-mail sai pelo outbox.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { runOutboxSelectionsNow } from '@/app/api/cron/outbox/process-soon';
import { IDENTITY_EVENTS } from '@/contexts/identity/events';
import {
  changePartnerSeat,
  invitePartner,
  isPartnerInviteSent,
  PartnerSeatError,
  replacePartner,
  resendPartnerInvite,
} from '@/contexts/identity/internal/partner-seats';
import { authorizeAction } from '@/lib/auth/action-guard';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { assertInviteAllowed, assertResendInviteAllowed } from '@/lib/auth/rate-limit';
import { captureBackgroundError } from '@/lib/observability/capture';
import { trialAccessErrorFrom } from '@/lib/trial-access/policy';

const PATH = '/configuracoes/parceiros';
const RATE_LIMITED = 'Muitos convites em pouco tempo. Aguarde até uma hora antes de convidar mais.';
const INVALID = 'Dados inválidos. Atualize a página e tente de novo.';
const NOT_SENT =
  'A vaga foi reservada, mas o e-mail ainda não saiu. Vamos tentar de novo; você também pode reenviar o convite.';

const email = z.string().trim().toLowerCase().email('E-mail inválido.').max(254);
const history = z.enum(['mes_atual', 'doze_meses', 'tudo']);
const InviteSchema = z.object({
  kind: z.enum(['contabil', 'marketing']),
  email,
  history,
  idempotencyKey: z.string().uuid(),
});
const ReplaceSchema = z.object({
  linkId: z.string().uuid(),
  email,
  history,
  version: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
});
const ResendSchema = z.object({
  linkId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});
const ChangeSchema = z.object({
  linkId: z.string().uuid(),
  change: z.enum(['cancelar', 'suspender', 'reativar', 'revogar']),
  idempotencyKey: z.string().uuid(),
});

export type PartnerActionResult = { ok: true } | { error: string };

/** Só as recusas conhecidas viram texto; falha inesperada sobe e chega ao monitoramento. */
function refusal(error: unknown): PartnerActionResult {
  if (error instanceof PartnerSeatError) return { error: error.message };
  const trial = trialAccessErrorFrom(error);
  if (trial) return { error: trial.message };
  throw error;
}

function done(): PartnerActionResult {
  revalidatePath(PATH);
  return { ok: true };
}

/**
 * A vaga e o pedido de e-mail já estão gravados. Tenta o envio agora para avisar na própria tela;
 * se não sair, a fila (cron do outbox) tenta de novo e o convite continua válido.
 */
async function sendQueuedInvite(
  clinicId: string,
  requestKey: string,
): Promise<PartnerActionResult> {
  try {
    await runOutboxSelectionsNow([
      { eventType: IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED, idempotencyKeys: [requestKey] },
    ]);
    if (await isPartnerInviteSent({ clinicId, requestKey })) return done();
  } catch (error) {
    captureBackgroundError(error, { flow: 'partner_invite.send_now' });
  }
  revalidatePath(PATH);
  return { error: NOT_SENT };
}

export async function invitePartnerAction(
  input: z.input<typeof InviteSchema>,
): Promise<PartnerActionResult> {
  const auth = await authorizeAction(PERMISSIONS.MANAGE_PARTNERS);
  if (!auth.ok) return { error: auth.message };
  const parsed = InviteSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? INVALID };
  const limit = await assertInviteAllowed(auth.clinicId, auth.user.userId);
  if (!limit.ok) return { error: RATE_LIMITED };
  try {
    await invitePartner({
      ...parsed.data,
      clinicId: auth.clinicId,
      actorUserId: auth.user.userId,
    });
  } catch (error) {
    return refusal(error);
  }
  return sendQueuedInvite(auth.clinicId, parsed.data.idempotencyKey);
}

export async function replacePartnerAction(
  input: z.input<typeof ReplaceSchema>,
): Promise<PartnerActionResult> {
  const auth = await authorizeAction(PERMISSIONS.MANAGE_PARTNERS);
  if (!auth.ok) return { error: auth.message };
  const parsed = ReplaceSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? INVALID };
  const limit = await assertInviteAllowed(auth.clinicId, auth.user.userId);
  if (!limit.ok) return { error: RATE_LIMITED };
  try {
    await replacePartner({
      ...parsed.data,
      clinicId: auth.clinicId,
      actorUserId: auth.user.userId,
    });
  } catch (error) {
    return refusal(error);
  }
  return sendQueuedInvite(auth.clinicId, parsed.data.idempotencyKey);
}

export async function resendPartnerInviteAction(
  input: z.input<typeof ResendSchema>,
): Promise<PartnerActionResult> {
  const auth = await authorizeAction(PERMISSIONS.MANAGE_PARTNERS);
  if (!auth.ok) return { error: auth.message };
  const parsed = ResendSchema.safeParse(input);
  if (!parsed.success) return { error: INVALID };
  const limit = await assertResendInviteAllowed(auth.clinicId, auth.user.userId);
  if (!limit.ok)
    return { error: 'Muitos reenvios em pouco tempo. Aguarde um pouco e tente de novo.' };
  try {
    await resendPartnerInvite({
      ...parsed.data,
      clinicId: auth.clinicId,
      actorUserId: auth.user.userId,
    });
  } catch (error) {
    return refusal(error);
  }
  return sendQueuedInvite(auth.clinicId, parsed.data.idempotencyKey);
}

/** Cancelar, suspender e revogar não passam por flag, assinatura nem limite de convites. */
export async function changePartnerSeatAction(
  input: z.input<typeof ChangeSchema>,
): Promise<PartnerActionResult> {
  const auth = await authorizeAction(PERMISSIONS.MANAGE_PARTNERS);
  if (!auth.ok) return { error: auth.message };
  const parsed = ChangeSchema.safeParse(input);
  if (!parsed.success) return { error: INVALID };
  try {
    await changePartnerSeat({
      ...parsed.data,
      clinicId: auth.clinicId,
      actorUserId: auth.user.userId,
    });
  } catch (error) {
    return refusal(error);
  }
  return done();
}
