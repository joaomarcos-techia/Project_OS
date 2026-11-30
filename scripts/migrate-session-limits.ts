/**
 * Migrador guardado com LIMITES DE SESSÃO — o mesmo código do `drizzle-kit migrate`
 * (`drizzle-orm/postgres-js/migrator`: mesma pasta, mesmo ledger `drizzle.__drizzle_migrations`,
 * todas as pendentes numa transação só), numa conexão única cujos limites valem só para ela.
 *
 * Por que não a CLI: o `drizzle-kit migrate` abre conexão própria sem `lock_timeout`, e o pooler de
 * SESSÃO do Supabase ignora parâmetros de inicialização na URL (medido em 12/11: `lock_timeout`
 * ficava 0). Na Production, a 0171 pega SHARE ROW EXCLUSIVE em `audit_events` no CREATE TRIGGER;
 * sem limite, uma transação longa aberta deixaria o migrador esperando indefinidamente E todas as
 * gravações da trilha enfileiradas atrás dele.
 *
 * O que este módulo garante:
 *  - os limites entram por `set_config(..., false)` NA PRÓPRIA CONEXÃO (nada global: nem role, nem
 *    banco), são lidos de volta e conferidos (fail-closed se o pooler os ignorar) e saem com `RESET`
 *    no fim, com ou sem falha, antes de a conexão voltar ao pooler;
 *  - `lock_timeout` < `statement_timeout` < `transaction_timeout` (quando o servidor tem, PG ≥ 17);
 *  - conexão com `prepare: false` (conferido): os blocos entre breakpoints podem ter vários comandos;
 *  - sem retry automático: uma falha devolve o erro com o código do Postgres e quem chamou decide;
 *  - a transação do migrador é única: lock negado ou tempo estourado desfaz TODAS as pendentes.
 *
 * Usado por `scripts/db-migrate-prod.ts` (Production) e `scripts/db-migrate-dev-limited.ts` (DEV);
 * ensaiado no cluster descartável por `scripts/security/migrate-session-limits-db.ts`.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { Sql } from 'postgres';

export interface SessionLimits {
  /** Espera máxima por um lock (ex.: a SHARE ROW EXCLUSIVE da 0171 em `audit_events`). */
  lockTimeout: string;
  /** Duração máxima de cada instrução. */
  statementTimeout: string;
  /** Sessão parada no meio da transação (cliente travado) é encerrada pelo servidor. */
  idleInTransactionTimeout: string;
  /** Teto da transação inteira (PG ≥ 17). Ignorado, com aviso, em servidor mais antigo. */
  transactionTimeout: string;
  /** Identifica o migrador em `pg_stat_activity` (pré-voo e observação). */
  applicationName: string;
}

/**
 * Production (release TISS 0169–0172), medidos em 30/11/2026:
 *  - DEV: 0169+0170 em 6,6 s e 0171+0172 em 7,5 s pelo pooler de sessão, sem espera por lock;
 *  - Production (só leitura): PG 17.6; `audit_events` com 112 gravações em 14 dias (máx. 8/min);
 *    nenhuma transação aberta há mais de 30 s;
 *  - runtime (`qoro_runtime`, 0071): `lock_timeout` 15 s e `statement_timeout` 30 s.
 * `lock_timeout` de 3 s: uma gravação da trilha que chegue enquanto o migrador espera fica no máximo
 * ~3 s na fila (bem abaixo dos 15 s do runtime) e o migrador desiste sem aplicar nada.
 * `statement_timeout` de 60 s: 8× a maior medida do lote inteiro. `transaction_timeout` de 120 s:
 * teto do lote (≈14 s medidos), acima de uma instrução e abaixo de qualquer janela de manutenção.
 */
export const PRODUCTION_MIGRATION_LIMITS: SessionLimits = {
  lockTimeout: '3s',
  statementTimeout: '60s',
  idleInTransactionTimeout: '30s',
  transactionTimeout: '120s',
  applicationName: 'qoro-migrate-prod',
};

