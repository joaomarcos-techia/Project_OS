/**
 * P15.8/P15.9: coleta do estado do piloto TISS. SÓ LEITURA: cada bloco roda numa transação `READ ONLY` própria (o
 * executor entrega a transação), sem SET de sessão e sem DML. Um bloco que falha vira achado `check_failed`, nunca
 * silêncio. Usada pelo executor de linha de comando (`scripts/ops/tiss-pilot-monitor.ts`) e pelo cron
 * `/api/cron/tiss-pilot-monitor`, com o mesmo SQL. A saída leva só contagens, status e nomes de cron.
 */
import { appendOnlyHealth } from '@/lib/db/append-only-barrier';

import type { Finding, PilotSnapshot } from './tiss-pilot-monitor-rules';

export type Row = Record<string, unknown>;

/** Transação de um driver postgres-js: tagged template e `unsafe` (o verificador das trilhas usa texto + parâmetros). */
export interface ReadTx {
  (strings: TemplateStringsArray, ...values: unknown[]): PromiseLike<readonly Row[]>;
  unsafe(text: string, params?: unknown[]): PromiseLike<readonly Row[]>;
}

/** Abre uma transação `READ ONLY`, roda `fn` e devolve o resultado (ou propaga o erro). */
export type ReadOnlyRunner = <T>(fn: (tx: ReadTx) => Promise<T>) => Promise<T>;

export interface CollectOptions {
  /** Clínica piloto, ou nulo antes da ativação. */
  clinicId: string | null;
  /** Início do período (ISO). */
  since: string;
  expectedLedgerRows: number | null;
}

export interface CollectedPilotState {
  snapshot: PilotSnapshot;
  period: Row;
  failed: Finding[];
}

const NO_CLINIC = '00000000-0000-0000-0000-000000000000';
const n = (r: Row | undefined, k: string) => Number(r?.[k] ?? 0);

