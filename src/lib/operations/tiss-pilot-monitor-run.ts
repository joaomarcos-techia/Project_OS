/**
 * P15.9: uma execução do monitor do piloto TISS pelo cron `/api/cron/tiss-pilot-monitor`.
 *
 * Quem é o piloto: a clínica com o módulo de Convênios ligado (`hi_clinic_settings.enabled`); o T0 é o `enabled_at`
 * dela, gravado pela ativação auditada do console. Assim o cron não depende de variável nem de deploy no dia da
 * ativação:
 *   - nenhuma clínica ligada → `aguardando_ativacao`: confere só a saúde geral; nada é gravado;
 *   - uma clínica ligada → `piloto`: dia da janela (1 a 7), regras completas e o registro do dia;
 *   - mais de uma → `ambiguo`: crítico (o piloto é de uma clínica só; ver `ativacao-piloto-p15-8.md` §6).
 *
 * A leitura é só leitura (`collectPilotSnapshot`). A única escrita é o registro do dia em `system_metrics_daily`
 * (métricas `tiss_pilot_monitor.*` da clínica piloto: execuções, pior resultado, achados, guias e lotes desde o T0).
 * É a evidência dos 7 dias sem DDL nova. O resumo não leva id nem nome de clínica.
 */
import {
  evaluatePilotSnapshot,
  exitCodeFor,
  type Finding,
  type Severity,
} from './tiss-pilot-monitor-rules';
import { collectPilotSnapshot, type ReadOnlyRunner } from './tiss-pilot-snapshot';

export const PILOT_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;

export type DailyMetricMode = 'inc' | 'max' | 'set';

export interface DailyRecord {
  clinicId: string;
  /** Dia UTC (AAAA-MM-DD). */
  date: string;
  metrics: Record<string, { mode: DailyMetricMode; value: number }>;
}

export interface PilotMonitorDeps {
  run: ReadOnlyRunner;
  recordDaily: (record: DailyRecord) => Promise<void>;
  now: () => Date;
  expectedLedgerRows?: number | null;
}

export type PilotMonitorMode = 'aguardando_ativacao' | 'piloto' | 'ambiguo';

export interface PilotMonitorResult {
  mode: PilotMonitorMode;
  /** Dia da janela (1 = primeiras 24 h depois do T0); nulo sem piloto. */
  day: number | null;
  windowComplete: boolean;
  t0: string | null;
  worst: 0 | 2 | 3;
  result: 'ok' | 'alerta' | 'crítico';
  findings: Array<{ severity: Severity; code: string }>;
  activity: { guidesSinceT0: number; batchesSinceT0: number };
}

/**
 * Disponibilidade global ligada sem clínica é o estado decidido pelo fundador desde 02/12/2026 (ação auditada
 * `health_insurance.availability.enable`); no cron, não é alerta. O executor manual continua mostrando o achado.
 */
const EXPECTED_WITHOUT_PILOT = new Set(['available_without_go']);

const RESULT: Record<0 | 2 | 3, PilotMonitorResult['result']> = {
  0: 'ok',
  2: 'alerta',
  3: 'crítico',
};

export async function runPilotMonitor(deps: PilotMonitorDeps): Promise<PilotMonitorResult> {
  const now = deps.now();
  const enabled = await deps.run(async (tx) => [
    ...(await tx`select clinic_id::text id, enabled_at from hi_clinic_settings where enabled order by enabled_at`),
  ]);

  const extra: Finding[] = [];
  let mode: PilotMonitorMode;
  let clinicId: string | null = null;
  let t0: Date | null = null;
  if (enabled.length === 0) {
    mode = 'aguardando_ativacao';
  } else if (enabled.length === 1) {
    mode = 'piloto';
    clinicId = String(enabled[0]!.id);
    const at = enabled[0]!.enabled_at;
    t0 = at instanceof Date ? at : at ? new Date(String(at)) : null;
    if (t0 === null || Number.isNaN(t0.getTime())) {
      t0 = null;
      extra.push({
        severity: 'alert',
        code: 'pilot_without_t0',
        detail: 'módulo ligado sem enabled_at',
      });
    }
  } else {
    mode = 'ambiguo';
    extra.push({
      severity: 'critical',
      code: 'pilot_ambiguous',
      detail: `${enabled.length} clínicas com o módulo ligado; o piloto é de uma só`,
    });
  }

  const since = (t0 ?? new Date(now.getTime() - DAY_MS)).toISOString();
  const { snapshot, failed } = await collectPilotSnapshot(deps.run, {
    clinicId,
    since,
    expectedLedgerRows: deps.expectedLedgerRows ?? null,
  });

  let findings = [...extra, ...failed, ...evaluatePilotSnapshot(snapshot)];
  if (mode === 'aguardando_ativacao') {
    findings = findings.filter((f) => !EXPECTED_WITHOUT_PILOT.has(f.code));
  }
  const worst = exitCodeFor(findings);

  const elapsed = t0 === null ? null : now.getTime() - t0.getTime();
  const day = elapsed === null ? null : Math.max(1, Math.floor(elapsed / DAY_MS) + 1);
  const windowComplete = elapsed !== null && elapsed >= PILOT_WINDOW_DAYS * DAY_MS;
  const guides = Math.max(0, snapshot.tiss.guidesSince);
  const batches = Math.max(0, snapshot.tiss.batchesSince);

  if (mode === 'piloto' && clinicId !== null) {
    const count = (s: Severity) => findings.filter((f) => f.severity === s).length;
    await deps.recordDaily({
      clinicId,
      date: now.toISOString().slice(0, 10),
      metrics: {
        'tiss_pilot_monitor.runs': { mode: 'inc', value: 1 },
        'tiss_pilot_monitor.worst': { mode: 'max', value: worst },
        'tiss_pilot_monitor.criticals': { mode: 'inc', value: count('critical') },
        'tiss_pilot_monitor.alerts': { mode: 'inc', value: count('alert') },
        'tiss_pilot_monitor.day': { mode: 'max', value: day ?? 0 },
        'tiss_pilot_monitor.guides_since_t0': { mode: 'set', value: guides },
        'tiss_pilot_monitor.batches_since_t0': { mode: 'set', value: batches },
      },
    });
  }

  return {
    mode,
    day,
    windowComplete,
    t0: t0?.toISOString() ?? null,
    worst,
    result: RESULT[worst],
    findings: findings.map(({ severity, code }) => ({ severity, code })),
    activity: { guidesSinceT0: guides, batchesSinceT0: batches },
  };
}
