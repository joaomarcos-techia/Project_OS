/**
 * Acertos entre o Auth e o banco nas contas de parceiro: a retirada do login de quem ficou sem vínculo (C9, também
 * chamada ao revogar) e as contas órfãs de convite (N-16).
 *
 * Só sai a conta que um convite criou (marca de origem em `app_metadata`), nunca confirmada, sem
 * login, sem perfil, sem vínculo, sem convite aberto para o e-mail e mais velha que a validade do
 * convite. Roda no cron diário `invites-cleanup`.
 *
 * Seleção e remoção são passos separados e Auth e Postgres não compartilham transação:
 *  1. a intenção é gravada e confirmada (`orfa_remocao_iniciada`) antes de qualquer chamada de exclusão;
 *  2. depois da intenção a elegibilidade é conferida de novo, no banco e no Auth; se mudou, nada é
 *     apagado e fica `orfa_remocao_cancelada`;
 *  3. o fim é `orfa_removida` ou `orfa_remocao_recusada`;
 *  4. intenção sem fim cuja conta já não existe no Auth (queda entre a exclusão e o fim) é concluída
 *     no run seguinte (`orfa_removida` com `recuperada`); se a conta ainda existe, ela volta a ser
 *     selecionada normalmente.
 * Falha em qualquer passo conta em `partnerAccountsFailed` e o cron responde erro.
 */
import 'server-only';

import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';

import { logAudit } from '@/lib/audit/log';
import { PARTNER_METADATA_KEY } from '@/lib/auth/partner-account';
import { createAdminClient } from '@/lib/auth/supabase-admin';
import { dbAdmin } from '@/lib/db';
import { logger } from '@/lib/observability/logger';

import { retireIdlePartnerLogins } from './partner-login';

/** Prazo do convite (`parceiro_convite_criar`). */
const INVITE_VALIDITY_DAYS = 7;
const BATCH = 100;
const ORIGIN = 'job:reconciliador';

export interface OrphanPartnerAccount {
  userId: string;
  inviteId: string;
  clinicId: string;
}

/** Sem `userId`, o lote do cron; com `userId`, a mesma regra para conferir uma conta só. */
export async function findOrphanPartnerAccounts(userId?: string): Promise<OrphanPartnerAccount[]> {
  const onlyUser = userId ? sql`AND u.id = ${userId}::uuid` : sql``;
  return (await dbAdmin.execute(sql`
    SELECT u.id::text AS "userId", l.id::text AS "inviteId", l.clinic_id::text AS "clinicId"
      FROM auth.users u
      JOIN public.clinic_partner_links l
        ON l.id::text = u.raw_app_meta_data -> ${PARTNER_METADATA_KEY}::text ->> 'invite'
     WHERE u.email_confirmed_at IS NULL
       ${onlyUser}
       AND u.last_sign_in_at IS NULL
       AND u.created_at < now() - make_interval(days => ${INVITE_VALIDITY_DAYS})
       AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id)
       AND NOT EXISTS (SELECT 1 FROM public.clinic_partner_links v WHERE v.user_id = u.id)
       AND NOT EXISTS (SELECT 1 FROM public.clinic_partner_links a
                        WHERE a.convidado_email = lower(u.email) AND a.status = 'convidado'
                          AND a.convite_expira_em > now())
     ORDER BY u.created_at
     LIMIT ${BATCH}`)) as unknown as OrphanPartnerAccount[];
}

type TrailAction =
  | 'parceiro.conta.orfa_remocao_iniciada'
  | 'parceiro.conta.orfa_removida'
  | 'parceiro.conta.orfa_remocao_recusada'
  | 'parceiro.conta.orfa_remocao_cancelada';

/** Espera antes de tratar uma intenção sem fim como interrompida (o run em andamento não é recuperado). */
const RECOVERY_GRACE_MINUTES = 10;

/** Última trilha de cada convite é a intenção, e a conta já não existe no Auth. */
export async function findUnfinishedRemovals(): Promise<OrphanPartnerAccount[]> {
  return (await dbAdmin.execute(sql`
    SELECT x."userId", x."inviteId", x."clinicId"
      FROM (
        SELECT DISTINCT ON (e.resource_id)
               e.resource_id AS "inviteId", e.clinic_id::text AS "clinicId",
               e.after ->> 'conta' AS "userId", e.action, e.created_at
          FROM public.audit_events e
         WHERE e.resource_type = 'clinic_partner_link'
           AND e.action IN ('parceiro.conta.orfa_remocao_iniciada', 'parceiro.conta.orfa_removida',
                            'parceiro.conta.orfa_remocao_recusada', 'parceiro.conta.orfa_remocao_cancelada')
           AND e.created_at > now() - interval '30 days'
         ORDER BY e.resource_id, e.created_at DESC
      ) x
     WHERE x.action = 'parceiro.conta.orfa_remocao_iniciada'
       AND x.created_at < now() - make_interval(mins => ${RECOVERY_GRACE_MINUTES})
       AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id::text = x."userId")
     LIMIT ${BATCH}`)) as unknown as OrphanPartnerAccount[];
}

