import 'server-only';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { IDENTITY_EVENTS } from '@/contexts/identity/events';
import { logAudit } from '@/lib/audit/log';
import { superAdminAction } from '@/lib/audit/super-admin';
import type { RequestContext } from '@/lib/audit/types';
import { PARTNER_METADATA_KEY } from '@/lib/auth/partner-account';
import { claimStepUpTx, STEP_UP_REF_FIELD } from '@/lib/auth/step-up-replay';
import { createAdminClient } from '@/lib/auth/supabase-admin';
import { dbAdmin, type Tx } from '@/lib/db';
import { logger } from '@/lib/observability/logger';
import { publishEvent } from '@/lib/outbox/publish';

import {
  allowedOperations,
  recoveryStatus,
  RecoveryDenied,
  RecoveryExpired,
  type RecoveryCommand,
  type PartnerMfaRecoveryState,
} from './partner-mfa-recovery';

const uuid = z.string().uuid();
const request = z.object({
  id: uuid,
  target: uuid,
  operator: uuid,
  approver: uuid.nullable(),
  factor: uuid,
  method: z.enum(['video', 'presencial']).nullable(),
  verified: z.boolean().nullable(),
  status: recoveryStatus,
  expires: z.coerce.date(),
  expired: z.boolean(),
});
type RequestRow = z.infer<typeof request>;

function view(row: RequestRow, actor: string): PartnerMfaRecoveryState {
  if (row.target === actor) throw new RecoveryDenied();
  const allowed = allowedOperations(row, actor);
  const common = { requestId: row.id, allowed };
  if (row.status === 'executando')
    return { outcome: 'pendente', request: { ...common, status: row.status, expiresAt: null } };
  return {
    outcome: 'registrado',
    request: {
      ...common,
      status: row.status,
      expiresAt: ['aberto', 'verificado', 'aprovado', 'expirado'].includes(row.status)
        ? row.expires.toISOString()
        : null,
    },
  };
}

async function load(tx: Tx, id: string, lock: boolean): Promise<RequestRow> {
  const [raw] = await tx.execute(sql`
 SELECT id, partner_id AS target, operator_id AS operator, approver_id AS approver,
        factor_id AS factor, method, verified, status, expires_at AS expires,
        expires_at <= clock_timestamp() AS expired
 FROM partner_internal.mfa_recovery_requests WHERE id=${id}::uuid
 ${lock ? sql`FOR UPDATE` : sql``}`);
  if (!raw) throw new RecoveryDenied();
  const row = request.parse(raw);
  if (row.expired && ['aberto', 'verificado', 'aprovado'].includes(row.status))
    row.status = 'expirado';
  return row;
}

export async function readRecovery(id: string, actor: string): Promise<PartnerMfaRecoveryState> {
  return dbAdmin.transaction(async (tx) => view(await load(tx, id, false), actor));
}

// Confere os participantes de novo, inclusive na retomada. Um cadastro inativo
// ou sem fator verificado não conta como segundo administrador disponível.
async function requireOperators(tx: Tx, actor: string, row?: RequestRow) {
  const admins = await tx.execute(sql`
  SELECT p.id FROM public.profiles p JOIN auth.users u ON u.id=p.id
   WHERE p.role='super_admin' AND p.ativo AND p.deleted_at IS NULL AND p.invite_accepted_at IS NOT NULL
     AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
     AND EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=p.id AND f.status='verified' AND f.factor_type='totp')
   ORDER BY p.id FOR SHARE OF p`);
  const ids = new Set(admins.map((a) => uuid.parse(a.id)));
  if (
    ids.size < 2 ||
    !ids.has(actor) ||
    (row && (!ids.has(row.operator) || (row.approver && !ids.has(row.approver))))
  )
    throw new RecoveryDenied();
}

