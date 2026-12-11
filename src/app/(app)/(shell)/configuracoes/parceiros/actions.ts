'use server';

/**
 * Server Actions das vagas de parceiro (T-ORI-03). Só `manage:partners`; a regra e a trilha moram no
 * banco (migration 0177) e a orquestração em Identity (`partner-seats`).
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import {
  changePartnerSeat,
  invitePartner,
  PartnerSeatError,
  replacePartner,
} from '@/contexts/identity/internal/partner-seats';
import { authorizeAction } from '@/lib/auth/action-guard';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { assertInviteAllowed } from '@/lib/auth/rate-limit';
import { trialAccessErrorFrom } from '@/lib/trial-access/policy';

const PATH = '/configuracoes/parceiros';
const RATE_LIMITED = 'Muitos convites em pouco tempo. Aguarde até uma hora antes de convidar mais.';
const INVALID = 'Dados inválidos. Atualize a página e tente de novo.';

const email = z.string().trim().toLowerCase().email('E-mail inválido.').max(254);
const InviteSchema = z.object({
  kind: z.enum(['contabil', 'marketing']),
  email,
  idempotencyKey: z.string().uuid(),
});
const ReplaceSchema = z.object({
  linkId: z.string().uuid(),
  email,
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
  if (error instanceof PartnerSeatError) {
    // A vaga já mudou no banco mesmo sem o e-mail: a tela precisa mostrar o convite.
    if (error.code === 'delivery') revalidatePath(PATH);
    return { error: error.message };
  }
  const trial = trialAccessErrorFrom(error);
  if (trial) return { error: trial.message };
  throw error;
}

function done(): PartnerActionResult {
  revalidatePath(PATH);
  return { ok: true };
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
  return done();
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
  return done();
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