/** Cada evento é uma transação própria, confirmada antes do passo seguinte. */
async function recordTrail(
  orphan: OrphanPartnerAccount,
  action: TrailAction,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await dbAdmin.transaction(async (tx) => {
    await logAudit(tx, {
      clinicId: orphan.clinicId,
      userId: null,
      action,
      resourceType: 'clinic_partner_link',
      resourceId: orphan.inviteId,
      before: null,
      after: { ator: 'system', origem: ORIGIN, conta: orphan.userId, ...extra },
      requestContext: { ip: null, userAgent: null, requestId: ORIGIN },
    });
  });
}

async function pendingUnmarks(): Promise<string[]> {
  const rows = (await dbAdmin.execute(sql`
    SELECT u.id::text AS "userId"
      FROM partner_internal.partner_logins m
      JOIN auth.users u ON u.id = m.user_id
     WHERE m.estado = 'desligado'
       AND u.raw_app_meta_data -> ${PARTNER_METADATA_KEY}::text ->> 'login' IS NOT NULL
     LIMIT ${BATCH}`)) as unknown as Array<{ userId: string }>;
  return rows.map((row) => row.userId);
}

/**
 * Tira o nome do login da conta direto no banco, sem depender da API de administração do Auth. O `FOR UPDATE` no
 * mapa segura um aceite novo até o fim deste comando: ele religa o login e grava o nome depois, sem ser apagado.
 */
async function unmarkInDatabase(): Promise<void> {
  await dbAdmin.execute(sql`
    WITH desligados AS (
      SELECT m.user_id
        FROM partner_internal.partner_logins m
        JOIN auth.users u ON u.id = m.user_id
       WHERE m.estado = 'desligado'
         AND u.raw_app_meta_data -> ${PARTNER_METADATA_KEY}::text ->> 'login' IS NOT NULL
         FOR UPDATE OF m
    )
    UPDATE auth.users u
       SET raw_app_meta_data = u.raw_app_meta_data #- ARRAY[${PARTNER_METADATA_KEY}::text, 'login']
      FROM desligados d
     WHERE u.id = d.user_id`);
}

/** Nome do login, se um aceite novo o religou. */
async function activeLogin(userId: string): Promise<string | null> {
  const rows = (await dbAdmin.execute(sql`
    SELECT m.role_name::text AS login FROM partner_internal.partner_logins m
     WHERE m.user_id = ${userId}::uuid AND m.estado = 'ativo'`)) as unknown as Array<{
    login: string;
  }>;
  return rows[0]?.login ?? null;
}

async function unmark(userId: string): Promise<void> {
  const admin = createAdminClient().auth.admin;
  const current = await admin.getUserById(userId);
  if (current.error) throw current.error;
  const marker: unknown = current.data.user?.app_metadata?.[PARTNER_METADATA_KEY];
  if (typeof marker !== 'object' || marker === null) return;
  // A marca continua (a conta segue sendo de parceiro); só o nome do login sai.
  const rest = Object.fromEntries(Object.entries(marker).filter(([key]) => key !== 'login'));
  const write = async (value: Record<string, unknown>) => {
    const { error } = await admin.updateUserById(userId, {
      app_metadata: { [PARTNER_METADATA_KEY]: value },
    });
    if (error) throw error;
  };
  await write(rest);
  // Um aceite que religou o login enquanto a marca saía não pode ficar sem ela.
  const login = await activeLogin(userId);
  // Concessão nova: a cópia lida antes pode ser a anterior ao aceite, que o portal já recusou.
  if (login) await write({ ...rest, login, grant: randomUUID() });
}

/**
 * Retirada completa do login de quem ficou sem vínculo (C9): primeiro o banco, depois a marca no Auth. Sem o nome do
 * login na conta, o portal de qualquer instância não tenta conectar. A marca sai por comando no próprio banco; se ele
 * for recusado, sai pela API de administração do Auth. Falhando os dois, o que faltar fica visível nos próprios dados
 * (mapa `desligado` com o login ainda na conta) e é repetido na próxima retirada ou no cron diário. Até lá o banco já
 * recusa.
 *
 * Lança se alguma conta continuar marcada; quem chama registra.
 */
