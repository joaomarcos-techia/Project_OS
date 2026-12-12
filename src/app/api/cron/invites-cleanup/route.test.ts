import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  execute: vi.fn(),
  reconcile: vi.fn(),
  heartbeat: vi.fn(),
  emit: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('@/lib/http/cron', () => ({ withCron: (_o: unknown, handler: unknown) => handler }));
vi.mock('@/lib/cron-heartbeat', () => ({ recordHeartbeat: h.heartbeat }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: h.emit } }));
vi.mock('@/lib/observability/capture', () => ({ captureBackgroundError: h.capture }));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: h.execute } }));
vi.mock('@/contexts/identity/internal/partner-reconcile', () => ({
  reconcilePartnerAccounts: h.reconcile,
}));

import { GET } from './route';

const req = () => new Request('http://localhost/api/cron/invites-cleanup');
const ok = {
  partnerAccountsRemoved: 1,
  partnerAccountsFailed: 0,
  partnerAccountsCancelled: 0,
  partnerAccountsRecovered: 0,
};

describe('cron invites-cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.execute.mockResolvedValue([]);
  });

  it('sem falha na reconciliação: 200 e heartbeat de sucesso com as contagens', async () => {
    h.reconcile.mockResolvedValue(ok);
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, ...ok });
    expect(h.heartbeat).toHaveBeenCalledWith(
      'invites-cleanup',
      'success',
      expect.objectContaining(ok),
    );
    expect(h.capture).not.toHaveBeenCalled();
  });

  it('falha ao reconciliar conta de parceiro: 500, heartbeat de erro e aviso ao Sentry', async () => {
    h.reconcile.mockResolvedValue({ ...ok, partnerAccountsFailed: 2 });
    const res = await GET(req());
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, partnerAccountsFailed: 2 });
    expect(h.heartbeat).toHaveBeenCalledWith('invites-cleanup', 'error', expect.anything());
    expect(h.heartbeat).not.toHaveBeenCalledWith('invites-cleanup', 'success', expect.anything());
    expect(h.capture).toHaveBeenCalledTimes(1);
  });
});
