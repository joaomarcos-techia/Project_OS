import { describe, expect, it } from 'vitest';

import {
  argValue,
  evaluatePilotSnapshot,
  exitCodeFor,
  parseMonitorArgs,
  type PilotSnapshot,
} from '../../../scripts/ops/tiss-pilot-monitor-rules';

const PILOT = '11111111-1111-4111-8111-111111111111';
const REF = 'abcdefghijklmnopqrst';

/** Estado inerte de 01/12/2026 (antes de qualquer ativação). */
function inert(): PilotSnapshot {
  return {
    ledgerRows: 175,
    expectedLedgerRows: 175,
    db: { longTransactions: 0, lockWaiters: 0, invalidIndexes: 0, publicTablesWithoutRls: 0, runtimeBypassRls: false },
    trails: { status: 'ok', reasons: {} },
    platform: { conveniosAvailable: false, clinicsEnabled: 0, clinicsEnabledOtherThanPilot: 0 },
    pilot: null,
    tiss: {
      guidesOutsidePilot: 0,
      batchesOutsidePilot: 0,
      connectorSends: 0,
      insurerWebserviceCredentials: 0,
      ledgerDriftRows: 0,
      guidesSince: 0,
      batchesSince: 0,
    },
    outbox: { tissPendingOld: 0, tissFailedSince: 0, failedSince: 0, pendingOld: 0 },
    crons: { withError: [] },
  };
}

/** Piloto ligado só na clínica aprovada, com atividade normal. */
function activePilot(): PilotSnapshot {
  const s = inert();
  s.platform = { conveniosAvailable: true, clinicsEnabled: 1, clinicsEnabledOtherThanPilot: 0 };
  s.pilot = { moduleEnabled: true, premiumDenial: null };
  s.tiss.guidesSince = 4;
  s.tiss.batchesSince = 1;
  return s;
}

const codes = (s: PilotSnapshot) => evaluatePilotSnapshot(s).map((f) => `${f.severity}:${f.code}`);

