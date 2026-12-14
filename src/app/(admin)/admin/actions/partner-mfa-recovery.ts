'use server';

import { headers } from 'next/headers';
import { z } from 'zod';

import { buildRequestContext } from '@/lib/audit/request-context';
import { challengeAndVerify, listFactors } from '@/lib/auth/mfa';
import { stepUpReference, StepUpReplayError } from '@/lib/auth/step-up-replay';
import { createServerClient } from '@/lib/auth/supabase-server';
import { AuthError, requireSuperAdmin, requireUser } from '@/lib/auth/tenant-context';
import { logger } from '@/lib/observability/logger';

import {
  parseRecovery,
  RecoveryDenied,
  RecoveryExpired,
  type PartnerMfaRecoveryState,
} from '../_lib/partner-mfa-recovery';
import { changeRecovery, readRecovery } from '../_lib/partner-mfa-store';

export type {
  RecoveryCommand,
  RecoveryView,
  RecoveryStatus,
  PartnerMfaRecoveryState,
} from '../_lib/partner-mfa-recovery';

function failure(error: unknown): PartnerMfaRecoveryState {
  if (error instanceof RecoveryExpired) return { outcome: 'erro', code: 'EXPIRADO' };
  if (
    error instanceof AuthError ||
    error instanceof StepUpReplayError ||
    error instanceof RecoveryDenied
  )
    return { outcome: 'erro', code: 'NEGADO' };
  logger.error('identity.partner_mfa.unavailable', {
    errorName: error instanceof Error ? error.name : 'unknown',
  });
  return { outcome: 'erro', code: 'INDISPONIVEL' };
}

export async function getPartnerMfaRecovery(requestId: string): Promise<PartnerMfaRecoveryState> {
  try {
    await requireSuperAdmin();
    if (!z.string().uuid().safeParse(requestId).success)
      return { outcome: 'erro', code: 'INVALIDO' };
    return await readRecovery(requestId, (await requireUser()).userId);
  } catch (error) {
    return failure(error);
  }
}

export async function partnerMfaRecoveryAction(
  _previous: PartnerMfaRecoveryState,
  formData: FormData,
): Promise<PartnerMfaRecoveryState> {
  try {
    await requireSuperAdmin();
    const actor = await requireUser();
    const parsed = parseRecovery(formData);
    if (!parsed) return { outcome: 'erro', code: 'INVALIDO' };
    const { command, code } = parsed;
    const supabase = await createServerClient({ cookieWrites: 'required' });
    const factor = (await listFactors(supabase)).find((f) => f.status === 'verified');
    if (!factor) throw new RecoveryDenied();
    try {
      await challengeAndVerify(supabase, factor.id, code);
    } catch {
      return { outcome: 'erro', code: 'NEGADO' };
    }
    const ref = stepUpReference({ userId: actor.userId, factorId: factor.id, code });
    return await changeRecovery(command, actor.userId, ref, buildRequestContext(await headers()));
  } catch (error) {
    return failure(error);
  }
}
