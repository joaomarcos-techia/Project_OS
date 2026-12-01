/**
 * superAdminAction: AAL2 antes de tudo, registro em super_admin_actions na MESMA transação da ação, payload
 * sanitizado e, quando pedido, completado pelo resultado (estado anterior e posterior).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  requireUser: vi.fn(),
  values: vi.fn(),
  transaction: vi.fn(),
  emit: vi.fn(),
}));
vi.mock('@/lib/auth/tenant-context', () => ({ requireSuperAdmin: m.requireSuperAdmin, requireUser: m.requireUser }));
vi.mock('@/lib/db', () => ({ dbAdmin: { transaction: m.transaction } }));
vi.mock('@/lib/db/schema/infra/super-admin', () => ({ superAdminActions: { name: 'super_admin_actions' } }));
vi.mock('@/lib/observability/metrics', () => ({ metrics: { emit: m.emit } }));

import { superAdminAction } from './super-admin';

const ADMIN = '00000000-0000-4000-8000-00000000a001';
const rc = { ip: '10.0.0.1', userAgent: 'vitest', requestId: 'r1', correlationId: null } as never;
const tx = { insert: () => ({ values: m.values }) };

beforeEach(() => {
  vi.clearAllMocks();
  m.requireSuperAdmin.mockResolvedValue(undefined);
  m.requireUser.mockResolvedValue({ userId: ADMIN, isSuperAdmin: true });
  m.values.mockResolvedValue(undefined);
  m.transaction.mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
});

describe('superAdminAction', () => {
  it('sem super admin AAL2: nada abre transação', async () => {
    m.requireSuperAdmin.mockRejectedValueOnce(new Error('Requer super_admin'));
    await expect(superAdminAction({ action: 'x', targetClinicId: null, payload: {}, requestContext: rc }, async () => 1)).rejects.toThrow();
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it('grava responsável, ação, alvo, IP e payload sanitizado depois da ação, na mesma transação', async () => {
    const out = await superAdminAction(
      { action: 'demo', targetClinicId: null, payload: { reason: 'motivo', token: 'segredo' }, requestContext: rc },
      async () => 'ok',
    );
    expect(out).toBe('ok');
    expect(m.values).toHaveBeenCalledWith({
      superAdminId: ADMIN,
      action: 'demo',
      targetClinicId: null,
      payload: { reason: 'motivo', token: '[REDACTED]' },
      ipAddress: '10.0.0.1',
      userAgent: 'vitest',
    });
  });

  it('resultPayload acrescenta o estado anterior e posterior ao payload', async () => {
    await superAdminAction(
      {
        action: 'demo',
        targetClinicId: null,
        payload: { key: 'k', reason: 'motivo' },
        resultPayload: (r: { previous: boolean; now: boolean }) => ({ before: r.previous, after: r.now }),
        requestContext: rc,
      },
      async () => ({ previous: false, now: true }),
    );
    expect(m.values.mock.calls[0]![0].payload).toEqual({ key: 'k', reason: 'motivo', before: false, after: true });
  });

  it('sem resultPayload, o payload vai exatamente como veio (contrato anterior)', async () => {
    await superAdminAction({ action: 'demo', targetClinicId: null, payload: ['a', 'b'], requestContext: rc }, async () => null);
    expect(m.values.mock.calls[0]![0].payload).toEqual(['a', 'b']);
  });

  it('falha ao gravar o registro derruba a ação (a transação não confirma) e não emite métrica', async () => {
    m.values.mockRejectedValueOnce(new Error('insert falhou'));
    await expect(
      superAdminAction({ action: 'demo', targetClinicId: null, payload: {}, requestContext: rc }, async () => 'feito'),
    ).rejects.toThrow('insert falhou');
    expect(m.emit).not.toHaveBeenCalled();
  });

  it('falha da ação: nenhum registro é gravado', async () => {
    await expect(
      superAdminAction({ action: 'demo', targetClinicId: null, payload: {}, requestContext: rc }, async () => {
        throw new Error('ação falhou');
      }),
    ).rejects.toThrow('ação falhou');
    expect(m.values).not.toHaveBeenCalled();
  });
});
