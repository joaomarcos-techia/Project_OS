/**
 * Reabrir a clínica depois de uma reativação de assinatura — pelo único papel
 * que consegue.
 *
 * ===================================================================
 * O defeito (medido em 28/09/2026, banco DEV, transação desfeita)
 * ===================================================================
 * `reactivateSubscription` roda dentro de `withTenant`, como `authenticated`, e
 * chama `setClinicAccess('enabled')`, que faz `UPDATE clinics SET status`. A
 * tabela `clinics` só tem policy de UPDATE para super_admin. Sob RLS, o UPDATE
 * de um tenant não dá erro: ele casa ZERO linhas. Medido: 0 linhas afetadas.
 *
 * Resultado em produção: a reativação religava a cobrança no Asaas (com
 * vencimento no mesmo dia) e deixava `clinics.status = 'cancelled'` — e é esse
 * campo que `requireActiveClinic` lê para bloquear escrita. A clínica pagava e
 * continuava bloqueada. É o mesmo modo de falha que o `session-epoch.ts`
 * documenta para `profiles`: RLS que falha ABERTO por casar zero linhas.
 *
 * ===================================================================
 * Por que o comando é tão estreito
 * ===================================================================
 * `dbAdmin` ignora RLS. Então a condição de segurança mora no SQL:
 *   - só muda uma clínica que está `cancelled`;
 *   - só se a assinatura dela está `active` no billing;
 *   - só se o último evento do histórico da assinatura é a reativação feita
 *     pelo fluxo auditado. Uma clínica cancelada por outro motivo (suspensão
 *     administrativa, por exemplo) não é reaberta por acidente.
 */
import { sql, type SQL } from 'drizzle-orm';

import { dbAdmin, type Tx } from '@/lib/db';

import { announceClinicReactivated } from './subscriptions';

const REABRIR_CONDICAO = sql`
       c.status = 'cancelled'::clinic_status
   AND EXISTS (
         SELECT 1 FROM public.subscriptions s
          WHERE s.clinic_id = c.id
            AND s.billing_status = 'active'
       )
   AND (
         SELECT h.reason
           FROM public.subscription_history h
          WHERE h.clinic_id = c.id
          ORDER BY h.created_at DESC
          LIMIT 1
       ) = 'subscription_reactivated'
`;

/**
 * Abre o que casar com o filtro e anuncia cada clínica que o UPDATE abriu, na
 * mesma transação. Clínica que continua fechada não gera histórico nem outbox.
 */
async function reabrir(tx: Tx, alvo: SQL): Promise<number> {
  const rows = (await tx.execute(sql`
    UPDATE public.clinics c
       SET status = 'active'::clinic_status, updated_at = now()
     WHERE ${alvo}
    RETURNING c.id,
      c.status::text AS status,
      (SELECT s.id FROM public.subscriptions s WHERE s.clinic_id = c.id LIMIT 1) AS subscription_id
  `)) as unknown as Array<{ id: string; status: string; subscription_id: string }>;
  const abertas = rows.filter((row) => row.status === 'active');
  for (const row of abertas) {
    await announceClinicReactivated(
      tx,
      row.id,
      'subscription reactivated',
      `subscription-reactivated:${row.subscription_id}`,
    );
  }
  return abertas.length;
}

/** Reabre UMA clínica logo depois da reativação. `true` = estava fechada e abriu. */
export async function reopenClinicAfterReactivation(clinicId: string): Promise<boolean> {
  const opened = await dbAdmin.transaction((tx) =>
    reabrir(tx, sql`c.id = ${clinicId}::uuid AND ${REABRIR_CONDICAO}`),
  );
  return opened > 0;
}

/**
 * Backstop diário: toda clínica que ficou fechada depois de uma reativação.
 *
 * Existe porque a reabertura imediata roda DEPOIS do commit da reativação — se
 * ela falhar, a cobrança já está religada e a clínica fechada. O cron corrige
 * em até um dia sem depender de a pessoa tentar de novo.
 */
export async function reopenReactivatedClinics(limit = 50): Promise<number> {
  return dbAdmin.transaction((tx) =>
    reabrir(
      tx,
      // A condição se repete fora do subselect: quem espera a linha travada por
      // outra reabertura relê a clínica já aberta e não anuncia de novo.
      sql`${REABRIR_CONDICAO} AND c.id IN (
             SELECT c.id FROM public.clinics c
              WHERE ${REABRIR_CONDICAO}
              LIMIT ${limit}
           )`,
    ),
  );
}