/** DEV: os limites usados desde a 0153 (`docs/convenios/aplicacao-0153.md`), agora com o teto da transação. */
export const DEV_MIGRATION_LIMITS: SessionLimits = {
  lockTimeout: '2s',
  statementTimeout: '60s',
  idleInTransactionTimeout: '30s',
  transactionTimeout: '180s',
  applicationName: 'qoro-migrate-dev-limited',
};

const UNIT_MS: Record<string, number> = { ms: 1, s: 1_000, min: 60_000 };

/** `'3s'` → 3000. Só `ms`, `s` e `min`, inteiro positivo: nada de `0` (sem limite) nem unidade ambígua. */
export function durationMs(value: string): number {
  const m = /^(\d+)(ms|s|min)$/u.exec(value.trim());
  if (!m) throw new Error(`duração inválida: ${JSON.stringify(value)} (use <n>ms, <n>s ou <n>min)`);
  const ms = Number(m[1]) * UNIT_MS[m[2]!]!;
  if (ms <= 0) throw new Error(`duração precisa ser positiva: ${value}`);
  return ms;
}

/** Recusa (lança) combinação incoerente ou fora das faixas aceitas para um migrador. */
export function assertSessionLimits(limits: SessionLimits): void {
  const lock = durationMs(limits.lockTimeout);
  const statement = durationMs(limits.statementTimeout);
  const idle = durationMs(limits.idleInTransactionTimeout);
  const tx = durationMs(limits.transactionTimeout);
  if (lock < 500 || lock > 15_000) {
    throw new Error(`lock_timeout fora de 500 ms–15 s: ${limits.lockTimeout}`);
  }
  if (statement <= lock) {
    throw new Error('statement_timeout precisa ser maior que lock_timeout');
  }
  if (statement > 10 * 60_000) throw new Error('statement_timeout acima de 10 min');
  if (tx < statement) {
    throw new Error('transaction_timeout precisa ser maior ou igual a statement_timeout');
  }
  if (idle < 5_000 || idle > tx) {
    throw new Error('idle_in_transaction_session_timeout fora de 5 s–transaction_timeout');
  }
  if (!/^[a-z0-9-]{3,63}$/u.test(limits.applicationName)) {
    throw new Error('application_name inválido');
  }
}

/** O que o servidor efetivamente devolveu: tem de bater com o pedido (normalizado pelo Postgres). */
export function settingMatches(requested: string, shown: string): boolean {
  try {
    return durationMs(requested) === durationMs(shown);
  } catch {
    return false;
  }
}

/** Códigos que significam "desistiu antes de aplicar" (a transação única foi desfeita inteira). */
const ABORT_CODES: Record<string, string> = {
  '55P03': 'lock_not_available (lock_timeout)',
  '57014': 'query_canceled (statement_timeout)',
  '25P03': 'idle_in_transaction_session_timeout',
  '25P04': 'transaction_timeout',
};

export function describeMigrationFailure(error: unknown): {
  code: string | null;
  reason: string;
  timeout: boolean;
} {
  // O Drizzle (0.45) embrulha o erro do driver ("Failed query: …") e guarda o do Postgres em `cause`: o código do
  // Postgres (55P03 etc.) está no fim da cadeia. O ensaio no CI mostrou isso no lock negado da 0171.
  const chain: unknown[] = [];
  for (let e: unknown = error; e && chain.length < 6; e = (e as { cause?: unknown }).cause) chain.push(e);
  const withCode = chain.find(
    (e): e is { code: string } =>
      typeof e === 'object' && e !== null && 'code' in e && typeof (e as { code: unknown }).code === 'string',
  );
  const code = withCode?.code ?? null;
  const messages = chain.map((e) => (e instanceof Error ? e.message : String(e)));
  if (code && ABORT_CODES[code]) return { code, reason: ABORT_CODES[code]!, timeout: true };
  // Sessão encerrada pelo servidor (idle/transaction timeout) chega ao cliente como conexão fechada.
  if (messages.some((m) => /terminating connection due to (idle-in-transaction|transaction) timeout/iu.test(m))) {
    return { code, reason: 'sessão encerrada pelo teto de tempo', timeout: true };
  }
  return { code, reason: (messages.at(-1) ?? '').slice(0, 300), timeout: false };
}

