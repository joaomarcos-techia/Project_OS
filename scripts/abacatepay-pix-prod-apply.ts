/** Explicit Production operator for the composed 0160-0168 tail. Never runs on import. */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import {
  approvedPreflightEnvironment,
  readPreflightCatalog,
} from './abacatepay-preflight-transport';
import {
  assertReleaseCatalog,
  assertReleaseHistory,
  assertReleaseSchema,
  readFrozenRelease,
  type ReleasePlan,
} from './abacatepay-release-validation';

const FINANCIAL_REF = '94f6da4aeb32b1ae7da856dc9afa105120ce6dd9';
const PROD_PROJECT = 'shlcbxawrxuaebazuiue';
const PREFIX_COUNT = 160;
const FINAL_COUNT = 169;
const LOCK_KEY = 4242;
const MAX_BACKUP_AGE_MS = 4 * 60 * 60 * 1000;
const MARKER = 'QORO_PIX_0168_COMMITTED';
const checksum = z.string().regex(/^[a-f0-9]{64}$/u);
const journalEntry = z.object({
  idx: z.number().int().nonnegative(),
  tag: z.string().regex(/^\d{4}_[a-z0-9_]+$/u),
  when: z.number().int().positive(),
  version: z.literal('7'),
  breakpoints: z.literal(true),
});
type JournalEntry = z.infer<typeof journalEntry>;

const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');

export function assertPixHistory(
  plan: ReleasePlan,
  tail: readonly { entry: JournalEntry; hash: string }[],
  input: unknown,
  phase: 'before' | 'after',
) {
  const rows = z
    .array(z.object({ id: z.number().int().positive(), hash: checksum, created_at: z.string() }))
    .parse(input);
  assertReleaseHistory(plan, rows.slice(0, PREFIX_COUNT), 'after');
  assert.equal(rows.length, phase === 'before' ? PREFIX_COUNT : FINAL_COUNT);
  if (phase === 'after') {
    for (const [offset, item] of tail.entries()) {
      const row = rows[PREFIX_COUNT + offset]!;
      assert.equal(row.created_at, String(item.entry.when));
      assert.equal(row.hash, item.hash);
      assert.ok(row.id > rows[PREFIX_COUNT + offset - 1]!.id);
    }
  }
  return rows;
}

export function buildAtomicPixSql(
  plan: ReleasePlan,
  tail: readonly { entry: JournalEntry; hash: string; body: string }[],
): string {
  assert.equal(plan.migrations.length, PREFIX_COUNT);
  assert.equal(tail.length, FINAL_COUNT - PREFIX_COUNT);
  const expected = JSON.stringify(
    plan.migrations.map((item) => ({ created_at: String(item.when), hashes: item.acceptedHashes })),
  ).replaceAll("'", "''");
  const steps = tail.map((item, offset) => {
    assert.equal(item.entry.idx, PREFIX_COUNT + offset);
    assert.ok(
      item.entry.when > (offset ? tail[offset - 1]!.entry.when : plan.migrations[159]!.when),
    );
    assert.equal(hash(item.body), item.hash);
    return `${item.body}\nINSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('${item.hash}',${item.entry.when});`;
  });
  return `\\set ON_ERROR_STOP on
\\set VERBOSITY sqlstate
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE READ WRITE;
SET LOCAL statement_timeout='60s';
SET LOCAL lock_timeout='2s';
SET LOCAL idle_in_transaction_session_timeout='60s';
DO $pix_prefix$ BEGIN
  IF NOT pg_try_advisory_xact_lock(${LOCK_KEY}) THEN RAISE EXCEPTION 'migration lock unavailable'; END IF;
  IF EXISTS (
    SELECT 1 FROM (SELECT row_number() OVER(ORDER BY id) position,id,hash,created_at::text created_at
      FROM drizzle.__drizzle_migrations) h
    FULL JOIN jsonb_array_elements('${expected}'::jsonb) WITH ORDINALITY e(value,position)
      ON h.position=e.position
    WHERE h.id IS NULL OR e.value IS NULL OR h.created_at<>e.value->>'created_at'
      OR NOT (e.value->'hashes' ? h.hash)
  ) THEN RAISE EXCEPTION 'migration prefix differs'; END IF;
  IF to_regclass('billing_gateway.pix_replacement_intents') IS NOT NULL
    THEN RAISE EXCEPTION 'Pix relation already exists without journal'; END IF;
END $pix_prefix$;
CREATE TEMP TABLE qoro_pix_financial_snapshot(name text PRIMARY KEY,fingerprint text) ON COMMIT DROP;
DO $pix_before$ DECLARE name text; fingerprint text; BEGIN
  FOREACH name IN ARRAY ARRAY['subscriptions','invoices','plans','prices'] LOOP
    EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),''[]''::jsonb)::text) FROM public.%I t',name)
      INTO fingerprint;
    INSERT INTO qoro_pix_financial_snapshot VALUES(name,fingerprint);
  END LOOP;
END $pix_before$;
${steps.join('\n')}
DO $pix_after$ DECLARE prior record; actual text; BEGIN
  FOR prior IN SELECT * FROM qoro_pix_financial_snapshot LOOP
    EXECUTE format('SELECT md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),''[]''::jsonb)::text) FROM public.%I t',prior.name)
      INTO actual;
    IF actual IS DISTINCT FROM prior.fingerprint THEN RAISE EXCEPTION 'financial fingerprint changed'; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='billing_gateway.pix_replacement_intents'::regclass
      AND relrowsecurity AND relforcerowsecurity) THEN RAISE EXCEPTION 'Pix RLS incomplete'; END IF;
END $pix_after$;
COMMIT;
\\echo ${MARKER}
`;
}

