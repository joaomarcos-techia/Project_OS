/**
 * P15.8/P15.9: regras do monitor do piloto TISS (funções puras; o executor só de leitura é
 * `scripts/ops/tiss-pilot-monitor.ts`). Testadas em `src/lib/operations/tiss-pilot-monitor.test.ts`.
 *
 * Severidade:
 *   - `critical`: critério de reversão imediata (desligar o módulo da clínica piloto pelo console; §6 do
 *     `ativacao-piloto-p15-8.md`). Ex.: outra clínica ligada, envio pelo conector, credencial de webservice gravada,
 *     trilha de auditoria degradada, tabela sem RLS, papel de runtime com BYPASSRLS.
 *   - `alert`: investigar no mesmo dia, sem ajuste manual de dado. Ex.: divergência no livro, falha no outbox,
 *     heartbeat com erro, assinatura da piloto perdendo o direito a Convênios.
 *   - `info`: registro do período (contagens), sem ação.
 *
 * Antes da ativação (`pilot` ausente), o esperado é o estado inerte: nenhuma clínica ligada e nenhuma atividade TISS.
 */

export type Severity = 'critical' | 'alert' | 'info';

export interface Finding {
  severity: Severity;
  code: string;
  detail: string;
}

export interface PilotSnapshot {
  ledgerRows: number;
  expectedLedgerRows: number | null;
  db: {
    longTransactions: number;
    lockWaiters: number;
    invalidIndexes: number;
    publicTablesWithoutRls: number;
    runtimeBypassRls: boolean;
  };
  trails: { status: 'ok' | 'degraded'; reasons: Record<string, string> };
  platform: {
    conveniosAvailable: boolean;
    clinicsEnabled: number;
    clinicsEnabledOtherThanPilot: number;
  };
  /** Ausente antes da ativação. */
  pilot: {
    moduleEnabled: boolean;
    premiumDenial: string | null;
  } | null;
  tiss: {
    guidesOutsidePilot: number;
    batchesOutsidePilot: number;
    connectorSends: number;
    insurerWebserviceCredentials: number;
    ledgerDriftRows: number;
    guidesSince: number;
    batchesSince: number;
  };
  outbox: { tissPendingOld: number; tissFailedSince: number; failedSince: number; pendingOld: number };
  crons: { withError: string[] };
}

