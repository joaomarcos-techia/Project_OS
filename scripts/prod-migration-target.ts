/**
 * Alvo declarado do `db:migrate:prod` (proteção da Production depois do merge do #55 na `main`).
 *
 * O Drizzle aplica TODO pendente do journal. Com o #55 na `main`, o journal passa a ir até a 0172, enquanto a janela
 * comercial aprovada é 0160–0168 e as 0169–0172 (P4.7-b, S4, S5 e a trilha da plataforma do #59) NÃO estão autorizadas
 * na Production. Sem um alvo explícito, um `pnpm db:migrate:prod` rodado da `main` levaria tudo junto.
 *
 *   - `--expect-to <tag>` é obrigatório para migrar: a última pendente tem de ser EXATAMENTE essa. Pendente além dela
 *     (ou alvo que não está pendente) recusa antes do backup e de novo dentro do lock, sem escrever nada.
 *   - Da `RELEASE_GATED_FROM_IDX` em diante, cada pendente exige `TISS_PRODUCTION_DDL_GO=release-tiss-AAAA-MM-DD` com a
 *     data de HOJE em UTC (o mesmo desenho do `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` da S5): a flag de ontem não vale, e
 *     nenhum valor genérico (`true`, `1`) liga.
 *
 * Funções puras, testadas em `src/lib/operations/prod-migration-target.test.ts`.
 */

/** Primeira migration depois da janela comercial (0160–0168): 0169 em diante só com o GO do release TISS. */
export const RELEASE_GATED_FROM_IDX = 169;

export interface PendingEntry {
  idx: number;
  tag: string;
}

export function parseExpectTo(argv: readonly string[]): string | null {
  const i = argv.indexOf('--expect-to');
  if (i < 0) return null;
  const tag = argv[i + 1] ?? '';
  if (!/^\d{4}_[a-z0-9_]+$/u.test(tag)) throw new Error('--expect-to precisa de uma tag do journal (ex.: 0168_…)');
  return tag;
}

export function releaseGoFor(now: Date): string {
  return `release-tiss-${now.toISOString().slice(0, 10)}`;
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
  if (pending.length === 0) throw new Error(`nada pendente: ${expectTo} já está aplicada ou não existe`);
  const last = pending[pending.length - 1]!;
  if (last.tag !== expectTo) {
    const beyond = pending.slice(pending.findIndex((p) => p.tag === expectTo) + 1).map((p) => p.tag);
    throw new Error(
      pending.some((p) => p.tag === expectTo)
        ? `pendente além do alvo ${expectTo}: ${beyond.join(', ')} (use um journal que termine no alvo)`
        : `${expectTo} não está entre as pendentes (${pending.map((p) => p.tag).join(', ')})`,
    );
  }
  const gated = pending.filter((p) => p.idx >= RELEASE_GATED_FROM_IDX).map((p) => p.tag);
  if (gated.length > 0 && env.TISS_PRODUCTION_DDL_GO !== releaseGoFor(now)) {
    throw new Error(
      `migrations do release TISS exigem TISS_PRODUCTION_DDL_GO=${releaseGoFor(now)} (pendentes: ${gated.join(', ')})`,
    );
  }
}