export function applyAtomicPixSql(env: NodeJS.ProcessEnv, sql: string, psql = 'psql'): void {
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.ok(env.PGSSLROOTCERT);
  assert.equal(env.PGPORT, '5432');
  assert.equal(env.PGOPTIONS, '-c default_transaction_read_only=off');
  const result = spawnSync(psql, ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1'], {
    env,
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 15 * 60 * 1000,
    maxBuffer: 2 << 20,
    windowsHide: true,
  });
  if (
    result.error ||
    result.signal ||
    result.status !== 0 ||
    result.stdout.trim().split(/\r?\n/u).at(-1) !== MARKER
  )
    throw new Error('Apply outcome requires read-only journal verification; details suppressed');
}

export function assertCleanReleaseCheckout(status: string): void {
  assert.equal(status.trim(), '', 'Reviewed release checkout must be clean');
}

async function readPixFacts(env: NodeJS.ProcessEnv): Promise<{
  present: boolean;
  secured: boolean;
  foreign_keys: number;
  triggers: number;
  unique_open: boolean;
  delete_granted: boolean;
}> {
  assert.equal(env.PGOPTIONS, '-c default_transaction_read_only=on');
  const query = `SELECT jsonb_build_object(
    'present',to_regclass('billing_gateway.pix_replacement_intents') IS NOT NULL,
    'secured',coalesce((SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
      WHERE oid=to_regclass('billing_gateway.pix_replacement_intents')),false),
    'foreign_keys',(SELECT count(*)::int FROM pg_constraint
      WHERE conrelid=to_regclass('billing_gateway.pix_replacement_intents') AND contype='f' AND convalidated),
    'triggers',(SELECT count(*)::int FROM pg_trigger
      WHERE tgrelid=to_regclass('billing_gateway.pix_replacement_intents') AND NOT tgisinternal AND tgenabled IN ('O','A')),
    'unique_open',EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
      WHERE i.indrelid=to_regclass('billing_gateway.pix_replacement_intents')
        AND c.relname='gateway_one_open_pix_replacement_intent' AND i.indisunique AND i.indisvalid AND i.indpred IS NOT NULL),
    'delete_granted',coalesce(has_table_privilege('service_role',to_regclass('billing_gateway.pix_replacement_intents'),'DELETE'),false))`;
  const result = spawnSync('psql', ['-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1'], {
    env,
    input: query,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 30_000,
    maxBuffer: 64 << 10,
    windowsHide: true,
  });
  if (result.error || result.signal || result.status !== 0)
    throw new Error('Pix catalog read failed; details suppressed');
  return z
    .object({
      present: z.boolean(),
      secured: z.boolean(),
      foreign_keys: z.number().int(),
      triggers: z.number().int(),
      unique_open: z.boolean(),
      delete_granted: z.boolean(),
    })
    .parse(JSON.parse(result.stdout));
}

