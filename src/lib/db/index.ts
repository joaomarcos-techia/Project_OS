/**
 * Database access — the ONLY place in the codebase that imports `postgres`.
 *
 * Exports physically-separate Drizzle clients (`getDbPartner()` é o do portal do parceiro, C9):
 *   - `db`      : runtime, user-facing. In C2+ will run with RLS-enforcing role.
 *   - `dbAdmin` : admin path, bypasses RLS in C2+. Importable only from
 *                 scripts/, src/app/(admin)/, and src/app/api/admin/.
 *                 See eslint.config.mjs for the lint-enforced allowlist.
 *
 * Why two physically distinct pools in C1, when both URLs are identical:
 *   The semantic separation locks NOW. In C2 the only change is the URL of
 *   `adminClient` (service-role connection). Zero consumer refactor. If we
 *   had aliased `dbAdmin = db`, every import site would need re-audit when
 *   RLS arrives — and the "harmless alias" framing would have spread.
 *
 * Singleton-against-HMR:
 *   Next.js dev re-evaluates this module on hot reload. Without globalThis
 *   caching we open a new pool every save -> Supabase connection exhaustion
 *   in minutes. Disabled in production to keep Vercel cold-starts clean.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import { env } from '@/lib/env';

import { derivePartnerPassword, partnerLoginUrl } from './partner-credentials';
import { PartnerIdentityError, verifyPartnerConnectionIdentity } from './partner-identity';
import { partnerConnectionRefused, partnerLoginRefused } from './partner-refusal';
import { isPartnerLoginRole } from './partner-role';
import { guardSharedPool } from './partner-scope';
import * as schema from './schema';

if (!env.DATABASE_URL) {
  throw new Error('[db] DATABASE_URL is required. Check .env.local.');
}

// Boot-time guard: NODE_ENV=dev pointing to a prod-like URL is almost always
// a copy-paste mistake. Heuristic is weak (Supabase hosts are random strings)
// but catches the obvious cases; explicit `SUPABASE_PROJECT_ENV=prod` is the
// hard signal — see scripts/_env.ts for prod scripts.
const looksLikeProd = (url: string): boolean => {
  try {
    const hostname = new URL(url).hostname;
    return /(prod|production)/i.test(hostname) || process.env.SUPABASE_PROJECT_ENV === 'prod';
  } catch {
    return false;
  }
};

if (env.NODE_ENV !== 'production' && looksLikeProd(env.DATABASE_URL)) {
  // Diz QUAL das duas condições disparou. Elas têm causas e correções opostas, e a
  // mensagem genérica anterior sugeria as duas coisas erradas para o caso comum:
  // `SUPABASE_PROJECT_ENV=prod` GRUDA na sessão do shell depois de um script de prod
  // (db:backup:prod etc.) e envenena todo comando de dev seguinte no mesmo terminal —
  // com o .env.local intacto e a URL de dev. Mandar "conserte o .env.local" manda
  // procurar no lugar errado; "set NODE_ENV=production" faria escrever em prod DE
  // VERDADE, que é o oposto do que o guard existe para impedir.
  const porEnvVar = process.env.SUPABASE_PROJECT_ENV === 'prod';
  throw new Error(
    '[db] FATAL: NODE_ENV não é production, mas o DATABASE_URL parece de prod. ' +
      'Este guard impede o localhost de escrever em prod por acidente.\n' +
      (porEnvVar
        ? '  CAUSA: SUPABASE_PROJECT_ENV=prod está setada nesta sessão do shell.\n' +
          '  Se você acabou de rodar um script de prod (ex.: db:backup:prod), é resíduo dele.\n' +
          '  CORREÇÃO (PowerShell):  Remove-Item Env:SUPABASE_PROJECT_ENV; Remove-Item Env:DATABASE_URL_PROD\n' +
          '  (bash/zsh):             unset SUPABASE_PROJECT_ENV DATABASE_URL_PROD\n' +
          '  Ou simplesmente abra um terminal novo. O .env.local NÃO é o problema aqui.'
        : '  CAUSA: o hostname do DATABASE_URL contém "prod"/"production".\n' +
          '  CORREÇÃO: aponte o DATABASE_URL do .env.local para o projeto de DEV.') +
      '\n  NÃO use NODE_ENV=production para silenciar isto: aí você escreve em prod de verdade.',
  );
}

// Shared connection options. Defensive timeouts because serverless lambdas
// hibernate, sockets go stale, and Supabase pooler is fronted by AWS — bad
// network conditions appear early in real traffic.
//
// prepare: false  -> Transaction Pooler (port 6543) does NOT support prepared
//                    statements. With prepare:true you get cryptic protocol
//                    errors. Documented Supabase requirement.
const sharedOpts = {
  ssl: 'require' as const,
  prepare: false,
  idle_timeout: 20, // seconds — drop idle sockets fast (lambda cold-restart safety)
  connect_timeout: 10, // seconds — fail fast on bad URL/network
  max_lifetime: 60 * 30, // 30 min — recycle long-lived sockets
  // Fail-fast por STATEMENT. ⚠️ ATENÇÃO ao que isto NÃO faz: `connection.*` são
  // parâmetros de STARTUP da sessão postgres.js. O **Transaction Pooler do
  // Supabase (Supavisor, :6543)** — que é o que os três pools abaixo usam via
  // DATABASE_URL/DATABASE_URL_RUNTIME — NÃO os propaga ao backend. Comprovado:
  // `SHOW statement_timeout` volta `2min`, `SHOW lock_timeout` volta `0`. Ou
  // seja: no runtime pooled este bloco é INERTE. O fail-fast REAL do pool
  // runtime (`qoro_runtime`) vive a nível de ROLE na migration 0071
  // (`ALTER ROLE ... SET`), que o Postgres aplica no login do backend e
  // sobrevive ao `SET LOCAL ROLE authenticated` do withTenant.
  //
  // Mantido mesmo assim como defesa para conexões DIRETAS / Session Pooler
  // (:5432), onde parâmetros de startup VALEM — caso alguém aponte DATABASE_URL
  // para 5432. (Os scripts db:migrate/db:backup abrem clients próprios e não
  // herdam sharedOpts.) 30s é folga enorme p/ OLTP. Ver
  // docs/runbooks/runtime-role-nobypassrls.md §"Timeouts (pooler vs direto)".
  connection: { statement_timeout: 30_000, lock_timeout: 15_000 },
};

/**
 * Uma conexão sustenta o advisory lock do tick e a outra executa TX1/TX3.
 * O worker usa esta mesma constante para não tentar trabalho aninhado quando o
 * pool for reduzido no futuro.
 */
