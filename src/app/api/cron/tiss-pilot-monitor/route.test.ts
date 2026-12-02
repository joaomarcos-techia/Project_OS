import { beforeEach, describe, expect, it, vi } from 'vitest';

const { runMonitor, heartbeat, emit, capture, execute, envState } = vi.hoisted(() => ({
  runMonitor: vi.fn(),
  heartbeat: vi.fn(),
  emit: vi.fn(),
  capture: vi.fn(),
  execute: vi.fn(),
  envState: {
    value: {
      CRON_SECRET: 'c'.repeat(32),
      CRON_SECRET_DESTRUCTIVE: undefined as string | undefined,
      OUTBOX_CRON_ALLOW_NON_VERCEL: true,
      NODE_ENV: 'test',
    },
  },
}));

vi.mock('@/lib/operations/tiss-pilot-monitor-run', () => ({ runPilotMonitor: runMonitor }));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute, $client: { begin: vi.fn() } } }));
vi.mock('@/lib/cron-heartbeat', () => ({ recordHeartbeat: heartbeat }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit } }));
vi.mock('@/lib/observability/capture', () => ({ captureBackgroundError: capture }));
vi.mock('@/lib/env', () => ({
  get env() {
    return envState.value;
  },
  assertCronRuntimeReady: vi.fn(),
}));

import { GET } from './route';

const PILOT = '11111111-1111-4111-8111-111111111111';
const request = (secret?: string) =>
  new Request('https://localhost/api/cron/tiss-pilot-monitor', {
    headers: secret ? { authorization: `Bearer ${secret}`, 'x-request-id': 'req-cron' } : {},
  });

const base = {
  day: null,
  windowComplete: false,
  t0: null,
  worst: 0 as const,
  result: 'ok' as const,
  findings: [{ severity: 'info' as const, code: 'activity' }],
  activity: { guidesSinceT0: 0, batchesSinceT0: 0 },
};

describe('cron do monitor do piloto TISS', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    heartbeat.mockResolvedValue(undefined);
    execute.mockResolvedValue([]);
  });

  it.each([undefined, 'x'.repeat(32)])(
    'nega bearer ausente ou errado antes de ler o banco',
    async (secret) => {
      const res = await GET(request(secret));
      expect(res.status).toBe(401);
      expect(runMonitor).not.toHaveBeenCalled();
    },
  );

  it('sem clínica ligada: heartbeat skipped, sem evento no Sentry', async () => {
    runMonitor.mockResolvedValueOnce({ ...base, mode: 'aguardando_ativacao' });
    const res = await GET(request('c'.repeat(32)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      mode: 'aguardando_ativacao',
      result: 'ok',
      codes: [],
    });
    expect(heartbeat).toHaveBeenCalledWith(
      'tiss-pilot-monitor',
      'skipped',
      expect.objectContaining({ mode: 'aguardando_ativacao' }),
    );
    expect(capture).not.toHaveBeenCalled();
  });

  it('alerta na piloto: evento no Sentry pelo fluxo da manutenção TISS, sem id de clínica', async () => {
    runMonitor.mockImplementationOnce(
      async (deps: { recordDaily: (r: unknown) => Promise<void> }) => {
        await deps.recordDaily({
          clinicId: PILOT,
          date: '2026-12-10',
          metrics: {
            'tiss_pilot_monitor.runs': { mode: 'inc', value: 1 },
            'tiss_pilot_monitor.worst': { mode: 'max', value: 2 },
            'tiss_pilot_monitor.guides_since_t0': { mode: 'set', value: 3 },
          },
        });
        return {
          ...base,
          mode: 'piloto',
          day: 3,
          worst: 2,
          result: 'alerta',
          findings: [{ severity: 'alert', code: 'tiss_outbox_failed' }],
        };
      },
    );
    const res = await GET(request('c'.repeat(32)));
    const body = await res.json();
    expect(body).toMatchObject({
      mode: 'piloto',
      day: 3,
      result: 'alerta',
      codes: ['tiss_outbox_failed'],
    });
    expect(JSON.stringify(body)).not.toContain(PILOT);
    expect(execute).toHaveBeenCalledTimes(3);
    expect(capture).toHaveBeenCalledOnce();
    const [err, ctx] = capture.mock.calls[0]!;
    expect(ctx).toEqual({ flow: 'cron.insurance-maintenance.pilot-monitor' });
    expect(String((err as Error).message)).not.toContain(PILOT);
    expect(heartbeat).toHaveBeenCalledWith(
      'tiss-pilot-monitor',
      'success',
      expect.objectContaining({ result: 'alerta' }),
    );
  });
});
