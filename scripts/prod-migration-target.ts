/**
 * Alvo declarado do `db:migrate:prod` (proteção da Production depois do merge do #55 na `main`).
 *
 * O Drizzle aplica TODO pendente do journal. Com o #55 na `main`, o journal passa a ir até a 0172, enquanto a janela
 * comercial aprovada é 0160–0168 e as 0169–0172 (P4.7-b, S4, S5 e a trilha da plataforma do #59) NÃO estão autorizadas
 * na Production. Sem um alvo explícito, um `pnpm db:migrate:prod` rodado da `main` levaria tudo junto.
 *
 *   - `--expect-to <tag>` é obrigatório para migrar: a última pendente tem de ser EXATAMENTE essa. Pendente além dela
 *     (ou alvo que não está pendente) recusa antes do backup e de novo dentro do lock, sem escrever nada.
 *   - 0169–0174 exigem o GO TISS do dia UTC; a 0175 exige estar sozinha e ter seu GO comercial próprio.
 *   - 0176 (hotfix de Feedback com privilégio mínimo, aprovado pelo fundador, mestre §59.5) exige estar sozinha e ter
 *     seu GO do dia; migration posterior à 0176 exige gate próprio.
 *
 * Funções puras, testadas em `src/lib/operations/prod-migration-target.test.ts`.
 */

/** A faixa TISS termina na 0174; a 0175 é comercial. */
export const RELEASE_GATED_FROM_IDX = 169;
export const RELEASE_GATED_LAST_IDX = 174;
export const RECEIPT_MIGRATION = { idx: 175, tag: '0175_saas_payment_receipt_reference' } as const;
export const FEEDBACK_MIGRATION = { idx: 176, tag: '0176_feedback_least_privilege' } as const;

export interface PendingEntry {
  idx: number;
  tag: string;
}

export function parseExpectTo(argv: readonly string[]): string | null {
  const i = argv.indexOf('--expect-to');
  if (i < 0) return null;
  const tag = argv[i + 1] ?? '';
  if (!/^\d{4}_[a-z0-9_]+$/u.test(tag))
    throw new Error('--expect-to precisa de uma tag do journal (ex.: 0168_…)');
  return tag;
}

export function releaseGoFor(now: Date): string {
  return `release-tiss-${now.toISOString().slice(0, 10)}`;
}

export function receiptGoFor(now: Date): string {
  return `release-receipts-${now.toISOString().slice(0, 10)}`;
}

export function receiptRecoveryAcceptanceFor(now: Date): string {
  return `accept-receipt-no-restored-backup-${now.toISOString().slice(0, 10)}`;
}

export function feedbackGoFor(now: Date): string {
  return `hotfix-feedback-0176-${now.toISOString().slice(0, 10)}`;
}

export function feedbackRecoveryAcceptanceFor(now: Date): string {
  return `accept-0176-ddl-rollback-${now.toISOString().slice(0, 10)}`;
}

/** Recusa (lança) se o pendente não terminar exatamente no alvo ou se tocar a faixa protegida sem o GO do dia. */
export function assertPendingWithinTarget(
  pending: readonly PendingEntry[],
  expectTo: string | null,
  env: Readonly<Record<string, string | undefined>>,
  now: Date,
): void {
  if (!expectTo) {
    throw new Error(
      '--expect-to <tag> é obrigatório para migrar a Production (o Drizzle aplica todo pendente; declare onde parar)',
    );
  }
  if (pending.length === 0)
    throw new Error(`nada pendente: ${expectTo} já está aplicada ou não existe`);
  const last = pending[pending.length - 1]!;
  if (last.tag !== expectTo) {
    const beyond = pending
      .slice(pending.findIndex((p) => p.tag === expectTo) + 1)
      .map((p) => p.tag);
    throw new Error(
      pending.some((p) => p.tag === expectTo)
        ? `pendente além do alvo ${expectTo}: ${beyond.join(', ')} (use um journal que termine no alvo)`
        : `${expectTo} não está entre as pendentes (${pending.map((p) => p.tag).join(', ')})`,
    );
  }
  const gated = pending
    .filter((p) => p.idx >= RELEASE_GATED_FROM_IDX && p.idx <= RELEASE_GATED_LAST_IDX)
    .map((p) => p.tag);
  if (gated.length > 0 && env.TISS_PRODUCTION_DDL_GO !== releaseGoFor(now)) {
    throw new Error(
      `migrations do release TISS exigem TISS_PRODUCTION_DDL_GO=${releaseGoFor(now)} (pendentes: ${gated.join(', ')})`,
    );
  }
  if (pending.some((p) => p.idx === RECEIPT_MIGRATION.idx)) {
    if (pending.length !== 1 || pending[0]?.tag !== RECEIPT_MIGRATION.tag) {
      throw new Error('0175 exige 0169–0174 já aplicadas e a 0175 como única pendente');
    }
    if (env.ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO !== receiptGoFor(now)) {
      throw new Error(`0175 exige ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO=${receiptGoFor(now)}`);
    }
  }
  if (pending.some((p) => p.idx === FEEDBACK_MIGRATION.idx)) {
    if (pending.length !== 1 || pending[0]?.tag !== FEEDBACK_MIGRATION.tag) {
      throw new Error('0176 exige a 0175 já aplicada e a 0176 como única pendente');
    }
    if (env.FEEDBACK_0176_PRODUCTION_DDL_GO !== feedbackGoFor(now)) {
      throw new Error(`0176 exige FEEDBACK_0176_PRODUCTION_DDL_GO=${feedbackGoFor(now)}`);
    }
  }
  if (pending.some((p) => p.idx > FEEDBACK_MIGRATION.idx)) {
    throw new Error(
      'migration posterior à 0176 exige gate próprio antes de executar em Production',
    );
  }
}

