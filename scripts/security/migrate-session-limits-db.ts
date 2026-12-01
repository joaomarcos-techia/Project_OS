/**
 * Ensaio do migrador da Production com LIMITES DE SESSÃO (`scripts/migrate-session-limits.ts`) em Postgres
 * DESCARTÁVEL: o banco começa como a Production está hoje (0000–0168 aplicadas, ledger do Drizzle com 169 linhas) e
 * recebe o release TISS 0169–0174 pelo MESMO caminho do `db:migrate:prod`, com `PRODUCTION_MIGRATION_LIMITS` (0173 = S6-A,
 * documento do usuário; 0174 = data da resposta ao recurso de glosa, ambas de 30/11 à noite).
 *
 *   1. ponto de partida: ledger 169 linhas (última 0168) e o Drizzle veria exatamente 0169–0174 pendentes;
 *   2. CONTRAPROVA (o risco que motivou a mudança): uma transação aberta com gravação em `audit_events` e um pedido
 *      de SHARE ROW EXCLUSIVE SEM `lock_timeout` (o que o CREATE TRIGGER da 0171 pede pela CLI antiga): a gravação
 *      seguinte da aplicação (com o `lock_timeout` de 15 s do runtime) fica presa na fila enquanto ele esperar;
 *   3. LOCK NEGADO com os limites da Production: o migrador desiste em ~3 s com 55P03; a gravação enfileirada atrás
 *      dele espera no máximo esse tempo e PASSA; nada aplicado (ledger 169, tabelas da 0169/0170/0173 ausentes,
 *      barreira da 0171 e gatilho da 0174 ausentes: a falha parcial foi desfeita inteira); a conexão volta sem
 *      `lock_timeout` nem nome;
 *   4. RECUPERAÇÃO: sem a transação longa, a mesma chamada aplica 0169–0174 numa transação (ledger 175, hashes do
 *      journal), e a conexão volta limpa;
 *   5. PÓS-VOO: as duas trilhas (clínica e plataforma) conferidas pelo verificador único `append-only-barrier.ts`;
 *      `audit_events` aceita gravação comum depois do release (lock da 0171 liberado);
 *   6. NOVA EXECUÇÃO não aplica nada (ledger continua em 175);
 *   7. TRAVA DAS SPECS DE PRODUCTION (`guardProtectedTrails`) no banco com as barreiras instaladas: DELETE, UPDATE,
 *      TRUNCATE, ALTER/DROP, modo réplica, exclusão de clínica (cascata), INSERT forjado, savepoint, transação e bloco
 *      DO são recusados no cliente, antes de ir ao banco; sem a trava, o próprio banco ainda recusa (TRUNCATE barrado
 *      pelo gatilho até para o dono, também em modo réplica) — duas camadas, e a trilha intacta.
 *
 *   SECURITY_PG_BIN="$(pg_config --bindir)" PORT=55653 NODE_OPTIONS=--conditions=react-server \
 *     npx tsx scripts/security/migrate-session-limits-db.ts
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  CLINIC_AUDIT_BARRIER,
  inspectAppendOnlyBarrier,
  PLATFORM_AUDIT_BARRIER,
  type CatalogQuery,
} from '../../src/lib/db/append-only-barrier';
import { ProtectedTrailMutationError, guardProtectedTrails } from '../../src/lib/db/protected-trail-guard';
import {
  PRODUCTION_MIGRATION_LIMITS,
  describeMigrationFailure,
  durationMs,
  migrateWithSessionLimits,
} from '../migrate-session-limits';
import { connectScratch, readMigrations, startScratchSchema } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55653);
const FOLDER = path.resolve('drizzle/migrations');
const RELEASE_FROM = 169;
const RELEASE_LAST = 174;
const LOCK_MS = durationMs(PRODUCTION_MIGRATION_LIMITS.lockTimeout);

const pass = (n: number, msg: string) => console.log(`PASS ${n}: ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
}
const sourceJournal = JSON.parse(readFileSync(path.join(FOLDER, 'meta/_journal.json'), 'utf8')) as {
  entries: JournalEntry[];
};
const journal = sourceJournal.entries;
const before = journal.filter((e) => e.idx < RELEASE_FROM);
const release = journal.filter((e) => e.idx >= RELEASE_FROM && e.idx <= RELEASE_LAST);
assert.deepEqual(
  release.map((e) => e.tag),
  [
    '0169_hi_historical_coverages',
    '0170_auth_password_history',
    '0171_audit_trails_append_only',
    '0172_super_admin_actions_append_only',
    '0173_user_identity_documents',
    '0174_hi_gloss_appeal_answer_date',
  ],
  'o release ensaiado é exatamente 0169–0174',
);
const RELEASE_TO = RELEASE_FROM + release.length; // linhas do ledger depois do release
// Rehearse only the TISS 0169–0174 package; later SaaS migrations have their own proof.
const rehearsalFolder = mkdtempSync(path.join(os.tmpdir(), 'qoro-tiss-migration-'));
mkdirSync(path.join(rehearsalFolder, 'meta'));
const rehearsalJournal = { ...sourceJournal, entries: [...before, ...release] };
writeFileSync(path.join(rehearsalFolder, 'meta/_journal.json'), JSON.stringify(rehearsalJournal));
for (const entry of rehearsalJournal.entries) {
  copyFileSync(path.join(FOLDER, `${entry.tag}.sql`), path.join(rehearsalFolder, `${entry.tag}.sql`));
}
const fileHash = (tag: string) =>
  createHash('sha256')
    .update(readFileSync(path.join(FOLDER, `${tag}.sql`)).toString())
    .digest('hex');

const all = await readMigrations();
const cluster = await startScratchSchema({
  port: PORT,
  maxConnections: 4,
  migrations: all.filter((m) => Number(m.file.slice(0, 4)) < RELEASE_FROM),
});
const { sql, url } = cluster;
const holder = connectScratch(url, 1); // a transação longa (gravação aberta na trilha)
const writer = connectScratch(url, 1); // a próxima gravação da aplicação
const ddl = connectScratch(url, 1); // o pedido de lock SEM limite (contraprova)
const migrator = connectScratch(url, 1, { prepare: false }); // a conexão única do db:migrate:prod, como lá

try {
  // ── 1. ponto de partida = Production hoje ─────────────────────────────────────────────────────────
  await sql`create schema if not exists drizzle`;
  await sql`create table if not exists drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`;
  for (const e of before) {
    await sql`insert into drizzle.__drizzle_migrations (hash, created_at) values (${fileHash(e.tag)}, ${e.when})`;
  }
  const ledger = async () => {
    const [r] = await sql<{ n: number; last: string }[]>`
      select count(*)::int n, max(created_at)::text last from drizzle.__drizzle_migrations`;
    return r!;
  };
  const start = await ledger();
  assert.equal(start.n, 169);
  assert.equal(start.last, String(before.at(-1)!.when));
  const pendingByDrizzle = rehearsalJournal.entries.filter((e) => e.when > Number(start.last)).map((e) => e.tag);
  assert.deepEqual(pendingByDrizzle, release.map((e) => e.tag));
  pass(1, `ledger 169 (última ${before.at(-1)!.tag}); o Drizzle veria pendentes ${pendingByDrizzle.join(', ')}`);

  const q: CatalogQuery = async (text, params) => (await sql.unsafe(text, params as never[])) as never;
  const releaseObjects = async () => {
    const [r] = await sql<{ cov: string | null; pwd: string | null; uid: string | null; ans: boolean }[]>`
      select to_regclass('public.hi_historical_coverages')::text cov, to_regclass('public.auth_password_history')::text pwd,
             to_regclass('public.user_identity_documents')::text uid,
             exists (select 1 from pg_trigger where tgname = 'hi_gloss_appeals_answer_date_guard') ans`;
    const clinic = await inspectAppendOnlyBarrier(q, CLINIC_AUDIT_BARRIER, new Date());
    const platform = await inspectAppendOnlyBarrier(q, PLATFORM_AUDIT_BARRIER, new Date());
    return { cov: r!.cov, pwd: r!.pwd, uid: r!.uid, ans: r!.ans, clinic, platform };
  };
  const sessionState = async (conn: typeof migrator) => {
    const [r] = await conn<{ lt: string; st: string; tt: string; app: string }[]>`
      select current_setting('lock_timeout') lt, current_setting('statement_timeout') st,
             current_setting('transaction_timeout', true) tt, current_setting('application_name') app`;
    return r!;
  };

  // Transação longa: uma gravação aberta na trilha da clínica (ROW EXCLUSIVE, o lock de um INSERT), sem commit.
  let releaseHolder!: () => void;
  const holderDone = holder.begin(async (tx) => {
    await tx`lock table public.audit_events in row exclusive mode`;
    await new Promise<void>((r) => (releaseHolder = r));
  });
  // Se uma prova falhar com a transação aberta, o `finally` fecha a conexão: a rejeição não pode esconder o erro real.
  holderDone.catch(() => undefined);
  await sleep(200);

  /** A próxima gravação da aplicação, com os limites do runtime (0071): espera e resultado. */
  const appWrite = async () => {
    const t0 = performance.now();
    try {
      await writer.begin(async (tx) => {
        await tx`set local lock_timeout = '15s'`;
        await tx`lock table public.audit_events in row exclusive mode`;
      });
      return { ok: true as const, waitedMs: Math.round(performance.now() - t0) };
    } catch (error) {
      return { ok: false as const, waitedMs: Math.round(performance.now() - t0), error: String(error) };
    }
  };
  const waitUntilLockWait = async (app: string) => {
    for (let i = 0; i < 100; i += 1) {
      const [r] = await sql<{ n: number }[]>`
        select count(*)::int n from pg_stat_activity where application_name = ${app} and wait_event_type = 'Lock'`;
      if ((r?.n ?? 0) > 0) return;
      await sleep(50);
    }
    throw new Error(`${app} não chegou a esperar lock`);
  };

  // ── 2. contraprova: pedido de lock sem limite enfileira a aplicação ─────────────────────────────────
  await ddl`select set_config('application_name', 'contraprova-sem-limite', false)`;
  const [ddlPid] = await ddl<{ pid: number }[]>`select pg_backend_pid() pid`;
  const unbounded = ddl
    .begin(async (tx) => {
      await tx`lock table public.audit_events in share row exclusive mode`;
    })
    .then(
      () => 'concedido',
      (e: unknown) => describeMigrationFailure(e).code ?? 'erro',
    );
  await waitUntilLockWait('contraprova-sem-limite');
  const queued = appWrite();
  await sleep(LOCK_MS + 2_000);
  const [stillWaiting] = await sql<{ n: number }[]>`
    select count(*)::int n from pg_stat_activity
     where wait_event_type = 'Lock' and pid <> ${ddlPid!.pid} and query ilike '%row exclusive%'`;
  assert.ok((stillWaiting?.n ?? 0) >= 1, 'a gravação da aplicação deveria estar presa atrás do pedido sem limite');
  await sql`select pg_cancel_backend(${ddlPid!.pid})`;
  const freed = await queued;
  assert.equal(await unbounded, '57014', 'o pedido sem limite só sai cancelado à mão');
  assert.ok(freed.ok && freed.waitedMs >= LOCK_MS + 1_500, JSON.stringify(freed));
  pass(
    2,
    `contraprova: sem lock_timeout, a gravação da aplicação ficou ${freed.waitedMs} ms presa atrás do pedido de DDL até ele ser cancelado à mão`,
  );

  // ── 3. lock negado com os limites da Production ─────────────────────────────────────────────────────
  const t0 = performance.now();
  const attempt = migrateWithSessionLimits(migrator, rehearsalFolder, PRODUCTION_MIGRATION_LIMITS).then(
    () => ({ ok: true as const }),
    (error: unknown) => ({ ok: false as const, failure: describeMigrationFailure(error) }),
  );
  // Se o migrador terminar sem chegar a esperar o lock, a prova falha com o motivo dele (não com um prazo genérico).
  await Promise.race([
    waitUntilLockWait(PRODUCTION_MIGRATION_LIMITS.applicationName),
    attempt.then((o) => {
      throw new Error(`o migrador terminou antes de esperar o lock da 0171: ${JSON.stringify(o)}`);
    }),
  ]);
  const behind = appWrite();
  const outcome = await attempt;
  const migratorMs = Math.round(performance.now() - t0);
  const behindResult = await behind;
  assert.equal(outcome.ok, false, 'com a transação longa aberta o migrador não pode aplicar');
  assert.ok(!outcome.ok && outcome.failure.code === '55P03' && outcome.failure.timeout, JSON.stringify(outcome));
  assert.ok(behindResult.ok, `a gravação enfileirada falhou: ${JSON.stringify(behindResult)}`);
  assert.ok(behindResult.waitedMs <= LOCK_MS + 1_000, `fila maior que o lock_timeout: ${behindResult.waitedMs} ms`);
  const afterAbort = await ledger();
  const objectsAfterAbort = await releaseObjects();
  assert.equal(afterAbort.n, 169);
  assert.equal(objectsAfterAbort.cov, null, '0169 ficou pela metade');
  assert.equal(objectsAfterAbort.pwd, null, '0170 ficou pela metade');
  assert.equal(objectsAfterAbort.clinic.installed, false, 'barreira da 0171 ficou pela metade');
  assert.equal(objectsAfterAbort.platform.installed, false, 'barreira da 0172 ficou pela metade');
  assert.equal(objectsAfterAbort.uid, null, '0173 ficou pela metade');
  assert.equal(objectsAfterAbort.ans, false, '0174 ficou pela metade');
  const cleanAfterAbort = await sessionState(migrator);
  assert.equal(cleanAfterAbort.lt, '0');
  assert.notEqual(cleanAfterAbort.app, PRODUCTION_MIGRATION_LIMITS.applicationName);
  pass(
    3,
    `lock negado: 55P03 em ${migratorMs} ms; a gravação atrás dele esperou ${behindResult.waitedMs} ms e passou; ` +
      `ledger 169, 0169–0174 ausentes (falha parcial desfeita); conexão sem lock_timeout nem nome`,
  );

  // ── 4. recuperação: sem a transação longa, a mesma chamada aplica ───────────────────────────────────
  releaseHolder();
  await holderDone;
  const applied = await migrateWithSessionLimits(migrator, rehearsalFolder, PRODUCTION_MIGRATION_LIMITS);
  const end = await ledger();
  assert.equal(end.n, RELEASE_TO);
  assert.equal(end.last, String(release.at(-1)!.when));
  const rows = await sql<{ hash: string; created_at: string }[]>`
    select hash, created_at::text from drizzle.__drizzle_migrations order by created_at desc limit ${release.length}`;
  for (const e of release) {
    assert.ok(
      rows.some((r) => r.created_at === String(e.when) && r.hash === fileHash(e.tag)),
      `${e.tag} sem a linha/hash esperados`,
    );
  }
  assert.equal(applied.applied.lockTimeout, '3s');
  // A Production é PG 17.6 (lido em 30/11): lá o teto da transação existe. Em cluster mais antigo, fica registrado como n/d.
  if (applied.applied.serverVersionNum >= 170000) assert.equal(applied.applied.transactionTimeout, '2min');
  else console.log(`aviso: Postgres ${applied.applied.serverVersionNum} sem transaction_timeout`);
  const cleanAfterApply = await sessionState(migrator);
  assert.equal(cleanAfterApply.lt, '0');
  assert.equal(cleanAfterApply.tt ?? '0', '0');
  pass(
    4,
    `recuperação: 0169–0174 numa transação em ${applied.elapsedMs} ms (limites ${JSON.stringify(applied.applied)}); ` +
      `ledger ${RELEASE_TO} com os hashes do journal; conexão limpa`,
  );

  // ── 5. pós-voo ──────────────────────────────────────────────────────────────────────────────────────
  const post = await releaseObjects();
  assert.ok(post.cov && post.pwd && post.uid && post.ans, 'objetos da 0169/0170/0173/0174 ausentes');
  assert.ok(post.clinic.installed && post.clinic.ok, JSON.stringify(post.clinic.findings));
  assert.ok(post.platform.installed && post.platform.ok, JSON.stringify(post.platform.findings));
  const write = await appWrite();
  assert.ok(write.ok && write.waitedMs < 1_000, JSON.stringify(write));
  pass(
    5,
    `pós-voo: verificador único ok na clínica (${post.clinic.relationsChecked} relações) e na plataforma ` +
      `(${post.platform.relationsChecked}); gravação na trilha sem espera (${write.waitedMs} ms)`,
  );

  // ── 6. nova execução não aplica nada ────────────────────────────────────────────────────────────────
  await migrateWithSessionLimits(migrator, rehearsalFolder, PRODUCTION_MIGRATION_LIMITS);
  assert.equal((await ledger()).n, RELEASE_TO);
  pass(6, `nova execução: nada pendente, ledger continua em ${RELEASE_TO}`);

  // ── 7. trava das specs de Production, no banco com as barreiras ────────────────────────────────────
  const raw = connectScratch(url, 1);
  try {
    const guarded = guardProtectedTrails(raw);
    const attempts: [string, () => Promise<unknown>][] = [
      ['delete', () => guarded`delete from public.audit_events where false`],
      ['update', () => guarded.unsafe('update public.hi_account_events set id = id where false')],
      ['truncate (transação)', () => guarded.begin((tx) => tx`truncate public.super_admin_actions`)],
      ['alter', () => guarded.unsafe('alter table public.audit_events disable trigger all')],
      ['drop trigger', () => guarded.unsafe('drop trigger if exists x on public.hi_account_events')],
      ['modo réplica', () => guarded.unsafe("set session_replication_role = 'replica'")],
      ['exclusão de clínica (cascata)', () => guarded`delete from public.clinics where false`],
      ['insert forjado', () => guarded.unsafe('insert into public.super_admin_actions default values')],
      [
        'savepoint',
        () => guarded.begin((tx) => tx.savepoint((sp) => sp`delete from public.hi_account_events where false`)),
      ],
      ['bloco DO', () => guarded.unsafe('do $ begin delete from public.audit_events where false; end $')],
    ];
    const refusedInClient: string[] = [];
    for (const [label, run] of attempts) {
      // A trava recusa já na chamada (síncrono, antes de criar a consulta) ou dentro da transação (assíncrono).
      const error = await Promise.resolve()
        .then(run)
        .then(
          () => null,
          (e: unknown) => e,
        );
      assert.ok(error instanceof ProtectedTrailMutationError, `${label}: ${String(error)}`);
      refusedInClient.push(label);
    }
    // Segunda camada: sem a trava, o banco recusa (gatilho ENABLE ALWAYS da 0171), também em modo réplica.
    const dbRefusals: string[] = [];
    for (const replica of [false, true]) {
      const error = await raw
        .begin(async (tx) => {
          if (replica) await tx.unsafe("set local session_replication_role = 'replica'");
          await tx`truncate public.hi_account_events`;
        })
        .then(
          () => null,
          (e: unknown) => e,
        );
      // O gatilho ENABLE ALWAYS da 0171 (não outra causa, como FK): mensagem "append-only" e código 42501.
      assert.ok(
        error && !(error instanceof ProtectedTrailMutationError) && /append-only/u.test(String((error as Error).message)) &&
          (error as { code?: string }).code === '42501',
        `o banco não recusou o TRUNCATE pela barreira (réplica=${replica}): ${String(error)}`,
      );
      dbRefusals.push(replica ? 'TRUNCATE em modo réplica' : 'TRUNCATE');
    }
    const still = await releaseObjects();
    assert.ok(still.clinic.ok && still.platform.ok, 'barreiras alteradas');
    pass(
      7,
      `trava das specs: ${refusedInClient.length}/${attempts.length} recusadas no cliente (${refusedInClient.join(', ')}); ` +
        `sem a trava o banco recusa ${dbRefusals.join(' e ')}; barreiras intactas`,
    );
  } finally {
    await raw.end({ timeout: 2 }).catch(() => undefined);
  }

  console.log('migrate-session-limits-db: 7/7');
} finally {
  for (const c of [holder, writer, ddl, migrator]) await c.end({ timeout: 2 }).catch(() => undefined);
  await cluster.stop();
  assert.equal(path.dirname(rehearsalFolder), path.resolve(os.tmpdir()));
  assert.ok(path.basename(rehearsalFolder).startsWith('qoro-tiss-migration-'));
  rmSync(rehearsalFolder, { recursive: true, force: true });
}