async function loadComposedRelease() {
  const output: unknown = JSON.parse(
    execFileSync(
      process.execPath,
      ['node_modules/tsx/dist/cli.mjs', 'scripts/abacatepay-pix-release.ts'],
      {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 2 << 20,
        timeout: 60_000,
      },
    ),
  );
  const generated = z
    .object({ appHead: z.string().regex(/^[a-f0-9]{40}$/u), migrationFolder: z.string() })
    .parse(output);
  const folder = path.resolve(generated.migrationFolder);
  assert.ok(folder.startsWith(path.resolve('dist') + path.sep), 'Only generated release allowed');
  const rawJournal = z
    .object({
      version: z.literal('7'),
      dialect: z.literal('postgresql'),
      entries: z.array(z.unknown()).length(FINAL_COUNT),
    })
    .parse(JSON.parse(await readFile(path.join(folder, 'meta/_journal.json'), 'utf8')));
  const journal = z
    .object({
      version: z.literal('7'),
      dialect: z.literal('postgresql'),
      entries: z.array(journalEntry).length(FINAL_COUNT),
    })
    .parse(rawJournal);
  const prefixFolder = await mkdtemp(path.join(path.resolve('dist'), 'pix-prod-prefix-'));
  try {
    await mkdir(path.join(prefixFolder, 'meta'));
    await writeFile(
      path.join(prefixFolder, 'meta/_journal.json'),
      JSON.stringify({ ...rawJournal, entries: rawJournal.entries.slice(0, PREFIX_COUNT) }) + '\n',
    );
    for (const entry of journal.entries.slice(0, PREFIX_COUNT))
      await copyFile(
        path.join(folder, `${entry.tag}.sql`),
        path.join(prefixFolder, `${entry.tag}.sql`),
      );
    const plan = await readFrozenRelease(prefixFolder, FINANCIAL_REF);
    const tail = await Promise.all(
      journal.entries.slice(PREFIX_COUNT).map(async (entry) => {
        const body = await readFile(path.join(folder, `${entry.tag}.sql`), 'utf8');
        return { entry, hash: hash(body), body };
      }),
    );
    const pix = tail[8];
    assert.ok(pix && pix.entry.tag === '0168_saas_pix_replacement_intents');
    const manifest = z
      .object({ pix: z.object({ sha256: checksum }) })
      .parse(
        JSON.parse(
          await readFile(
            'docs/decoupling/asaas-to-abacatepay/migrations/pix-release-manifest.json',
            'utf8',
          ),
        ),
      );
    assert.equal(pix.hash, manifest.pix.sha256);
    return { appHead: generated.appHead, plan, tail };
  } finally {
    await rm(prefixFolder, { recursive: true });
  }
}

async function assertReviewedBackup(file: string, project: string) {
  const reviewStat = await lstat(file);
  assert.ok(
    reviewStat.isFile() &&
      !reviewStat.isSymbolicLink() &&
      (reviewStat.mode & 0o077) === 0 &&
      reviewStat.size <= 64 << 10,
    'Private backup review required',
  );
  const review = z
    .object({
      decision: z.literal('APPROVED_FOR_PIX_0160_0168'),
      project: z.literal(PROD_PROJECT),
      backupCreatedAt: z.iso.datetime({ offset: true }),
      backupFile: z.string().min(1),
      backupSha256: checksum,
      restoreEvidenceFile: z.string().min(1),
      reviewedBy: z.string().min(1).max(120),
    })
    .strict()
    .parse(JSON.parse(await readFile(file, 'utf8')));
  assert.equal(review.project, project);
  const age = Date.now() - Date.parse(review.backupCreatedAt);
  assert.ok(age >= 0 && age <= MAX_BACKUP_AGE_MS, 'Fresh reviewed backup required');
  for (const target of [review.backupFile, review.restoreEvidenceFile]) {
    assert.ok(path.isAbsolute(target));
    const stat = await lstat(target);
    assert.ok(stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o077) === 0);
  }
  const digest = createHash('sha256');
  for await (const bytes of createReadStream(review.backupFile)) {
    assert.ok(Buffer.isBuffer(bytes));
    digest.update(bytes);
  }
  assert.equal(digest.digest('hex'), review.backupSha256);
  const restore = z
    .object({
      status: z.literal('RESTORE_VERIFIED'),
      project: z.literal(PROD_PROJECT),
      backupSha256: checksum,
      journalEntries: z.literal(PREFIX_COUNT),
      integrity: z.object({ invalidIndexes: z.literal(0), unvalidatedConstraints: z.literal(0) }),
    })
    .strict()
    .parse(JSON.parse(await readFile(review.restoreEvidenceFile, 'utf8')));
  assert.equal(restore.project, project);
  assert.equal(restore.backupSha256, review.backupSha256);
  return { backupSha256: review.backupSha256, reviewedBy: review.reviewedBy };
}

