'use server';

import { headers } from 'next/headers';
import { z } from 'zod';

import { buildRequestContext } from '@/lib/audit/request-context';
import { AuthError, requireSuperAdmin, requireUser } from '@/lib/auth/tenant-context';
import { logger } from '@/lib/observability/logger';

import { blockPartner, BlockDenied } from '../_lib/partner-block';

export type BlockState = 'initial' | 'invalid' | 'denied' | 'unavailable' | 'blocked' | 'pending';

export async function partnerBlockAction(
  _previous: BlockState,
  form: FormData,
): Promise<BlockState> {
  try {
    await requireSuperAdmin();
    const actor = await requireUser();
    const partner = z.string().uuid().safeParse(form.get('partnerId'));
    const reason = z.string().trim().min(1).max(200).safeParse(form.get('reason'));
    if (
      !partner.success ||
      !reason.success ||
      form.getAll('partnerId').length !== 1 ||
      form.getAll('reason').length !== 1
    )
      return 'invalid';
    if (partner.data === actor.userId) return 'denied';
    return await blockPartner(
      partner.data,
      actor.userId,
      reason.data,
      buildRequestContext(await headers()),
    );
  } catch (error) {
    if (error instanceof AuthError || error instanceof BlockDenied) return 'denied';
    logger.error('identity.partner_block.unavailable', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return 'unavailable';
  }
}