export async function collectPilotSnapshot(
  run: ReadOnlyRunner,
  opts: CollectOptions,
): Promise<CollectedPilotState> {
  const failed: Finding[] = [];
  const { clinicId: clinic, since } = opts;

  async function block<T>(name: string, fallback: T, fn: (tx: ReadTx) => Promise<T>): Promise<T> {
    try {
      return await run(fn);
    } catch (e) {
      failed.push({
        severity: 'alert',
        code: 'check_failed',
        detail: `${name}: ${(e as { code?: string }).code ?? 'erro'}`,
      });
      return fallback;
    }
  }

  const ledgerRows = await block('ledger', -1, async (tx) =>
    n((await tx`select count(*)::int c from drizzle.__drizzle_migrations`)[0], 'c'),
  );

  const db = await block(
    'banco',
    {
      longTransactions: -1,
      lockWaiters: -1,
      invalidIndexes: -1,
      publicTablesWithoutRls: -1,
      runtimeBypassRls: true,
    },
    async (tx) => {
      const [a] = await tx`select
          count(*) filter (where state <> 'idle' and xact_start < now() - interval '60 seconds')::int longas,
          count(*) filter (where wait_event_type = 'Lock')::int espera
        from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`;
      const [i] = await tx`select count(*)::int c from pg_index where not indisvalid`;
      const [r] =
        await tx`select count(*)::int c from pg_class c join pg_namespace s on s.oid = c.relnamespace
        where s.nspname = 'public' and c.relkind in ('r','p') and not c.relispartition and not c.relrowsecurity`;
      const [b] =
        await tx`select coalesce(bool_or(rolbypassrls), false) b from pg_roles where rolname = 'qoro_runtime'`;
      return {
        longTransactions: n(a, 'longas'),
        lockWaiters: n(a, 'espera'),
        invalidIndexes: n(i, 'c'),
        publicTablesWithoutRls: n(r, 'c'),
        runtimeBypassRls: Boolean(b?.b),
      };
    },
  );

  const trails = await block<PilotSnapshot['trails']>(
    'trilhas',
    { status: 'degraded', reasons: { verificador: 'check_failed' } },
    (tx) => appendOnlyHealth(async (text, params) => [...(await tx.unsafe(text, params))]),
  );

  const platform = await block(
    'plataforma',
    { conveniosAvailable: true, clinicsEnabled: -1, clinicsEnabledOtherThanPilot: -1 },
    async (tx) => {
      const [f] =
        await tx`select coalesce((select value = 'true'::jsonb from platform_settings where key = 'convenios.available'), false) v`;
      const [m] = await tx`select count(*) filter (where enabled)::int ligadas,
          count(*) filter (where enabled and clinic_id <> coalesce(${clinic}::uuid, ${NO_CLINIC}::uuid))::int outras
        from hi_clinic_settings`;
      return {
        conveniosAvailable: Boolean(f?.v),
        clinicsEnabled: n(m, 'ligadas'),
        clinicsEnabledOtherThanPilot: n(m, 'outras'),
      };
    },
  );

  const pilot =
    clinic === null
      ? null
      : await block(
          'piloto',
          { moduleEnabled: false, premiumDenial: 'check_failed' as string | null },
          async (tx) => {
            const [m] =
              await tx`select coalesce((select enabled from hi_clinic_settings where clinic_id = ${clinic}::uuid), false) e`;
            const [d] =
              await tx`select public.qoro_premium_denial_for(${clinic}::uuid, 'health_insurance') r`;
            return { moduleEnabled: Boolean(m?.e), premiumDenial: (d?.r as string | null) ?? null };
          },
        );

  const tiss = await block(
    'tiss',
    {
      guidesOutsidePilot: -1,
      batchesOutsidePilot: -1,
      connectorSends: -1,
      insurerWebserviceCredentials: -1,
      ledgerDriftRows: -1,
      guidesSince: -1,
      batchesSince: -1,
    },
    async (tx) => {
      const pid = clinic ?? NO_CLINIC;
      const [g] = await tx`select count(*) filter (where clinic_id <> ${pid}::uuid)::int fora,
          count(*) filter (where clinic_id = ${pid}::uuid and created_at >= ${since}::timestamptz)::int periodo from hi_guides`;
      const [b] = await tx`select count(*) filter (where clinic_id <> ${pid}::uuid)::int fora,
          count(*) filter (where clinic_id = ${pid}::uuid and created_at >= ${since}::timestamptz)::int periodo,
          count(*) filter (where send_channel = 'connector')::int conector from hi_batches`;
      const [c] =
        await tx`select count(*)::int c from hi_insurer_credentials where status = 'active'`;
      const [d] = await tx`select count(*)::int c from hi_ledger_drift`;
      return {
        guidesOutsidePilot: n(g, 'fora'),
        batchesOutsidePilot: n(b, 'fora'),
        connectorSends: n(b, 'conector'),
        insurerWebserviceCredentials: n(c, 'c'),
        ledgerDriftRows: n(d, 'c'),
        guidesSince: n(g, 'periodo'),
        batchesSince: n(b, 'periodo'),
      };
    },
  );

  const outbox = await block(
    'outbox',
    { tissPendingOld: -1, tissFailedSince: -1, failedSince: -1, pendingOld: -1 },
    async (tx) => {
      const [o] = await tx`select
          count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes')::int pend,
          count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes' and event_type like 'health_insurance.%')::int pend_tiss,
          count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz)::int falha,
          count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz and event_type like 'health_insurance.%')::int falha_tiss
        from outbox`;
      return {
        tissPendingOld: n(o, 'pend_tiss'),
        tissFailedSince: n(o, 'falha_tiss'),
        failedSince: n(o, 'falha'),
        pendingOld: n(o, 'pend'),
      };
    },
  );

  const crons = await block('crons', { withError: ['check_failed'] }, async (tx) => ({
    withError: (
      await tx`select job from cron_heartbeats where last_status = 'error' order by job`
    ).map((r) => String(r.job)),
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
    const beats =
      await tx`select job, last_status, last_run_at::text from cron_heartbeats where last_run_at >= ${since}::timestamptz order by job`;
    return { ...a, heartbeats_no_periodo: beats };
  });

  const snapshot: PilotSnapshot = {
    ledgerRows,
    expectedLedgerRows: opts.expectedLedgerRows,
    db,
    trails,
    platform,
    pilot,
    tiss,
    outbox,
    crons,
  };
  return { snapshot, period, failed };
}
