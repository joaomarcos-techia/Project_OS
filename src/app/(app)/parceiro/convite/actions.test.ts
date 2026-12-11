import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  invite: vi.fn(),
  mfa: vi.fn(),
  sendCode: vi.fn(),
  setPassword: vi.fn(),
  mfaUserId: vi.fn(),
  verifyMfa: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  assertInviteAcceptAllowed: m.invite,
  assertMfaAllowed: m.mfa,
  getClientIp: () => '203.0.113.7',
}));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: vi.fn(),
  clearSupabaseSessionSelector: vi.fn(),
}));
vi.mock('@/contexts/identity/internal/partner-accept', () => ({
  inviteTokenHashHex: () => 'f'.repeat(64),
  sendPartnerCode: m.sendCode,
  setPartnerPassword: m.setPassword,
  partnerMfaUserId: m.mfaUserId,
  verifyPartnerMfa: m.verifyMfa,
}));

import { sendPartnerCodeAction, setPartnerPasswordAction, verifyPartnerMfaAction } from './actions';

const TOKEN = 'a'.repeat(64);

beforeEach(() => {
  vi.clearAllMocks();
  m.invite.mockResolvedValue({ ok: true });
  m.mfa.mockResolvedValue({ ok: true });
  m.sendCode.mockResolvedValue({ ok: true });
});

describe('ações públicas do convite de parceiro', () => {
  it('o código conta por IP e por convite, sem o token na chave', async () => {
    expect(await sendPartnerCodeAction(TOKEN)).toEqual({ ok: true });
    expect(m.invite.mock.calls).toEqual([['203.0.113.7'], [`parceiro-${'f'.repeat(32)}`]]);
  });

  it('convite no limite não envia, mesmo com o IP liberado', async () => {
    m.invite.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    expect(await sendPartnerCodeAction(TOKEN)).toMatchObject({ ok: false });
    expect(m.sendCode).not.toHaveBeenCalled();
  });

  it.each(['curta1!', 'semnumero!', '12345678!', 'semsimbolo1'])(
    'senha fraca (%s) é recusada antes do serviço',
    async (password) => {
      expect(await setPartnerPasswordAction(TOKEN, password, password)).toMatchObject({
        ok: false,
      });
      expect(m.setPassword).not.toHaveBeenCalled();
    },
  );

  it('segundo fator no limite não chega a verificar o código', async () => {
    m.mfaUserId.mockResolvedValue('usuario');
    m.mfa.mockResolvedValue({ ok: false });
    expect(await verifyPartnerMfaAction(TOKEN, '123456')).toMatchObject({ ok: false });
    expect(m.verifyMfa).not.toHaveBeenCalled();
  });
});
