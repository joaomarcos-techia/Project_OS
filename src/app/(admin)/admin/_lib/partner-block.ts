import 'server-only';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { superAdminAction } from '@/lib/audit/super-admin';
import type { RequestContext } from '@/lib/audit/types';
import { PARTNER_METADATA_KEY } from '@/lib/auth/partner-account';
import { createAdminClient } from '@/lib/auth/supabase-admin';
import type { Tx } from '@/lib/db';
import { logger } from '@/lib/observability/logger';

export class BlockDenied extends Error {}

const uuid = z.string().uuid();
const BAN_DURATION = '876000h';

async function lockPartner(tx: Tx, target: string) {
  // Mesmo cadeado da criação de perfil e do aceite. Nunca bloquear uma conta de equipe.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('qoro.identidade:' || ${target}::uuid::text, 0))`,
  );
  const [account] =
    await tx.execute(sql`select coalesce(u.banned_until > clock_timestamp(), false) as banned
    from auth.users u where u.id=${target}::uuid and u.deleted_at is null
      and jsonb_typeof(u.raw_app_meta_data->${PARTNER_METADATA_KEY}::text)='object'
      and not exists (select 1 from public.profiles p where p.id=u.id)`);
  if (!account) throw new BlockDenied();
  return z.boolean().parse(account.banned);
}

async function revoke(tx: Tx, target: string, actor: string) {
  const banned = await lockPartner(tx, target);
  const [prior] = await tx.execute(sql`select id from partner_internal.partner_block_requests
    where partner_id=${target}::uuid and completed_at is null for update`);
  if (prior) return uuid.parse(prior.id);
  if (banned) {
    const active = await tx.execute(sql`select 1 from public.clinic_partner_links
      where user_id=${target}::uuid and status in ('ativo','suspenso') limit 1`);
    if (!active.length) return null;
  }
  const [row] = await tx.execute(sql`insert into partner_internal.partner_block_requests(partner_id)
    values (${target}::uuid) returning id`);
  const requestId = uuid.parse(row?.id);
  await tx.execute(sql`select set_config('partner_internal.ator',${actor},true),
    set_config('partner_internal.origem','suporte',true),
    set_config('partner_internal.pedido',${requestId},true)`);
  await tx.execute(sql`update public.clinic_partner_links
    set status='revogado', encerrado_motivo='conta_bloqueada', encerrado_em=now()
    where user_id=${target}::uuid and status in ('ativo','suspenso')`);
  await tx.execute(sql`select partner_internal.login_desliga(${target}::uuid)`);
  return requestId;
}

async function finish(tx: Tx, target: string, requestId: string) {
  const banned = await lockPartner(tx, target);
  const [request] =
    await tx.execute(sql`select completed_at from partner_internal.partner_block_requests
    where id=${requestId}::uuid and partner_id=${target}::uuid for update`);
  if (!request) throw new BlockDenied();
  if (request.completed_at !== null) return;
  // Inclusive se o Auth aplicou o banimento e a resposta da chamada anterior se perdeu.
  if (!banned) {
    const { data, error } = await createAdminClient().auth.admin.updateUserById(target, {
      ban_duration: BAN_DURATION,
    });
    if (error || data.user?.id !== target) throw new Error('block_unconfirmed');
  }
  const [confirmed] = await tx.execute(sql`select 1 from auth.users
    where id=${target}::uuid and banned_until > clock_timestamp()`);
  if (!confirmed) throw new Error('ban_not_confirmed');
  await tx.execute(sql`delete from auth.sessions where user_id=${target}::uuid`);
  const left = await tx.execute(sql`select 1 from auth.sessions where user_id=${target}::uuid
    union all select 1 from auth.refresh_tokens where user_id=${target}::text and not revoked limit 1`);
  if (left.length) throw new Error('sessions_present');
  await tx.execute(
    sql`update partner_internal.partner_block_requests set completed_at=clock_timestamp() where id=${requestId}::uuid`,
  );
}

export async function blockPartner(
  target: string,
  actor: string,
  reason: string,
  requestContext: RequestContext,
): Promise<'blocked' | 'pending'> {
  if (actor === target) throw new BlockDenied();
  const requestId = await superAdminAction<string | null>(
    {
      action: 'partner.block.request',
      targetClinicId: null,
      requestContext,
      payload: { partnerId: target, reason },
      resultPayload: (id) => ({ requestId: id }),
    },
    (tx) => revoke(tx, target, actor),
  );
  if (!requestId) return 'blocked';

  // O primeiro commit já revogou os vínculos. Falha do Auth não pode reabri-los.
  try {
    await superAdminAction(
      {
        action: 'partner.block.result',
        targetClinicId: null,
        requestContext,
        payload: { requestId },
      },
      (tx) => finish(tx, target, requestId),
    );
    return 'blocked';
  } catch {
    logger.error('identity.partner_block.pending', { requestId });
    return 'pending';
  }
}
