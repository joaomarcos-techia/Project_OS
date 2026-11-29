import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Daily from '@/lib/db/audit-anchor-daily';

const h = vi.hoisted(() => ({
  env: {
    AUDIT_ANCHOR_SEAL_ENABLED: false as boolean,
    AUDIT_ANCHOR_TSA_URLS: undefined as string | undefined,
    AUDIT_SEAL_COPY_TO: 'copia@example.invalid' as string | undefined,
    AUDIT_ANCHOR_SEAL_PRODUCTION_GO: undefined as string | undefined,
    VERCEL_ENV: undefined as string | undefined,
  },
  begin: vi.fn(),
  heartbeat: vi.fn(),
  emit: vi.fn(),
  runDailySeal: vi.fn(),
  send: vi.fn(),
}));

vi.mock('@/lib/http/cron', () => ({ withCron: (_o: unknown, handler: unknown) => handler }));
vi.mock('@/lib/cron-heartbeat', () => ({ recordHeartbeat: h.heartbeat }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: h.emit } }));
vi.mock('@/lib/observability/logger', () => ({ logger: { error: vi.fn() } }));
vi.mock('@/lib/env', () => ({ env: h.env }));
vi.mock('@/lib/db', () => ({ dbAdmin: { $client: { begin: h.begin } } }));
vi.mock('@/lib/email/resend', () => ({ sendTransactionalEmail: h.send }));
vi.mock('@/lib/storage/audit-seals', () => ({
  supabaseAuditSealStore: () => ({ recent: vi.fn(), store: vi.fn() }),
}));
vi.mock('@/lib/db/audit-anchor-daily', async (orig) => ({
  ...(await orig<typeof Daily>()),
  runDailySeal: h.runDailySeal,
}));

import { GET } from './route';

const req = () => new Request('http://localhost/api/cron/audit-anchor-seal');

describe('cron audit-anchor-seal (S5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = false;
    h.env.AUDIT_ANCHOR_TSA_URLS = undefined;
    h.env.AUDIT_ANCHOR_SEAL_PRODUCTION_GO = undefined;
    h.env.VERCEL_ENV = undefined;
    h.env.AUDIT_SEAL_COPY_TO = 'copia@example.invalid';
  });

  it('Production com a flag ligada mas SEM o GO do release TISS: não roda (dado real só depois do rollout)', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.env.VERCEL_ENV = 'production';
    const res = await GET(req());
    expect(await res.json()).toEqual({ ok: true, status: 'awaiting_production_go' });
    expect(h.runDailySeal).not.toHaveBeenCalled();
    expect(h.begin).not.toHaveBeenCalled();
    expect(h.heartbeat).toHaveBeenCalledWith('audit-anchor-seal', 'skipped', {
      reason: 'awaiting_production_go',
    });
  });

  it('Production com a flag e o GO do release: roda; Preview não exige o GO', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.runDailySeal.mockResolvedValue({
      status: 'already_sealed',
      day: '2026-11-27',
      divergences: [],
    });
    h.env.VERCEL_ENV = 'production';
    h.env.AUDIT_ANCHOR_SEAL_PRODUCTION_GO = 'release-tiss-2027-01-15';
    expect((await GET(req())).status).toBe(200);
    h.env.VERCEL_ENV = 'preview';
    h.env.AUDIT_ANCHOR_SEAL_PRODUCTION_GO = undefined;
    expect((await GET(req())).status).toBe(200);
    expect(h.runDailySeal).toHaveBeenCalledTimes(2);
  });

  it('destino da cópia fora do formato: a cópia falha (nunca envia para endereço inválido)', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.env.AUDIT_SEAL_COPY_TO = 'sem-arroba';
    h.runDailySeal.mockImplementation(async (deps) => {
      await expect(deps.copy({ day: '2026-11-27' } as never)).rejects.toThrow(/destino válido/u);
      return { status: 'already_sealed', day: '2026-11-27', divergences: [] };
    });
    await GET(req());
    expect(h.send).not.toHaveBeenCalled();
  });

  it('desligado por padrão: não lê o banco nem pede carimbo; heartbeat "skipped"', async () => {
    const res = await GET(req());
    expect(await res.json()).toEqual({ ok: true, status: 'disabled' });
    expect(h.runDailySeal).not.toHaveBeenCalled();
    expect(h.heartbeat).toHaveBeenCalledWith('audit-anchor-seal', 'skipped', {
      reason: 'disabled',
    });
  });

  it('ligado: consulta só de leitura, DigiCert e Sectigo por padrão, e a cópia vai por e-mail sem dado da trilha', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.begin.mockImplementation(
      async (mode: string, fn: (tx: { unsafe: () => unknown }) => unknown) => {
        expect(mode).toBe('read only');
        return fn({ unsafe: () => [] });
      },
    );
    h.runDailySeal.mockImplementation(async (deps) => {
      expect(deps.tsaUrls).toEqual([
        'http://timestamp.digicert.com',
        'http://timestamp.sectigo.com',
      ]);
      await deps.query('SELECT 1', []);
      await deps.copy({
        version: 'qoro/audit-daily-seal/v1',
        day: '2026-11-27',
        anchors: {},
        seal: {
          version: 'qoro/audit-seal/v1',
          statement: 's',
          digest: 'd'.repeat(64),
          heads: [],
          tokens: [],
        },
        verified: [],
      });
      return {
        status: 'sealed',
        day: '2026-11-27',
        days: 1,
        tokens: 2,
        tsaFailures: [],
        copyFailed: false,
        divergences: [],
      };
    });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(h.begin).toHaveBeenCalledTimes(1);
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'copia@example.invalid',
        idempotencyKey: 'audit-seal:2026-11-27',
      }),
    );
    expect(h.heartbeat).toHaveBeenCalledWith(
      'audit-anchor-seal',
      'success',
      expect.objectContaining({ tokens: 2 }),
    );
  });

  it('dia selado mudou no banco: alerta de divergência, heartbeat de erro e 500', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.runDailySeal.mockResolvedValue({
      status: 'already_sealed',
      day: '2026-11-27',
      divergences: [
        {
          trail: 'clinic_audit',
          day: '2026-11-26',
          storedDigest: 'a',
          currentDigest: 'b',
          storedCount: 2,
          currentCount: 1,
        },
      ],
    });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(h.emit).toHaveBeenCalledWith('audit.anchor.divergence', {
      count: 1,
      days: 'clinic_audit:2026-11-26',
    });
    expect(h.heartbeat).toHaveBeenCalledWith(
      'audit-anchor-seal',
      'error',
      expect.objectContaining({ divergences: 1 }),
    );
  });

  it('sem nenhum carimbo válido: falha relatada, nada a guardar', async () => {
    h.env.AUDIT_ANCHOR_SEAL_ENABLED = true;
    h.env.AUDIT_ANCHOR_TSA_URLS = 'https://tsa.example.invalid';
    h.runDailySeal.mockImplementation(async (deps) => {
      expect(deps.tsaUrls).toEqual(['https://tsa.example.invalid']);
      return { status: 'failed', reason: 'no_token', tsaFailures: ['x'], divergences: [] };
    });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(h.emit).toHaveBeenCalledWith('audit.anchor.seal_failed', {
      reason: 'no_token',
      tsaFailures: 1,
    });
  });
});