export function evaluatePilotSnapshot(s: PilotSnapshot): Finding[] {
  const out: Finding[] = [];
  const add = (severity: Severity, code: string, detail: string) => out.push({ severity, code, detail });

  // Banco e segurança (valem antes e depois da ativação).
  if (s.expectedLedgerRows !== null && s.ledgerRows !== s.expectedLedgerRows) {
    add('critical', 'ledger_changed', `ledger com ${s.ledgerRows} linhas; esperado ${s.expectedLedgerRows}`);
  }
  if (s.db.publicTablesWithoutRls > 0) add('critical', 'rls_missing', `${s.db.publicTablesWithoutRls} tabela(s) de public sem RLS`);
  if (s.db.runtimeBypassRls) add('critical', 'runtime_bypassrls', 'papel de runtime com BYPASSRLS');
  if (s.trails.status !== 'ok') {
    add('critical', 'audit_trail_degraded', `verificador único: ${JSON.stringify(s.trails.reasons)}`);
  }
  if (s.db.invalidIndexes > 0) add('alert', 'invalid_index', `${s.db.invalidIndexes} índice(s) inválido(s)`);
  if (s.db.lockWaiters > 0) add('alert', 'lock_waiters', `${s.db.lockWaiters} sessão(ões) esperando lock`);
  if (s.db.longTransactions > 0) add('alert', 'long_transactions', `${s.db.longTransactions} transação(ões) com mais de 60 s`);

  // Isolamento do piloto: só a clínica aprovada pode estar ligada; nada de TISS fora dela.
  if (s.pilot === null) {
    if (s.platform.clinicsEnabled > 0) add('critical', 'module_enabled_without_go', `${s.platform.clinicsEnabled} clínica(s) com o módulo ligado sem ativação registrada`);
    if (s.platform.conveniosAvailable) add('alert', 'available_without_go', '`convenios.available` ligado sem ativação registrada');
  } else {
    if (s.platform.clinicsEnabledOtherThanPilot > 0) {
      add('critical', 'other_clinic_enabled', `${s.platform.clinicsEnabledOtherThanPilot} clínica(s) além da piloto com o módulo ligado`);
    }
    if (!s.pilot.moduleEnabled) add('info', 'pilot_module_off', 'módulo da piloto desligado (reversão ou pausa)');
    if (s.pilot.premiumDenial !== null) {
      add('alert', 'pilot_commercial_denial', `assinatura da piloto sem direito a Convênios agora: ${s.pilot.premiumDenial}`);
    }
  }
  if (s.tiss.guidesOutsidePilot > 0 || s.tiss.batchesOutsidePilot > 0) {
    add('critical', 'tiss_outside_pilot', `guias fora da piloto: ${s.tiss.guidesOutsidePilot}; lotes: ${s.tiss.batchesOutsidePilot}`);
  }

  // Intercâmbio externo: B5 não homologado; nada sai por conector e nenhuma credencial de webservice entra.
  if (s.tiss.connectorSends > 0) add('critical', 'connector_send', `${s.tiss.connectorSends} lote(s) com envio pelo conector`);
  if (s.tiss.insurerWebserviceCredentials > 0) {
    add('critical', 'webservice_credential', `${s.tiss.insurerWebserviceCredentials} credencial(is) de webservice de operadora gravada(s)`);
  }

  // Financeiro e filas: investigar, nunca corrigir à mão.
  if (s.tiss.ledgerDriftRows > 0) add('alert', 'ledger_drift', `${s.tiss.ledgerDriftRows} linha(s) em hi_ledger_drift`);
  if (s.outbox.tissFailedSince > 0) add('alert', 'tiss_outbox_failed', `${s.outbox.tissFailedSince} evento(s) TISS com falha no outbox`);
  if (s.outbox.tissPendingOld > 0) add('alert', 'tiss_outbox_stuck', `${s.outbox.tissPendingOld} evento(s) TISS pendente(s) há mais de 5 min`);
  if (s.outbox.failedSince > s.outbox.tissFailedSince) {
    add('alert', 'outbox_failed', `${s.outbox.failedSince - s.outbox.tissFailedSince} evento(s) não TISS com falha no outbox`);
  }
  if (s.outbox.pendingOld > s.outbox.tissPendingOld) {
    add('alert', 'outbox_stuck', `${s.outbox.pendingOld - s.outbox.tissPendingOld} evento(s) não TISS pendente(s) há mais de 5 min`);
  }
  if (s.crons.withError.length > 0) add('alert', 'cron_error', `heartbeat com erro: ${s.crons.withError.join(', ')}`);

  add('info', 'activity', `guias no período: ${s.tiss.guidesSince}; lotes no período: ${s.tiss.batchesSince}`);
  return out;
}

/** Código de saída do executor: 0 sem achado acima de info, 2 com alerta, 3 com crítico. */
export function exitCodeFor(findings: readonly Finding[]): 0 | 2 | 3 {
  if (findings.some((f) => f.severity === 'critical')) return 3;
  if (findings.some((f) => f.severity === 'alert')) return 2;
  return 0;
}

/** `--nome valor` da linha de comando; recusa valor ausente ou que pareça outra opção. */
export function argValue(argv: readonly string[], name: string): string | null {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw new Error(`${name} precisa de um valor`);
  return v;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/u;

export interface MonitorArgs {
  expectedRef: string;
  clinicId: string | null;
  since: string;
  expectedLedgerRows: number | null;
  out: string | null;
}

export function parseMonitorArgs(argv: readonly string[]): MonitorArgs {
  const expectedRef = argValue(argv, '--expected-ref');
  if (!expectedRef || !/^[a-z0-9]{20}$/u.test(expectedRef)) throw new Error('--expected-ref <ref do projeto Supabase> é obrigatório');
  const clinicId = argValue(argv, '--clinic');
  if (clinicId !== null && !UUID.test(clinicId)) throw new Error('--clinic precisa ser um UUID');
  const since = argValue(argv, '--since');
  if (!since || !ISO.test(since) || Number.isNaN(Date.parse(since))) throw new Error('--since <instante UTC ISO> é obrigatório');
  const ledger = argValue(argv, '--expect-ledger');
  if (ledger !== null && !/^\d{1,4}$/u.test(ledger)) throw new Error('--expect-ledger precisa ser um número');
  return {
    expectedRef,
    clinicId,
    since: new Date(Date.parse(since)).toISOString(),
    expectedLedgerRows: ledger === null ? null : Number(ledger),
    out: argValue(argv, '--out'),
  };
}