export const DB_WORKER_POOL_SIZE = 2;

// Singleton-safe pool storage on globalThis. ONLY active in non-production.
const globalForDb = globalThis as unknown as {
  __runtimeClient?: ReturnType<typeof postgres>;
  __adminClient?: ReturnType<typeof postgres>;
  __workerClient?: ReturnType<typeof postgres>;
  __partnerPools?: Map<string, PartnerEntry>;
};

// V1.3 (auditoria de segurança) — fail-closed OPT-IN: o pool RUNTIME conecta por
// DATABASE_URL_RUNTIME quando definido (role SEM BYPASSRLS → `withTenant` esquecido
// retorna 0 linhas em vez de vazar). Ausente → DATABASE_URL atual (inalterado).
// dbAdmin/dbWorker (abaixo) permanecem no DATABASE_URL (BYPASSRLS, necessário).
// runtime pool max:6 — mesmo motivo do dbAdmin (2026-07-25): páginas tenant de
// fan-out (`caixa` ~5 leituras concorrentes, `financeiro` ~4) famintavam por conexão
// com max:2 sob pooler lento/cross-region — a mesma classe de "loading infinito" do
// dashboard admin. 6 cabe o fan-out sem serializar. Continua conservador vs o admin
// (8) porque este pool serve TODOS os tenants (mais multiplicação serverless), mas o
// Supavisor (Transaction Pooler) multiplexa, então não pressiona max_connections=60.
// Defesa em profundidade: as páginas de fan-out usam `withQueryDeadline`/`Fallback`
// (query-timeout.ts) para nunca pendurar mesmo se o pool esgotar.
const runtimeClient =
  globalForDb.__runtimeClient ??
  postgres(env.DATABASE_URL_RUNTIME ?? env.DATABASE_URL, { ...sharedOpts, max: 6 });
