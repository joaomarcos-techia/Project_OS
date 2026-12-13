/**
 * C9: retirar o último vínculo também recolhe o login de banco da conta. A regra de quem perde o login é do
 * banco (`partner_internal.login_recolhe`, provada em `scripts/security/partner-api-db.ts`); aqui se prova
 * quando o servidor a chama e que a falha dela não desfaz a retirada.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  withTenant: vi.fn(),
  dbAdminExecute: vi.fn(),
  error: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: m.dbAdminExecute } }));
vi.mock('@/lib/db/tenant', () => ({ withTenant: m.withTenant }));
vi.mock('@/lib/observability/logger', () => ({
  logger: { error: m.error, warn: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/email/resend', () => ({ sendTransactionalEmail: vi.fn() }));
vi.mock('@/lib/platform-settings', () => ({ getPlatformSetting: async () => true }));
vi.mock('@/lib/trial-access', () => ({ assertTrialPaidFeature: vi.fn() }));

const { changePartnerSeat } = await import('./partner-seats');

const command = {
  clinicId: 'clinica',
  actorUserId: 'ator',
  idempotencyKey: 'chave',
  linkId: 'vinculo',
};

beforeEach(() => {
  vi.resetAllMocks();
  m.withTenant.mockResolvedValue(undefined);
  m.dbAdminExecute.mockResolvedValue([]);
});

describe('recolhimento do login ao retirar acesso', () => {
  it('revogar recolhe depois de a retirada ser confirmada', async () => {
    const order: string[] = [];
    m.withTenant.mockImplementation(async () => void order.push('retirada'));
    m.dbAdminExecute.mockImplementation(async (query: unknown) => {
      const recolhe = JSON.stringify(query).includes('login_recolhe');
      const marca = JSON.stringify(query).includes('UPDATE auth.users') ? 'tira a marca' : '';
      order.push(recolhe ? 'recolhe' : marca || 'contas a desmarcar');
      return recolhe ? [{ n: 0 }] : [];
    });
    await changePartnerSeat({ ...command, change: 'revogar' });
    expect(order).toEqual(['retirada', 'recolhe', 'tira a marca', 'contas a desmarcar']);
  });

  it.each(['suspender', 'cancelar', 'reativar'] as const)('%s não recolhe', async (change) => {
    await changePartnerSeat({ ...command, change });
    expect(m.dbAdminExecute).not.toHaveBeenCalled();
  });

  it('retirada recusada pelo banco não chama o recolhimento', async () => {
    m.withTenant.mockRejectedValue(new Error('recusada'));
    await expect(changePartnerSeat({ ...command, change: 'revogar' })).rejects.toThrow('recusada');
    expect(m.dbAdminExecute).not.toHaveBeenCalled();
  });

  it('falha no recolhimento fica registrada e não desfaz a retirada', async () => {
    m.dbAdminExecute.mockRejectedValue(new Error('banco fora'));
    await expect(changePartnerSeat({ ...command, change: 'revogar' })).resolves.toBeUndefined();
    expect(m.error).toHaveBeenCalledWith('identity.partner_seats.login_retire_failed', {
      errorName: 'Error',
    });
  });
});