/**
 * Backup antes da DDL. O padrão é o dump cifrado local (`takeEncryptedProdBackup`). Exceções nominais:
 *
 * B2, decisão expressa do fundador de 30/11/2026 para o release TISS 0169–0174. Restauração física NÃO verificada,
 * risco residual aceito só para essas seis migrations. A máquina do operador não pode receber dump da Production
 * (decisão do fundador de 15/11/2026), então o release usa o backup físico GERENCIADO do Supabase, confirmado no painel,
 * como no release comercial de 29/11.
 *
 * O modo só é aceito com:
 *   - `PROD_MIGRATION_BACKUP_MODE=managed-b2-0169-0174`;
 *   - as pendentes sendo EXATAMENTE 0169–0174, nessa ordem (nenhuma migration futura herda a aceitação);
 *   - `PROD_MANAGED_BACKUP_CONFIRMED_AT` = instante UTC (ISO) do backup físico COMPLETED confirmado, com até 36 h.
 *
 * A 0175 tem modo gerenciado próprio, restrito a ela, backup recente e aceite específico do risco de recuperação.
 * A 0176 também (`managed-feedback-0176`): só ela pendente, backup físico gerenciado COMPLETED de até 36 h e o aceite
 * do dia do recuo por DDL (`scripts/security/feedback-0176-rollback.ts`), não por restauração.
 * Sem a variável de modo, o dump local continua obrigatório.
 */
export const B2_BACKUP_MODE = 'managed-b2-0169-0174';
export const RECEIPT_BACKUP_MODE = 'managed-receipt-0175';
export const FEEDBACK_BACKUP_MODE = 'managed-feedback-0176';
export const B2_RELEASE_TAGS = [
  '0169_hi_historical_coverages',
  '0170_auth_password_history',
  '0171_audit_trails_append_only',
  '0172_super_admin_actions_append_only',
  '0173_user_identity_documents',
  '0174_hi_gloss_appeal_answer_date',
] as const;
const B2_MAX_BACKUP_AGE_MS = 36 * 60 * 60 * 1000;

export type BackupDecision =
  | { mode: 'local-dump' }
  | { mode: 'managed-b2'; managedBackupAt: string }
  | { mode: 'managed-receipt'; managedBackupAt: string }
  | { mode: 'managed-feedback-0176'; managedBackupAt: string };

export function decideBackupMode(
  env: Readonly<Record<string, string | undefined>>,
  pending: readonly PendingEntry[],
  now: Date,
): BackupDecision {
  const raw = env.PROD_MIGRATION_BACKUP_MODE;
  if (raw === undefined || raw === '') return { mode: 'local-dump' };
  if (raw !== B2_BACKUP_MODE && raw !== RECEIPT_BACKUP_MODE && raw !== FEEDBACK_BACKUP_MODE) {
    throw new Error(`PROD_MIGRATION_BACKUP_MODE desconhecido: ${raw}`);
  }
  const tags = pending.map((p) => p.tag);
  if (
    raw === B2_BACKUP_MODE &&
    (tags.length !== B2_RELEASE_TAGS.length || tags.some((tag, i) => tag !== B2_RELEASE_TAGS[i]))
  ) {
    throw new Error(
      `o modo ${B2_BACKUP_MODE} vale só com exatamente 0169–0174 pendentes; pendentes: ${tags.join(', ') || 'nenhuma'}`,
    );
  }
  if (raw === RECEIPT_BACKUP_MODE) {
    if (
      pending.length !== 1 ||
      pending[0]?.idx !== RECEIPT_MIGRATION.idx ||
      tags[0] !== RECEIPT_MIGRATION.tag
    ) {
      throw new Error(`o modo ${RECEIPT_BACKUP_MODE} vale só com a 0175 como única pendente`);
    }
    if (env.ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED !== receiptRecoveryAcceptanceFor(now)) {
      throw new Error(
        `0175 sem restore exige ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED=${receiptRecoveryAcceptanceFor(now)}`,
      );
    }
  }
  if (raw === FEEDBACK_BACKUP_MODE) {
    if (
      pending.length !== 1 ||
      pending[0]?.idx !== FEEDBACK_MIGRATION.idx ||
      tags[0] !== FEEDBACK_MIGRATION.tag
    ) {
      throw new Error(`o modo ${FEEDBACK_BACKUP_MODE} vale só com a 0176 como única pendente`);
    }
    if (env.FEEDBACK_0176_RECOVERY_ACCEPTED !== feedbackRecoveryAcceptanceFor(now)) {
      throw new Error(
        `0176 sem dump local exige FEEDBACK_0176_RECOVERY_ACCEPTED=${feedbackRecoveryAcceptanceFor(now)}`,
      );
    }
  }
  const at = env.PROD_MANAGED_BACKUP_CONFIRMED_AT ?? '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/u.test(at) || Number.isNaN(Date.parse(at))) {
    throw new Error(
      'PROD_MANAGED_BACKUP_CONFIRMED_AT precisa do instante UTC do backup físico COMPLETED (AAAA-MM-DDTHH:MMZ)',
    );
  }
  const age = now.getTime() - Date.parse(at);
  if (age < 0 || age > B2_MAX_BACKUP_AGE_MS) {
    throw new Error(
      `backup gerenciado confirmado fora da janela (até 36 h antes da execução): ${at}`,
    );
  }
  const managedBackupAt = new Date(Date.parse(at)).toISOString();
  if (raw === B2_BACKUP_MODE) return { mode: 'managed-b2', managedBackupAt };
  if (raw === RECEIPT_BACKUP_MODE) return { mode: 'managed-receipt', managedBackupAt };
  return { mode: 'managed-feedback-0176', managedBackupAt };
}