describe('monitor do piloto TISS — regras (P15.8/P15.9)', () => {
  it('estado inerte de Production: só o registro informativo, saída 0', () => {
    const f = evaluatePilotSnapshot(inert());
    expect(f.map((x) => x.code)).toEqual(['activity']);
    expect(exitCodeFor(f)).toBe(0);
  });

  it('piloto ativo e isolado: saída 0', () => {
    expect(codes(activePilot())).toEqual(['info:activity']);
    expect(exitCodeFor(evaluatePilotSnapshot(activePilot()))).toBe(0);
  });

  it('módulo ligado sem ativação registrada é crítico; disponibilidade ligada sozinha é alerta', () => {
    const s = inert();
    s.platform.clinicsEnabled = 1;
    expect(codes(s)).toContain('critical:module_enabled_without_go');
    const t = inert();
    t.platform.conveniosAvailable = true;
    expect(codes(t)).toContain('alert:available_without_go');
    expect(exitCodeFor(evaluatePilotSnapshot(t))).toBe(2);
  });

  it('outra clínica ligada durante o piloto é crítico (isolamento)', () => {
    const s = activePilot();
    s.platform.clinicsEnabledOtherThanPilot = 1;
    expect(codes(s)).toContain('critical:other_clinic_enabled');
    expect(exitCodeFor(evaluatePilotSnapshot(s))).toBe(3);
  });

  it('guia ou lote fora da piloto é crítico', () => {
    const s = activePilot();
    s.tiss.batchesOutsidePilot = 1;
    expect(codes(s)).toContain('critical:tiss_outside_pilot');
  });

  it('envio pelo conector ou credencial de webservice é crítico (B5 sem homologação)', () => {
    const s = activePilot();
    s.tiss.connectorSends = 1;
    expect(codes(s)).toContain('critical:connector_send');
    const t = activePilot();
    t.tiss.insurerWebserviceCredentials = 1;
    expect(codes(t)).toContain('critical:webservice_credential');
  });

  it('trilha degradada, tabela sem RLS, BYPASSRLS e ledger mudado são críticos', () => {
    const s = activePilot();
    s.trails = { status: 'degraded', reasons: { clinic: 'trigger_disabled' } };
    s.db.publicTablesWithoutRls = 1;
    s.db.runtimeBypassRls = true;
    s.ledgerRows = 176;
    expect(codes(s)).toEqual(
      expect.arrayContaining([
        'critical:audit_trail_degraded',
        'critical:rls_missing',
        'critical:runtime_bypassrls',
        'critical:ledger_changed',
      ]),
    );
  });

  it('ledger sem expectativa declarada não gera achado', () => {
    const s = activePilot();
    s.expectedLedgerRows = null;
    s.ledgerRows = 176;
    expect(codes(s)).not.toContain('critical:ledger_changed');
  });

  it('divergência no livro, falha TISS no outbox, cron com erro e perda do direito comercial são alertas', () => {
    const s = activePilot();
    s.tiss.ledgerDriftRows = 2;
    s.outbox.tissFailedSince = 1;
    s.outbox.failedSince = 1;
    s.crons.withError = ['outbox'];
    s.pilot = { moduleEnabled: true, premiumDenial: 'payment_pending' };
    const c = codes(s);
    expect(c).toEqual(
      expect.arrayContaining(['alert:ledger_drift', 'alert:tiss_outbox_failed', 'alert:cron_error', 'alert:pilot_commercial_denial']),
    );
    expect(c).not.toContain('alert:outbox_failed');
    expect(exitCodeFor(evaluatePilotSnapshot(s))).toBe(2);
  });

  it('falha não TISS no outbox aparece separada', () => {
    const s = activePilot();
    s.outbox.failedSince = 3;
    s.outbox.tissFailedSince = 1;
    expect(evaluatePilotSnapshot(s).find((f) => f.code === 'outbox_failed')?.detail).toMatch(/^2 /u);
  });

  it('módulo da piloto desligado (reversão) é só registro', () => {
    const s = activePilot();
    s.pilot = { moduleEnabled: false, premiumDenial: null };
    s.platform.clinicsEnabled = 0;
    expect(codes(s)).toContain('info:pilot_module_off');
    expect(exitCodeFor(evaluatePilotSnapshot(s))).toBe(0);
  });
});

describe('monitor do piloto TISS — argumentos', () => {
  it('exige ref e instante; aceita clínica e ledger esperado', () => {
    const a = parseMonitorArgs(['--expected-ref', REF, '--since', '2026-12-08T13:00Z', '--clinic', PILOT, '--expect-ledger', '175']);
    expect(a).toEqual({ expectedRef: REF, clinicId: PILOT, since: '2026-12-08T13:00:00.000Z', expectedLedgerRows: 175, out: null });
  });

  it('sem clínica = modo antes da ativação', () => {
    expect(parseMonitorArgs(['--expected-ref', REF, '--since', '2026-12-01T09:51:23Z']).clinicId).toBeNull();
  });

  it('recusa ref, clínica, instante e ledger malformados', () => {
    expect(() => parseMonitorArgs(['--since', '2026-12-01T09:51Z'])).toThrow(/expected-ref/u);
    expect(() => parseMonitorArgs(['--expected-ref', REF])).toThrow(/since/u);
    expect(() => parseMonitorArgs(['--expected-ref', REF, '--since', 'ontem'])).toThrow(/since/u);
    expect(() => parseMonitorArgs(['--expected-ref', REF, '--since', '2026-12-01T09:51Z', '--clinic', 'x'])).toThrow(/UUID/u);
    expect(() => parseMonitorArgs(['--expected-ref', REF, '--since', '2026-12-01T09:51Z', '--expect-ledger', 'a'])).toThrow(/número/u);
  });

  it('opção sem valor é recusada', () => {
    expect(() => argValue(['--clinic', '--since'], '--clinic')).toThrow(/valor/u);
    expect(argValue(['--x', '1'], '--y')).toBeNull();
  });
});