async function main(parent: NodeJS.ProcessEnv) {
  process.umask(0o077);
  const { values } = parseArgs({
    options: {
      'authorize-production-migrations': { type: 'boolean', default: false },
      approval: { type: 'string' },
      project: { type: 'string' },
      sha: { type: 'string' },
      'backup-review': { type: 'string' },
      evidence: { type: 'string' },
    },
    strict: true,
  });
  assert.equal(process.platform, 'linux', 'Protected Linux host required');
  assert.ok(!parent.CI && !parent.GITHUB_ACTIONS, 'Production apply forbidden in CI');
  assert.equal(
    values['authorize-production-migrations'],
    true,
    'Specific DDL authorization required',
  );
  const approval = z
    .string()
    .regex(/^[a-zA-Z0-9_-]{8,120}$/u)
    .parse(values.approval);
  const project = z.literal(PROD_PROJECT).parse(values.project);
  const sha = z
    .string()
    .regex(/^[a-f0-9]{40}$/u)
    .parse(values.sha);
  const connection = approvedPreflightEnvironment(
    z.string().min(1).parse(parent.DATABASE_URL_PROD),
    project,
    parent,
  );
  assert.equal(connection.PGPORT, '5432', 'Session pooler required');
  assertCleanReleaseCheckout(
    execFileSync('git', ['status', '--porcelain=v1', '--untracked-files=all'], {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 64 << 10,
    }),
  );
  const release = await loadComposedRelease();
  assert.equal(release.appHead, sha, 'Candidate SHA differs');
  const backup = await assertReviewedBackup(
    path.resolve(z.string().min(1).parse(values['backup-review'])),
    project,
  );
  const evidenceFile = path.resolve(z.string().min(1).parse(values.evidence));
  const evidenceDirectory = await lstat(path.dirname(evidenceFile));
  assert.ok(
    evidenceDirectory.isDirectory() &&
      !evidenceDirectory.isSymbolicLink() &&
      (evidenceDirectory.mode & 0o077) === 0,
    'Private evidence directory required',
  );
  const evidence = await open(evidenceFile, 'wx', 0o600);
  let stage = 'read_only_before';
  let attempted = false;
  let acknowledged = false;
  try {
    const before = readPreflightCatalog(connection);
    assertReleaseCatalog(release.plan, before, 'after');
    const history = z.object({ history: z.unknown() }).parse(before).history;
    assertPixHistory(release.plan, release.tail, history, 'before');
    assert.deepEqual(await readPixFacts(connection), {
      present: false,
      secured: false,
      foreign_keys: 0,
      triggers: 0,
      unique_open: false,
      delete_granted: false,
    });
    const sql = buildAtomicPixSql(release.plan, release.tail);
    stage = 'apply';
    attempted = true;
    applyAtomicPixSql(
      {
        ...connection,
        PGOPTIONS: '-c default_transaction_read_only=off',
        PGAPPNAME: 'qoro-pix-0168-apply',
      },
      sql,
    );
    acknowledged = true;
    stage = 'read_only_after';
    const after = readPreflightCatalog(connection);
    const afterCatalog = z.object({ history: z.unknown(), schema: z.unknown() }).parse(after);
    assertReleaseSchema(afterCatalog.schema, 'after');
    assertPixHistory(release.plan, release.tail, afterCatalog.history, 'after');
    assert.deepEqual(await readPixFacts(connection), {
      present: true,
      secured: true,
      foreign_keys: 4,
      triggers: 1,
      unique_open: true,
      delete_granted: false,
    });
    stage = 'applied_and_checked';
  } finally {
    const report = {
      status: stage === 'applied_and_checked' ? 'PASS' : 'STOP_REQUIRES_READBACK',
      stage,
      approval,
      project,
      sha,
      backupSha256: backup.backupSha256,
      backupReviewedBy: backup.reviewedBy,
      applyAttempted: attempted,
      commitAcknowledged: acknowledged,
      automaticRetryAllowed: false,
      productionWritesPossible: attempted,
      finishedAt: new Date().toISOString(),
    };
    await evidence.writeFile(JSON.stringify(report, null, 2) + '\n');
    await evidence.close();
    process.stdout.write(JSON.stringify(report) + '\n');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.env).catch(() => {
    process.stderr.write(
      JSON.stringify({
        status: 'BLOCKED_PIX_PROD',
        detailsSuppressed: true,
        action: 'Stop; inspect protected evidence and current journal; do not retry automatically',
      }) + '\n',
    );
    process.exitCode = 1;
  });
}
