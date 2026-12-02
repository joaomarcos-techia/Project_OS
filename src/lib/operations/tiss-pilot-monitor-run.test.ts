import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db/append-only-barrier', () => ({
  appendOnlyHealth: vi.fn(async () => ({ status: 'ok', reasons: {} })),
}));

import { runPilotMonitor, type DailyRecord } from './tiss-pilot-monitor-run';
import type { ReadOnlyRunner, ReadTx, Row } from './tiss-pilot-snapshot';

const PILOT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-10T12:00:00Z');

interface FakeState {
  enabled: Array<{ id: string; enabled_at: Date | null }>;
  available: boolean;
  guides: number;
  batches: number;
  connector: number;
  failOn: RegExp | null;
}

/** Banco falso: responde pelo texto do SQL; nada escreve. */
function fakeRunner(state: FakeState): ReadOnlyRunner {
  const answer = (text: string, values: unknown[]): Row[] => {
    if (state.failOn?.test(text)) throw Object.assign(new Error('falha'), { code: '57014' });
    if (/order by enabled_at/u.test(text)) return state.enabled;
    if (/__drizzle_migrations/u.test(text)) return [{ c: 176 }];
    if (/pg_stat_activity/u.test(text)) return [{ longas: 0, espera: 0 }];
    if (/pg_index/u.test(text)) return [{ c: 0 }];
    if (/relrowsecurity/u.test(text)) return [{ c: 0 }];
    if (/pg_roles/u.test(text)) return [{ b: false }];
    if (/convenios\.available/u.test(text)) return [{ v: state.available }];
    if (/::int ligadas/u.test(text)) {
      return [
        {
          ligadas: state.enabled.length,
          outras: state.enabled.filter((r) => r.id !== values[0]).length,
        },
      ];
    }
    if (/select enabled from hi_clinic_settings where clinic_id/u.test(text)) return [{ e: true }];
    if (/qoro_premium_denial_for/u.test(text)) return [{ r: null }];
    if (/from hi_guides/u.test(text)) return [{ fora: 0, periodo: state.guides }];
    if (/from hi_batches/u.test(text)) {
      return [{ fora: 0, periodo: state.batches, conector: state.connector }];
    }
    if (/hi_insurer_credentials|hi_ledger_drift/u.test(text)) return [{ c: 0 }];
    if (/from outbox/u.test(text)) return [{ pend: 0, pend_tiss: 0, falha: 0, falha_tiss: 0 }];
    if (/trilha_clinica_tiss/u.test(text)) return [{ trilha_clinica_tiss: 0 }];
    if (/from cron_heartbeats/u.test(text)) return [];
    throw new Error(`consulta inesperada: ${text.slice(0, 60)}`);
  };
  const tx = ((strings: TemplateStringsArray, ...values: unknown[]) =>
    Promise.resolve().then(() => answer(strings.join('?'), values))) as unknown as ReadTx;
  tx.unsafe = () => Promise.resolve([]);
  return <T>(fn: (t: ReadTx) => Promise<T>) => fn(tx);
}

describe('monitor do piloto TISS pelo cron (P15.9)', () => {
  let state: FakeState;
  let recordDaily: ReturnType<typeof vi.fn<(r: DailyRecord) => Promise<void>>>;
  const run = () =>
    runPilotMonitor({
      run: fakeRunner(state),
      recordDaily,
      now: () => NOW,
      expectedLedgerRows: 176,
    });

  beforeEach(() => {
    state = { enabled: [], available: true, guides: 0, batches: 0, connector: 0, failOn: null };
    recordDaily = vi.fn(async () => undefined);
  });

  it('sem clínica ligada: aguarda a ativação, disponibilidade decidida não alerta e nada é gravado', async () => {
    const r = await run();
    expect(r).toMatchObject({
      mode: 'aguardando_ativacao',
      day: null,
      windowComplete: false,
      worst: 0,
      result: 'ok',
    });
    expect(r.findings.map((f) => f.code)).not.toContain('available_without_go');
    expect(recordDaily).not.toHaveBeenCalled();
  });

  it('com a piloto ligada: dia da janela pelo enabled_at, registro do dia e nenhum id no resultado', async () => {
    state.enabled = [{ id: PILOT, enabled_at: new Date('2026-12-08T00:00:00Z') }];
    state.guides = 4;
    state.batches = 1;
    const r = await run();
    expect(r).toMatchObject({
      mode: 'piloto',
      day: 3,
      windowComplete: false,
      worst: 0,
      t0: '2026-12-08T00:00:00.000Z',
    });
    expect(r.activity).toEqual({ guidesSinceT0: 4, batchesSinceT0: 1 });
    expect(JSON.stringify(r)).not.toContain(PILOT);
    expect(recordDaily).toHaveBeenCalledOnce();
    const rec = recordDaily.mock.calls[0]![0];
    expect(rec.clinicId).toBe(PILOT);
    expect(rec.date).toBe('2026-12-10');
    expect(rec.metrics['tiss_pilot_monitor.runs']).toEqual({ mode: 'inc', value: 1 });
    expect(rec.metrics['tiss_pilot_monitor.worst']).toEqual({ mode: 'max', value: 0 });
    expect(rec.metrics['tiss_pilot_monitor.guides_since_t0']).toEqual({ mode: 'set', value: 4 });
  });

  it('sete dias completos depois do T0 fecham a janela', async () => {
    state.enabled = [{ id: PILOT, enabled_at: new Date('2026-12-03T11:59:00Z') }];
    const r = await run();
    expect(r).toMatchObject({ day: 8, windowComplete: true });
  });

  it('duas clínicas ligadas: crítico, sem escolher piloto e sem gravar', async () => {
    state.enabled = [
      { id: PILOT, enabled_at: new Date('2026-12-08T00:00:00Z') },
      { id: OTHER, enabled_at: new Date('2026-12-09T00:00:00Z') },
    ];
    const r = await run();
    expect(r).toMatchObject({ mode: 'ambiguo', worst: 3, result: 'crítico' });
    expect(r.findings.map((f) => f.code)).toEqual(
      expect.arrayContaining(['pilot_ambiguous', 'module_enabled_without_go']),
    );
    expect(recordDaily).not.toHaveBeenCalled();
  });

  it('envio pelo conector na piloto é crítico e entra no registro do dia', async () => {
    state.enabled = [{ id: PILOT, enabled_at: new Date('2026-12-08T00:00:00Z') }];
    state.connector = 1;
    const r = await run();
    expect(r.worst).toBe(3);
    expect(r.findings).toContainEqual({ severity: 'critical', code: 'connector_send' });
    expect(recordDaily.mock.calls[0]![0].metrics['tiss_pilot_monitor.criticals']).toEqual({
      mode: 'inc',
      value: 1,
    });
  });

  it('um bloco que falha vira alerta check_failed, nunca silêncio', async () => {
    state.failOn = /from outbox/u;
    const r = await run();
    expect(r.worst).toBe(2);
    expect(r.findings).toContainEqual({ severity: 'alert', code: 'check_failed' });
  });
});