export interface AppliedLimits {
  lockTimeout: string;
  statementTimeout: string;
  idleInTransactionTimeout: string;
  transactionTimeout: string | null;
  serverVersionNum: number;
}

/**
 * Aplica as pendentes de `folder` com os limites na sessão de `sql` (precisa ser `max: 1`, pooler
 * de SESSÃO ou conexão direta — nunca o pooler de transação, onde `SET` vaza). Devolve os limites
 * efetivos e a duração. Lança o erro original do Postgres em caso de falha, depois do `RESET`.
 */
export async function migrateWithSessionLimits(
  sql: Sql,
  folder: string,
  limits: SessionLimits,
  onLimits?: (applied: AppliedLimits) => void,
): Promise<{ applied: AppliedLimits; elapsedMs: number }> {
  assertSessionLimits(limits);
  // Blocos de migration podem ter mais de um comando: com prepared statement (protocolo estendido) o Postgres recusa
  // 'cannot insert multiple commands'. O db:migrate:prod e o dev-limited conectam com `prepare: false`; recusa o resto.
  if ((sql as unknown as { options?: { prepare?: boolean } }).options?.prepare !== false) {
    throw new Error('conexão do migrador precisa de prepare: false (blocos com vários comandos)');
  }
  const [version] = await sql<{ v: number }[]>`
    select current_setting('server_version_num')::int v`;
  const serverVersionNum = version?.v ?? 0;
  const hasTransactionTimeout = serverVersionNum >= 170000;
  const settings: [string, string][] = [
    ['lock_timeout', limits.lockTimeout],
    ['statement_timeout', limits.statementTimeout],
    ['idle_in_transaction_session_timeout', limits.idleInTransactionTimeout],
    ['application_name', limits.applicationName],
  ];
  if (hasTransactionTimeout) settings.push(['transaction_timeout', limits.transactionTimeout]);

  const reset = async () => {
    for (const [name] of settings) await sql.unsafe(`RESET ${name}`).catch(() => undefined);
  };
  try {
    for (const [name, value] of settings) {
      await sql`select set_config(${name}, ${value}, false)`;
    }
    const [shown] = await sql<
      { lt: string; st: string; it: string; tt: string | null; app: string }[]
    >`select current_setting('lock_timeout') lt,
             current_setting('statement_timeout') st,
             current_setting('idle_in_transaction_session_timeout') it,
             current_setting('transaction_timeout', true) tt,
             current_setting('application_name') app`;
    const applied: AppliedLimits = {
      lockTimeout: shown?.lt ?? '',
      statementTimeout: shown?.st ?? '',
      idleInTransactionTimeout: shown?.it ?? '',
      transactionTimeout: hasTransactionTimeout ? (shown?.tt ?? '') : null,
      serverVersionNum,
    };
    const ok =
      settingMatches(limits.lockTimeout, applied.lockTimeout) &&
      settingMatches(limits.statementTimeout, applied.statementTimeout) &&
      settingMatches(limits.idleInTransactionTimeout, applied.idleInTransactionTimeout) &&
      (!hasTransactionTimeout ||
        settingMatches(limits.transactionTimeout, applied.transactionTimeout ?? '')) &&
      shown?.app === limits.applicationName;
    if (!ok) {
      throw new Error(
        `limites de sessão não entraram (pooler de transação?): ${JSON.stringify(applied)}`,
      );
    }
    onLimits?.(applied);
    const started = performance.now();
    await migrate(drizzle(sql), { migrationsFolder: folder });
    return { applied, elapsedMs: Math.round(performance.now() - started) };
  } finally {
    // Devolve a conexão sem estado de sessão (mesmo se a migração falhou). Se o servidor encerrou a
    // sessão (teto de tempo), não há estado a limpar e o RESET falha em silêncio.
    await reset();
  }
}