// dbAdmin pool max:8 — C15 (Platform Admin) tornou o admin path NÃO-esparso: cada
// request do painel faz várias leituras (layout + página com Promise.all). O
// dashboard dispara ~9 queries concorrentes (getDashboard=3, list=3, +3); com max:2
// as DUAS últimas (getStatusBreakdown, list) FAMINTAVAM por conexão e estouravam o
// timeout de 8s da página — "loading infinito"/dados parciais, PROVADO pelo log
// `admin.dash.timeout` (2026-07-25). Não é especulação: é o dado de observabilidade
// que o comentário antigo pedia. max:8 cabe o fan-out sem serializar. Admin é
// super_admin-only (concorrência baixa) e o Supavisor (Transaction Pooler)
// multiplexa em poucas conexões de backend, então não pressiona max_connections=60.
// O worker tem pool próprio (2: lock-holder + trabalho). Mesma URL (service_role
// bypassa RLS).
const adminClient =
  globalForDb.__adminClient ?? postgres(env.DATABASE_URL, { ...sharedOpts, max: 8 });
const workerClient =
  globalForDb.__workerClient ??
  postgres(env.DATABASE_URL, { ...sharedOpts, max: DB_WORKER_POOL_SIZE });

if (env.NODE_ENV !== 'production') {
  globalForDb.__runtimeClient = runtimeClient;
  globalForDb.__adminClient = adminClient;
  globalForDb.__workerClient = workerClient;
}

// Three physically distinct Drizzle instances over three pools:
//   - db        : runtime, user-facing, RLS-enforcing (authenticated role)
//   - dbAdmin   : admin path, BYPASSRLS, MAX:2 (painel faz fan-out concorrente —
//                 ver nota no adminClient; com MAX:1 virava "loading infinito")
//   - dbWorker  : outbox worker hot-loop, BYPASSRLS, MAX:2 (lock + trabalho)
// Pool sizes are intentionally conservative for serverless multiplication.
// Tune up only with hard observability data (C16), not on speculation.
// NOTA HMR: o pool é cacheado em globalThis (singleton anti-HMR). Mudar `max`
// aqui NÃO pega em hot-reload — exige restart completo do `pnpm dev`.
function sharedDatabase(client: typeof runtimeClient, pool: 'db' | 'dbAdmin' | 'dbWorker') {
  return guardSharedPool(drizzle(guardSharedPool(client, pool), { schema }), pool);
}

export const db = sharedDatabase(runtimeClient, 'db');
export const dbAdmin = sharedDatabase(adminClient, 'dbAdmin');
export const dbWorker = sharedDatabase(workerClient, 'dbWorker');

/**
 * Conexão do PORTAL DO PARCEIRO (C9): UM LOGIN DE BANCO POR CONTA (migration 0178). Cada conta conecta
 * como o seu `qoro_p_<hex>` (membro de `qoro_partner`; sem BYPASSRLS, sem SELECT em tabela alguma, só
 * EXECUTE em `partner_api.*`). O banco sabe quem é a conta pela conexão, não por parâmetro.
 *
 * SEM FALLBACK. `DATABASE_URL_PARTNER` ou `PARTNER_LOGIN_SECRET` ausentes, login fora do formato ou
 * identidade divergente NÃO caem em `DATABASE_URL_RUNTIME` nem em `DATABASE_URL` (que leem muito mais do
 * que o portal precisa): lança `PartnerPoolUnavailableError` e o chamador falha fechado. Criado sob
 * demanda, para que um app sem as variáveis nem abra a conexão.
 *
 * CUSTO. O login tem CONNECTION LIMIT 2: cada conta usa `max: 1` e fecha a conexão ociosa em segundos;
 * a quantidade de contas com cliente aberto ao mesmo tempo é limitada (`PARTNER_MAX_CLIENTS`), e a mais
 * antiga sem uso é encerrada para abrir outra.
 */
