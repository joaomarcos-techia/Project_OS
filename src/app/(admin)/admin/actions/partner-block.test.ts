import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ guard: vi.fn(), block: vi.fn(), alert: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/observability/logger', () => ({ logger: { error: m.alert } }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireSuperAdmin: m.guard,
  requireUser: async () => ({ userId: '11111111-1111-4111-8111-111111111111' }),
  AuthError: class AuthError extends Error {},
}));
vi.mock('../_lib/partner-block', () => ({
  blockPartner: m.block,
  BlockDenied: class BlockDenied extends Error {},
}));

import { AuthError } from '@/lib/auth/tenant-context';
import { BlockDenied } from '../_lib/partner-block';
import { partnerBlockAction } from './partner-block';

const actor = '11111111-1111-4111-8111-111111111111';
const partner = '22222222-2222-4222-8222-222222222222';
function submit(id = partner, reason = '  Acesso indevido  ', duplicate?: string) {
  const form = new FormData();
  form.set('partnerId', id);
  form.set('reason', reason);
  if (duplicate) form.append(duplicate, 'outro');
  return partnerBlockAction('initial', form);
}

describe('bloqueio de conta exclusiva de parceiro', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.guard.mockResolvedValue(undefined);
  });
  it('exige super admin com AAL2 antes da operação', async () => {
    m.guard.mockRejectedValueOnce(new AuthError('MFA', 'forbidden', 403, 'MFA_REQUIRED'));
    expect(await submit()).toBe('denied');
    expect(m.block).not.toHaveBeenCalled();
  });
  it.each([
    ['errado', 'Motivo', undefined],
    [partner, ' ', undefined],
    [partner, 'x'.repeat(201), undefined],
    [partner, 'Motivo', 'partnerId'],
    [partner, 'Motivo', 'reason'],
  ])('exige alvo e motivo únicos e válidos no formulário %#', async (id, reason, duplicate) => {
    expect(await submit(id, reason, duplicate)).toBe('invalid');
    expect(m.block).not.toHaveBeenCalled();
  });
  it('recusa o próprio operador e uma conta de equipe', async () => {
    expect(await submit(actor)).toBe('denied');
    expect(m.block).not.toHaveBeenCalled();
    m.block.mockRejectedValueOnce(new BlockDenied());
    expect(await submit()).toBe('denied');
  });
  it.each(['pending', 'blocked'])(
    'distingue o resultado %s sem expor os dados da conta',
    async (state) => {
      m.block.mockResolvedValueOnce(state);
      expect(await submit()).toBe(state);
      expect(m.block).toHaveBeenCalledWith(partner, actor, 'Acesso indevido', expect.any(Object));
    },
  );
  it('não expõe o alvo, o motivo nem os detalhes do erro no alerta', async () => {
    m.block.mockRejectedValueOnce(new Error('dados da conta'));
    expect(await submit()).toBe('unavailable');
    expect(m.alert.mock.calls).toEqual([
      ['identity.partner_block.unavailable', { errorName: 'Error' }],
    ]);
  });
});
