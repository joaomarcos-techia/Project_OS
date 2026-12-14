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
  send: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute: m.dbAdminExecute } }));
vi.mock('@/lib/db/tenant', () => ({ withTenant: m.withTenant }));
vi.mock('@/lib/observability/logger', () => ({
  logger: { error: m.error, warn: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/email/resend', () => ({ sendTransactionalEmail: m.send }));
vi.mock('@/lib/platform-settings', () => ({ getPlatformSetting: async () => true }));
vi.mock('@/lib/trial-access', () => ({ assertTrialPaidFeature: vi.fn() }));

const { changePartnerSeat, deliverPartnerRecoveryNotice } = await import('./partner-seats');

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

describe('avisos da recuperação assistida', () => {
  const requestId = '33333333-3333-4333-8333-333333333333';
  const partner_id = '44444444-4444-4444-8444-444444444444';
  const clinicId = '55555555-5555-4555-8555-555555555555';
  const contact = { id: partner_id, email: 'sintetico@example.invalid' };
  it('não envia se a clínica perdeu o vínculo após o enfileiramento', async () => {
    m.dbAdminExecute.mockResolvedValueOnce([{ partner_id }]).mockResolvedValueOnce([]);
    await deliverPartnerRecoveryNotice(clinicId, { requestId, recipient: 'clinic' });
    expect(m.send).not.toHaveBeenCalled();
  });
  it('não envia antes da conclusão', async () => {
    await expect(
      deliverPartnerRecoveryNotice(clinicId, { requestId, recipient: 'partner' }),
    ).rejects.toThrow('not_completed');
    expect(m.send).not.toHaveBeenCalled();
  });
  it('propaga indisponibilidade para a fila e repete a mesma chave, sem endereço no conteúdo', async () => {
    m.send.mockRejectedValueOnce(new Error('fila indisponível'));
    const send = () => {
      m.dbAdminExecute.mockResolvedValueOnce([{ partner_id }]).mockResolvedValueOnce([contact]);
      return deliverPartnerRecoveryNotice(clinicId, { requestId, recipient: 'partner' });
    };
    await expect(send()).rejects.toThrow('fila indisponível');
    await send();
    expect(m.send).toHaveBeenCalledTimes(2);
    expect(m.send.mock.calls[1]).toEqual(m.send.mock.calls[0]);
    expect(m.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: contact.email,
        text: expect.not.stringContaining(contact.email),
        idempotencyKey: expect.stringContaining(requestId),
      }),
    );
  });
});