export class PartnerPoolUnavailableError extends Error {
  constructor(message?: string) {
    super(
      message ??
        '[db] DATABASE_URL_PARTNER não configurada: o portal do parceiro não tem pool dedicado.',
    );
    this.name = 'PartnerPoolUnavailableError';
  }
}

/** Um cliente por conta, no máximo uma conexão; o Postgres do login só aceita 2. */
const PARTNER_POOL_SIZE = 1;
/** Fecha a conexão ociosa do parceiro cedo: muitas contas, poucas conexões abertas. */
const PARTNER_IDLE_SECONDS = 5;
/** Contas com cliente aberto ao mesmo tempo neste processo. */
export const PARTNER_MAX_CLIENTS = 25;
/** Depois de uma falha passageira, a conta não tenta conectar de novo por este tempo (neste processo). */
export const PARTNER_REFUSAL_MS = 60_000;
/** Os limites do login valem também como parâmetro de partida (conexão direta); o pooler os ignora. */
const PARTNER_CONNECTION = { statement_timeout: 5_000, lock_timeout: 2_000 };

type PartnerDb = ReturnType<typeof drizzle<typeof schema>>;
type PartnerEntry = {
  client: ReturnType<typeof postgres>;
  userId: string;
  db: Promise<PartnerDb>;
};
const partnerPools: Map<string, PartnerEntry> = (globalForDb.__partnerPools ??= new Map());
if (env.NODE_ENV === 'production') delete globalForDb.__partnerPools;

async function closePartnerEntry(login: string, entry: PartnerEntry): Promise<void> {
  if (partnerPools.get(login) === entry) partnerPools.delete(login);
  await entry.client.end({ timeout: 1 }).catch(() => undefined);
}

/** Login e concessão → instante até o qual não se tenta conectar (`Infinity`: recusa definitiva). */
const partnerRefusals = new Map<string, number>();
const refusalKey = (login: string, grant: string) => `${login}/${grant}`;

/**
 * Fecha o cliente da conta e suspende novas tentativas. Falha passageira: por `PARTNER_REFUSAL_MS`. Login
 * recusado em definitivo (`partnerLoginRefused` em `cause`): não tenta mais ENQUANTO a concessão for a
 * mesma. A concessão vem de `app_metadata` e muda a cada aceite, então um aceite novo libera todas as
 * instâncias sem aviso entre elas, e a recusa vale mesmo que a marca antiga fique na conta (API do Auth e
 * SQL recusando a limpeza). Cada tentativa recusada custa ao pooler uma busca de segredo e tentativas no
 * backend, e o excesso aciona o bloqueio dele.
 */
export function refuseDbPartner(login: string, grant = '', cause?: unknown): void {
  const now = Date.now();
  for (const [key, until] of partnerRefusals) if (until <= now) partnerRefusals.delete(key);
  const key = refusalKey(login, grant);
  const until = partnerLoginRefused(cause) ? Number.POSITIVE_INFINITY : now + PARTNER_REFUSAL_MS;
  // Uma falha passageira atrasada não encurta uma recusa definitiva já registrada.
  partnerRefusals.set(key, Math.max(until, partnerRefusals.get(key) ?? 0));
  const entry = partnerPools.get(login);
  if (entry) void closePartnerEntry(login, entry);
}

/** O login acabou de ser (re)ligado pelo provisionamento: as recusas anteriores não valem mais. */
export function allowDbPartner(login: string): void {
  for (const key of partnerRefusals.keys()) {
    if (key.startsWith(refusalKey(login, ''))) partnerRefusals.delete(key);
  }
}

