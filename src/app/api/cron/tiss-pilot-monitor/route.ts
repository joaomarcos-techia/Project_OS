/**
 * GET /api/cron/tiss-pilot-monitor — monitor do piloto TISS (P15.9), de hora em hora.
 *
 * Roda as mesmas leituras e regras do executor `scripts/ops/tiss-pilot-monitor.ts`, cada bloco numa transação
 * `READ ONLY` do cliente privilegiado (as contagens cruzam clínicas: o piloto não pode vazar para outra). Sem clínica
 * ligada, só confere a saúde geral e registra o heartbeat como `skipped`. Com a clínica piloto ligada, grava o
 * registro do dia em `system_metrics_daily` (`tiss_pilot_monitor.*`, evidência dos 7 dias) e, com alerta ou crítico,
 * manda um evento ao Sentry com `flow` = `cron.insurance-maintenance.pilot-monitor`: o alerta "Convênios — falha da
 * manutenção TISS" já dispara por esse prefixo e manda e-mail. Nada de id ou nome de clínica no Sentry, no log ou na
 * resposta. Não escreve no financeiro, não gera guia, não envia XML, não toca a S5.
 */
import { sql } from 'drizzle-orm';

import { recordHeartbeat } from '@/lib/cron-heartbeat';
import { dbAdmin } from '@/lib/db';
import { withCron } from '@/lib/http/cron';
import { captureBackgroundError } from '@/lib/observability/capture';
import { metrics } from '@/lib/observability/metrics';
import { runPilotMonitor, type DailyRecord } from '@/lib/operations/tiss-pilot-monitor-run';
import type { ReadTx } from '@/lib/operations/tiss-pilot-snapshot';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PILOT_MONITOR_FLOW = 'cron.insurance-maintenance.pilot-monitor';

async function recordDaily(record: DailyRecord): Promise<void> {
  for (const [name, { mode, value }] of Object.entries(record.metrics)) {
    const update =
      mode === 'inc'
        ? sql`system_metrics_daily.value + excluded.value`
        : mode === 'max'
          ? sql`greatest(system_metrics_daily.value, excluded.value)`
          : sql`excluded.value`;
    await dbAdmin.execute(
      sql`INSERT INTO system_metrics_daily (clinic_id, date, metric_name, value, updated_at)
          VALUES (${record.clinicId}::uuid, ${record.date}::date, ${name}, ${value}, now())
          ON CONFLICT (clinic_id, date, metric_name) DO UPDATE SET value = ${update}, updated_at = now()`,
    );
  }
}

export const GET = withCron(
  {
    job: 'tiss-pilot-monitor',
    route: 'tiss-pilot-monitor',
    errorEvent: 'health_insurance.pilot_monitor.error',
  },
  async () => {
    const result = await runPilotMonitor({
      run: <T>(fn: (tx: ReadTx) => Promise<T>) =>
        dbAdmin.$client.begin('READ ONLY', (tx) => fn(tx as unknown as ReadTx)) as Promise<T>,
      recordDaily,
      now: () => new Date(),
    });
    const codes = result.findings.filter((f) => f.severity !== 'info').map((f) => f.code);
    const summary = {
      mode: result.mode,
      day: result.day,
      windowComplete: result.windowComplete,
      result: result.result,
      codes,
      guidesSinceT0: result.activity.guidesSinceT0,
      batchesSinceT0: result.activity.batchesSinceT0,
    };

    metrics.emit('health_insurance.pilot_monitor.run', summary);
    if (result.worst > 0) {
      captureBackgroundError(
        new Error(`tiss_pilot_monitor ${result.result}: ${codes.join(', ')}`),
        { flow: PILOT_MONITOR_FLOW },
      );
    }
    await recordHeartbeat(
      'tiss-pilot-monitor',
      result.mode === 'aguardando_ativacao' ? 'skipped' : 'success',
      summary,
    );
    return Response.json({ ok: true, ...summary }, { status: 200 });
  },
);