// Mesmo cadeado da 0177. A marca do Auth sozinha não prova que a conta é parceira.
async function activeClinics(tx: Tx, target: string) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended('qoro.identidade:' || ${target}::uuid::text,0))`,
  );
  const links = await tx.execute(sql`
  SELECT l.clinic_id FROM public.clinic_partner_links l JOIN auth.users u ON u.id=l.user_id
   WHERE u.id=${target}::uuid AND l.status='ativo' AND u.deleted_at IS NULL
     AND u.email_confirmed_at IS NOT NULL AND jsonb_typeof(u.raw_app_meta_data->${PARTNER_METADATA_KEY}::text)='object'
     AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=u.id)
   ORDER BY l.clinic_id,l.id FOR SHARE OF l`);
  return [...new Set(links.map((l) => uuid.parse(l.clinic_id)))];
}

async function open(tx: Tx, actor: string, target: string) {
  if (actor === target) throw new RecoveryDenied();
  await requireOperators(tx, actor);
  if (!(await activeClinics(tx, target)).length) throw new RecoveryDenied();
  // Somente o fator único perdido. Com outro fator, o parceiro pode recuperar por conta própria.
  const factors = await tx.execute(sql`SELECT id,factor_type FROM auth.mfa_factors
   WHERE user_id=${target}::uuid AND status='verified'`);
  if (factors.length !== 1 || factors[0]?.factor_type !== 'totp') throw new RecoveryDenied();
  const factor = uuid.parse(factors[0].id);
  await tx.execute(sql`UPDATE partner_internal.mfa_recovery_requests SET status='expirado'
   WHERE partner_id=${target}::uuid AND status IN ('aberto','verificado','aprovado') AND expires_at<=clock_timestamp()`);
  const [inserted] =
    await tx.execute(sql`INSERT INTO partner_internal.mfa_recovery_requests(partner_id,operator_id,factor_id)
   VALUES(${target}::uuid,${actor}::uuid,${factor}::uuid) ON CONFLICT DO NOTHING RETURNING id`);
  if (inserted) return load(tx, uuid.parse(inserted.id), false);
  // A resposta da abertura pode ter se perdido depois do commit. Só devolve
  // o mesmo pedido ao mesmo operador, sem mudar o fator ou reiniciar o prazo.
  const [existing] = await tx.execute(sql`SELECT id FROM partner_internal.mfa_recovery_requests
    WHERE partner_id=${target}::uuid AND status='aberto' AND operator_id=${actor}::uuid
      AND factor_id=${factor}::uuid AND expires_at>clock_timestamp() FOR UPDATE`);
  if (!existing) throw new RecoveryDenied();
  const row = await load(tx, uuid.parse(existing.id), false);
  if (
    row.operator !== actor ||
    row.target !== target ||
    row.factor !== factor ||
    row.status !== 'aberto'
  )
    throw new RecoveryDenied();
  return row;
}

async function closeSessions(tx: Tx, target: string) {
  // O Auth vincula os refresh tokens às sessões por FK. Falha ou resíduo
  // impedem a conclusão e preservam a intenção para retomar.
  await tx.execute(sql`DELETE FROM auth.sessions WHERE user_id=${target}::uuid`);
  const leftover = await tx.execute(sql`SELECT 1 FROM auth.sessions WHERE user_id=${target}::uuid
   UNION ALL SELECT 1 FROM auth.refresh_tokens WHERE user_id=${target}::text AND NOT revoked LIMIT 1`);
  if (leftover.length) throw new Error('session_still_present');
}

async function transition(tx: Tx, command: RecoveryCommand, actor: string) {
  if (command.operation === 'abrir') return open(tx, actor, command.partnerUserId);
  const row = await load(tx, command.requestId, true);
  if (row.status === 'expirado') throw new RecoveryExpired();
  if (!allowedOperations(row, actor).includes(command.operation)) throw new RecoveryDenied();
  await requireOperators(tx, actor, row);
  if (command.operation === 'retomar') return row;
  let change;
  switch (command.operation) {
    case 'verificar':
      change = sql`method=${command.method}, verified=${command.verified === 'sim'}, status=${command.verified === 'sim' ? 'verificado' : 'recusado'}`;
      break;
    case 'aprovar':
      change = sql`status='aprovado', approver_id=${actor}::uuid, expires_at=clock_timestamp()+interval '24 hours'`;
      break;
    case 'recusar':
      change = sql`status='recusado'`;
      break;
    case 'executar': {
      if (!(await activeClinics(tx, row.target)).length) throw new RecoveryDenied();
      const factors = await tx.execute(
        sql`SELECT id FROM auth.mfa_factors WHERE user_id=${row.target}::uuid AND status='verified'`,
      );
      if (row.status !== 'aprovado' || factors.length !== 1 || factors[0]?.id !== row.factor)
        throw new RecoveryDenied();
      change = sql`status='executando'`;
      break;
    }
  }
  const changed = await tx.execute(sql`UPDATE partner_internal.mfa_recovery_requests SET ${change}
  WHERE id=${row.id}::uuid AND status=${row.status} AND expires_at>clock_timestamp() RETURNING id`);
  if (!changed.length) throw new RecoveryExpired();
  // O Auth pode remover o fator e perder a resposta. Encerra as sessões
  // antigas no mesmo commit da intenção e confere de novo na conclusão.
  if (command.operation === 'executar') await closeSessions(tx, row.target);
  return load(tx, row.id, false);
}

function evidence(row: RequestRow) {
  return {
    requestId: row.id,
    partnerId: row.target,
    operatorId: row.operator,
    approverId: row.approver,
    method: row.method,
    verified: row.verified,
    status: row.status,
  };
}

async function listFactors(userId: string) {
  const { data, error } = await createAdminClient().auth.admin.mfa.listFactors({ userId });
  if (error) throw error;
  return z
    .array(z.object({ id: uuid, status: z.enum(['verified', 'unverified']) }))
    .parse(data.factors);
}

// A intenção já foi confirmada. Serializa somente este pedido e reconcilia
// uma resposta perdida usando o ID original. Nunca remove um fator substituto.
async function finish(tx: Tx, id: string, actor: string, context: RequestContext) {
  const row = await load(tx, id, true);
  if (row.status !== 'executando' || !allowedOperations(row, actor).includes('retomar'))
    throw new RecoveryDenied();
  await requireOperators(tx, actor, row);
  const clinics = await activeClinics(tx, row.target);
  const factors = await listFactors(row.target);
  const original = factors.find((f) => f.id === row.factor);
  if (original) {
    const [live] = await tx.execute(sql`SELECT 1 FROM partner_internal.mfa_recovery_requests
     WHERE id=${id}::uuid AND expires_at>clock_timestamp()`);
    if (
      !live ||
      !clinics.length ||
      original.status !== 'verified' ||
      factors.some((f) => f.id !== row.factor && f.status === 'verified')
    ) {
      await tx.execute(
        sql`UPDATE partner_internal.mfa_recovery_requests SET status=${live ? 'recusado' : 'expirado'} WHERE id=${id}::uuid`,
      );
      return load(tx, id, false);
    }
    const { error } = await createAdminClient().auth.admin.mfa.deleteFactor({
      userId: row.target,
      id: row.factor,
    });
    if (error) throw error;
    if ((await listFactors(row.target)).some((f) => f.id === row.factor))
      throw new Error('factor_still_present');
  }
  await closeSessions(tx, row.target);
  const [done] =
    await tx.execute(sql`UPDATE partner_internal.mfa_recovery_requests SET status='executado',completed_at=clock_timestamp()
  WHERE id=${id}::uuid AND status='executando' RETURNING id`);
  if (!done) throw new RecoveryDenied();

  const notify = (clinicId: string, recipient: 'partner' | 'clinic') =>
    publishEvent(tx, {
      eventType: IDENTITY_EVENTS.PARTNER_MFA_RECOVERED,
      clinicId,
      correlationId: id,
      idempotencyKey: `partner-mfa/${id}/${recipient}/${clinicId}`,
      payload: { requestId: id, recipient },
    });
  // Sem vínculo, apenas a ausência confirmada do fator permite conciliar.
  // O UUID privado do pedido dá escopo à fila sem expor o aviso a uma ex-clínica.
  const anchor = clinics[0];
  if (!anchor) {
    const collision = await tx.execute(sql`SELECT 1 FROM public.clinics WHERE id=${id}::uuid`);
    if (collision.length) throw new RecoveryDenied();
  }
  await notify(anchor ?? id, 'partner');
  for (const clinicId of clinics) {
    await logAudit(tx, {
      clinicId,
      userId: actor,
      action: 'partner.mfa.recovered',
      resourceType: 'partner_account',
      resourceId: row.target,
      before: null,
      after: { ator: 'platform_admin', requestId: id },
      requestContext: { ...context, correlationId: id },
    });
    await notify(clinicId, 'clinic');
  }
  return load(tx, id, false);
}

export async function changeRecovery(
  command: RecoveryCommand,
  actor: string,
  ref: string,
  context: RequestContext,
): Promise<PartnerMfaRecoveryState> {
  const row = await superAdminAction<RequestRow>(
    {
      action: `partner.mfa.${command.operation}`,
      targetClinicId: null,
      requestContext: context,
      payload: { [STEP_UP_REF_FIELD]: ref },
      resultPayload: evidence,
    },
    async (tx) => {
      await claimStepUpTx(tx, { userId: actor, ref });
      return transition(tx, command, actor);
    },
  );
  if (row.status !== 'executando') return view(row, actor);
  try {
    const final = await superAdminAction<RequestRow>(
      {
        action: 'partner.mfa.result',
        targetClinicId: null,
        requestContext: context,
        payload: {},
        resultPayload: evidence,
      },
      (tx) => finish(tx, row.id, actor, context),
    );
    return view(final, actor);
  } catch (error) {
    logger.error('identity.partner_mfa.pending', {
      requestId: row.id,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return readRecovery(row.id, actor);
  }
}