export async function retirePartnerLogins(): Promise<void> {
  await retireIdlePartnerLogins((query) => dbAdmin.execute(query));
  try {
    await unmarkInDatabase();
  } catch (error) {
    logger.error('identity.partner_reconcile.database_unmark_failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
  }
  let failure: unknown;
  for (const userId of await pendingUnmarks()) {
    try {
      await unmark(userId);
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
}

export interface PartnerReconcileResult {
  partnerAccountsRemoved: number;
  partnerAccountsFailed: number;
  partnerAccountsCancelled: number;
  partnerAccountsRecovered: number;
}

/** Elegibilidade no instante da exclusão: banco (mesma regra da seleção) e Auth. */
async function stillEligible(orphan: OrphanPartnerAccount): Promise<boolean> {
  if ((await findOrphanPartnerAccounts(orphan.userId)).length === 0) return false;
  const current = await createAdminClient().auth.admin.getUserById(orphan.userId);
  if (current.error) throw current.error;
  const user = current.data.user;
  return Boolean(user && !user.email_confirmed_at && !user.last_sign_in_at);
}

export async function reconcilePartnerAccounts(): Promise<PartnerReconcileResult> {
  const result: PartnerReconcileResult = {
    partnerAccountsRemoved: 0,
    partnerAccountsFailed: 0,
    partnerAccountsCancelled: 0,
    partnerAccountsRecovered: 0,
  };
  const fail = (error: unknown, removed: boolean) => {
    result.partnerAccountsFailed += 1;
    logger.error('identity.partner_reconcile.failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
      removed,
    });
  };

  // Intenções interrompidas entre a exclusão e o fim da trilha.
  let unfinished: OrphanPartnerAccount[] = [];
  try {
    unfinished = await findUnfinishedRemovals();
  } catch (error) {
    fail(error, false);
  }
  for (const orphan of unfinished) {
    try {
      await recordTrail(orphan, 'parceiro.conta.orfa_removida', { recuperada: true });
      result.partnerAccountsRecovered += 1;
    } catch (error) {
      fail(error, true);
    }
  }

  let candidates: OrphanPartnerAccount[];
  try {
    candidates = await findOrphanPartnerAccounts();
  } catch (error) {
    fail(error, false);
    return result;
  }
  for (const orphan of candidates) {
    let removed = false;
    try {
      const admin = createAdminClient();
      const current = await admin.auth.admin.getUserById(orphan.userId);
      if (current.error) throw current.error;
      // A consulta é de instantes atrás: quem confirmou ou entrou nesse meio tempo fica.
      const user = current.data.user;
      if (!user || user.email_confirmed_at || user.last_sign_in_at) continue;
      // Auth e Postgres não compartilham transação: a intenção fica gravada e confirmada ANTES da
      // exclusão, então nenhuma conta sai sem trilha.
      await recordTrail(orphan, 'parceiro.conta.orfa_remocao_iniciada');
      // Seleção e remoção são passos separados: confere de novo logo antes de apagar.
      if (!(await stillEligible(orphan))) {
        await recordTrail(orphan, 'parceiro.conta.orfa_remocao_cancelada');
        result.partnerAccountsCancelled += 1;
        continue;
      }
      const { error } = await admin.auth.admin.deleteUser(orphan.userId);
      if (error) {
        await recordTrail(orphan, 'parceiro.conta.orfa_remocao_recusada').catch(() => undefined);
        throw error;
      }
      removed = true;
      result.partnerAccountsRemoved += 1;
      // Falha aqui não desfaz a exclusão; o próximo run conclui a trilha (intenção sem fim).
      await recordTrail(orphan, 'parceiro.conta.orfa_removida');
    } catch (error) {
      // Com a conta já removida, a trilha pendente também conta como falha: o cron fica vermelho
      // (visível) e o próximo run conclui a trilha pela intenção sem fim.
      fail(error, removed);
      if (removed) logger.error('identity.partner_reconcile.trail_pending', { removed: true });
    }
  }
  // Rede de segurança do C9: recolhe login de conta sem vínculo cuja retirada não conseguiu desligá-lo.
  try {
    await retirePartnerLogins();
  } catch (error) {
    fail(error, false);
  }
  return result;
}