/**
 * Devolve a conexão do login da conta SÓ depois de o banco confirmar quem é (`verifyPartnerConnectionIdentity`:
 * o login esperado, membro do grupo, sem privilégio, limites na faixa e `partner_api.identidade()` igual à
 * conta autenticada). Falha de identidade ou conexão recusada fecha o cliente e lança
 * `PartnerPoolUnavailableError`; o chamador falha fechado e nunca cai em `db`/`dbAdmin`.
 */
export function getDbPartner(login: string, userId: string, grant = ''): Promise<PartnerDb> {
  const template = env.DATABASE_URL_PARTNER;
  const secret = env.PARTNER_LOGIN_SECRET;
  if (!template || !secret) return Promise.reject(new PartnerPoolUnavailableError());
  if (!isPartnerLoginRole(login)) {
    return Promise.reject(
      new PartnerPoolUnavailableError('[db] login de parceiro fora do formato'),
    );
  }
  const refusedUntil = partnerRefusals.get(refusalKey(login, grant)) ?? 0;
  if (refusedUntil > Date.now()) {
    return Promise.reject(
      new PartnerPoolUnavailableError(
        refusedUntil === Number.POSITIVE_INFINITY
          ? '[db] login de parceiro recusado em definitivo'
          : '[db] login de parceiro recusado há pouco',
      ),
    );
  }
  const cached = partnerPools.get(login);
  if (cached && cached.userId === userId) {
    partnerPools.delete(login); // reinsere: mais recente por último
    partnerPools.set(login, cached);
    return cached.db;
  }
  if (cached) void closePartnerEntry(login, cached);
  while (partnerPools.size >= PARTNER_MAX_CLIENTS) {
    const oldest = partnerPools.entries().next().value;
    if (!oldest) break;
    void closePartnerEntry(oldest[0], oldest[1]);
  }
  let url: string;
  try {
    url = partnerLoginUrl(template, login, derivePartnerPassword(secret, login));
  } catch {
    return Promise.reject(
      new PartnerPoolUnavailableError('[db] credencial do parceiro não derivável'),
    );
  }
  const client = postgres(url, {
    ...sharedOpts,
    max: PARTNER_POOL_SIZE,
    idle_timeout: PARTNER_IDLE_SECONDS,
    connection: PARTNER_CONNECTION,
    // Sem a busca de tipos na abertura (postgres.js 3.4.5): se a conexão cair durante ela, o driver
    // reconecta sem espera e para sempre, e a consulta nunca responde. É o que o pooler faz ao recusar um
    // login sem LOGIN. `partner_api.*` não devolve colunas de array, o único uso dessa busca.
    fetch_types: false,
  });
  const instance = drizzle(client, { schema });
  const entry: PartnerEntry = {
    client,
    userId,
    db: verifyPartnerConnectionIdentity((query) => instance.execute(query), login, userId).then(
      () => instance,
      async (error: unknown) => {
        // Não guarda uma conexão de identidade errada: a próxima chamada tenta de novo do zero.
        await closePartnerEntry(login, entry);
        if (error instanceof PartnerIdentityError) {
          throw new PartnerPoolUnavailableError(`[db] ${error.message}`);
        }
        if (!partnerConnectionRefused(error)) throw error;
        refuseDbPartner(login, grant, error);
        throw new PartnerPoolUnavailableError('[db] conexão do parceiro recusada');
      },
    ),
  };
  partnerPools.set(login, entry);
  return entry.db;
}

export type Db = typeof db;
export type DbAdmin = typeof dbAdmin;
export type DbWorker = typeof dbWorker;

/**
 * Type of the transaction handle exposed by `db.transaction(async (tx) => ...)`
 * and `dbAdmin.transaction(async (tx) => ...)`. Used in helper signatures
 * across C4+ (publishEvent, logAudit, handler ctx, etc.) so call sites can
 * pass tx around without re-deriving the type at every import.
 */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
