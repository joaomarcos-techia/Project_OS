/**
 * P15.8/P15.9: monitor do piloto TISS na Production. SÓ LEITURA: cada bloco numa transação `READ ONLY` própria (um
 * bloco que falha vira achado `check_failed`, não silêncio), sem SET de sessão, sem DML. A saída leva só contagens,
 * status e nomes de cron. A clínica piloto aparece apenas como os 12 primeiros caracteres do sha-256 do id. Regras em
 * `scripts/ops/tiss-pilot-monitor-rules.ts`.
 *
 *   # antes da ativação (estado inerte esperado: nenhuma clínica ligada):
 *   DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref <ref> --since <ISO> [--expect-ledger 175]
 *   # depois da ativação aprovada (P15.8), uma vez por dia durante 7 dias completos (P15.9):
 *   DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref <ref> --clinic <uuid> \
 *     --since <instante da ativação> [--expect-ledger N] [--out evidence/<pasta>]
 *
 * Idempotente: só lê; com `--out`, grava um arquivo novo por execução (`tiss-pilot-monitor-<instante>.json`).
 * Saída: 0 = sem achado acima de info; 2 = alerta; 3 = crítico (critério de reversão do piloto).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import postgres from 'postgres';

import { appendOnlyHealth } from '../../src/lib/db/append-only-barrier';
import {
  evaluatePilotSnapshot,
  exitCodeFor,
  parseMonitorArgs,
  type Finding,
  type PilotSnapshot,
} from './tiss-pilot-monitor-rules';

const args = parseMonitorArgs(process.argv.slice(2));
const raw = process.env.DATABASE_URL_PROD ?? '';
if (!raw) throw new Error('DATABASE_URL_PROD ausente');
const url = new URL(raw);
if (!`${url.hostname} ${decodeURIComponent(url.username)}`.includes(args.expectedRef)) {
  throw new Error('DATABASE_URL_PROD não aponta para o --expected-ref informado');
}
url.searchParams.set('sslmode', 'require');
const sql = postgres(url.toString(), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });

type Row = Record<string, unknown>;
const failed: Finding[] = [];
async function block<T>(name: string, fallback: T, fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  try {
    return (await sql.begin('READ ONLY', (tx) => fn(tx))) as T;
  } catch (e) {
    failed.push({ severity: 'alert', code: 'check_failed', detail: `${name}: ${(e as { code?: string }).code ?? 'erro'}` });
    return fallback;
  }
}
const n = (r: Row | undefined, k: string) => Number(r?.[k] ?? 0);

const since = args.since;
const clinic = args.clinicId;
try {
  const ledgerRows = await block('ledger', -1, async (tx) => n((await tx`select count(*)::int c from drizzle.__drizzle_migrations`)[0], 'c'));

  const db = await block('banco', { longTransactions: -1, lockWaiters: -1, invalidIndexes: -1, publicTablesWithoutRls: -1, runtimeBypassRls: true }, async (tx) => {
    const [a] = await tx`select
        count(*) filter (where state <> 'idle' and xact_start < now() - interval '60 seconds')::int longas,
        count(*) filter (where wait_event_type = 'Lock')::int espera
      from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`;
    const [i] = await tx`select count(*)::int c from pg_index where not indisvalid`;
    const [r] = await tx`select count(*)::int c from pg_class c join pg_namespace s on s.oid = c.relnamespace
      where s.nspname = 'public' and c.relkind in ('r','p') and not c.relispartition and not c.relrowsecurity`;
    const [b] = await tx`select coalesce(bool_or(rolbypassrls), false) b from pg_roles where rolname = 'qoro_runtime'`;
    return { longTransactions: n(a, 'longas'), lockWaiters: n(a, 'espera'), invalidIndexes: n(i, 'c'), publicTablesWithoutRls: n(r, 'c'), runtimeBypassRls: Boolean(b?.b) };
  });

  const trails = await block<PilotSnapshot['trails']>('trilhas', { status: 'degraded', reasons: { verificador: 'check_failed' } }, (tx) =>
    appendOnlyHealth(async (text, params) => (await tx.unsafe(text, params as never[])) as unknown as Row[]),
  );

  const platform = await block('plataforma', { conveniosAvailable: true, clinicsEnabled: -1, clinicsEnabledOtherThanPilot: -1 }, async (tx) => {
    const [f] = await tx`select coalesce((select value = 'true'::jsonb from platform_settings where key = 'convenios.available'), false) v`;
    const [m] = await tx`select count(*) filter (where enabled)::int ligadas,
        count(*) filter (where enabled and clinic_id <> coalesce(${clinic}::uuid, '00000000-0000-0000-0000-000000000000'::uuid))::int outras
      from hi_clinic_settings`;
    return { conveniosAvailable: Boolean(f?.v), clinicsEnabled: n(m, 'ligadas'), clinicsEnabledOtherThanPilot: n(m, 'outras') };
  });

  const pilot = clinic === null ? null : await block('piloto', { moduleEnabled: false, premiumDenial: 'check_failed' as string | null }, async (tx) => {
    const [m] = await tx`select coalesce((select enabled from hi_clinic_settings where clinic_id = ${clinic}::uuid), false) e`;
    const [d] = await tx`select public.qoro_premium_denial_for(${clinic}::uuid, 'health_insurance') r`;
    return { moduleEnabled: Boolean(m?.e), premiumDenial: (d?.r as string | null) ?? null };
  });

  const tiss = await block('tiss', { guidesOutsidePilot: -1, batchesOutsidePilot: -1, connectorSends: -1, insurerWebserviceCredentials: -1, ledgerDriftRows: -1, guidesSince: -1, batchesSince: -1 }, async (tx) => {
    const pid = clinic ?? '00000000-0000-0000-0000-000000000000';
    const [g] = await tx`select count(*) filter (where clinic_id <> ${pid}::uuid)::int fora,
        count(*) filter (where clinic_id = ${pid}::uuid and created_at >= ${since}::timestamptz)::int periodo from hi_guides`;
    const [b] = await tx`select count(*) filter (where clinic_id <> ${pid}::uuid)::int fora,
        count(*) filter (where clinic_id = ${pid}::uuid and created_at >= ${since}::timestamptz)::int periodo,
        count(*) filter (where send_channel = 'connector')::int conector from hi_batches`;
    const [c] = await tx`select count(*)::int c from hi_insurer_credentials where status = 'active'`;
    const [d] = await tx`select count(*)::int c from hi_ledger_drift`;
    return { guidesOutsidePilot: n(g, 'fora'), batchesOutsidePilot: n(b, 'fora'), connectorSends: n(b, 'conector'), insurerWebserviceCredentials: n(c, 'c'), ledgerDriftRows: n(d, 'c'), guidesSince: n(g, 'periodo'), batchesSince: n(b, 'periodo') };
  });

  const outbox = await block('outbox', { tissPendingOld: -1, tissFailedSince: -1, failedSince: -1, pendingOld: -1 }, async (tx) => {
    const [o] = await tx`select
        count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes')::int pend,
        count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes' and event_type like 'health_insurance.%')::int pend_tiss,
        count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz)::int falha,
        count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz and event_type like 'health_insurance.%')::int falha_tiss
      from outbox`;
    return { tissPendingOld: n(o, 'pend_tiss'), tissFailedSince: n(o, 'falha_tiss'), failedSince: n(o, 'falha'), pendingOld: n(o, 'pend') };
  });

  const crons = await block('crons', { withError: ['check_failed'] }, async (tx) => ({
    withError: (await tx`select job from cron_heartbeats where last_status = 'error' order by job`).map((r) => String(r.job)),
  }));

  const period = await block('periodo', {} as Row, async (tx) => {
    const [a] = await tx`select
        (select count(*)::int from audit_events where created_at >= ${since}::timestamptz and action like 'health_insurance.%') trilha_clinica_tiss,
        (select count(*)::int from super_admin_actions where created_at >= ${since}::timestamptz and action like 'health_insurance.%') trilha_plataforma_tiss,
        (select count(*)::int from hi_files where created_at >= ${since}::timestamptz) arquivos_tiss,
        (select count(*)::int from hi_glosses where created_at >= ${since}::timestamptz) glosas,
        (select count(*)::int from hi_payments where created_at >= ${since}::timestamptz) pagamentos_operadora,
        (select count(*)::int from hi_gloss_appeals where created_at >= ${since}::timestamptz) recursos,
        (select count(*)::int from user_identity_documents) documentos_usuario,
        (select count(*)::int from hi_professional_profiles) perfis_tiss,
        (select count(*)::int from invoices where created_at >= ${since}::timestamptz) invoices_criadas,
        (select count(*)::int from subscriptions) assinaturas,
        (select count(*)::int from lancamentos) lancamentos`;
    const beats = await tx`select job, last_status, last_run_at::text from cron_heartbeats where last_run_at >= ${since}::timestamptz order by job`;
    return { ...a, heartbeats_no_periodo: beats };
  });

  const snapshot: PilotSnapshot = { ledgerRows, expectedLedgerRows: args.expectedLedgerRows, db, trails, platform, pilot, tiss, outbox, crons };
  const findings = [...failed, ...evaluatePilotSnapshot(snapshot)];
  const report = {
    lido_em: new Date().toISOString(),
    desde: since,
    piloto: clinic === null ? null : createHash('sha256').update(clinic).digest('hex').slice(0, 12),
    snapshot,
    periodo: period,
    achados: findings,
    resultado: { 0: 'ok', 2: 'alerta', 3: 'crítico' }[exitCodeFor(findings)],
  };
  const text = JSON.stringify(report, null, 1);
  console.log(text);
  if (args.out) {
    mkdirSync(args.out, { recursive: true });
    writeFileSync(join(args.out, `tiss-pilot-monitor-${report.lido_em.replace(/[:.]/gu, '-')}.json`), `${text}\n`);
  }
  process.exitCode = exitCodeFor(findings);
} finally {
  await sql.end();
}
