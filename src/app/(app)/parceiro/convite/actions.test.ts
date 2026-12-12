import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  invite: vi.fn(),
  mfa: vi.fn(),
  sendCode: vi.fn(),
  setPassword: vi.fn(),
  mfaUserId: vi.fn(),
  verifyMfa: vi.fn(),
  read: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  assertInviteAcceptAllowed: m.invite,
  assertMfaAllowed: m.mfa,
  getClientIp: () => '203.0.113.7',
  ipRateLimitKey: (ip: string) => ip,
}));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: vi.fn(),
  clearSupabaseSessionSelector: vi.fn(),
}));
vi.mock('@/contexts/identity/internal/partner-accept', () => ({
  inviteTokenHashHex: () => 'f'.repeat(64),
  sendPartnerCode: m.sendCode,
  readPartnerInvite: m.read,
  setPartnerPassword: m.setPassword,
  partnerMfaUserId: m.mfaUserId,
  verifyPartnerMfa: m.verifyMfa,
}));

import {
  leavePartnerSessionAction,
  readPartnerInviteAction,
  sendPartnerCodeAction,
  setPartnerPasswordAction,
  verifyPartnerMfaAction,
} from './actions';
import { clearSupabaseSessionSelector, createServerClient } from '@/lib/auth/supabase-server';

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

  it('abrir o convite tem limite próprio e não consulta nada depois dele', async () => {
    m.invite.mockResolvedValue({ ok: false });
    expect(await readPartnerInviteAction(TOKEN)).toEqual({ step: 'error', ok: false });
    expect(m.invite.mock.calls).toEqual([['parceiro-ler-203.0.113.7']]);
    expect(m.read).not.toHaveBeenCalled();
  });

  it('segundo fator com o IP no limite não consulta convite nem usuário', async () => {
    m.invite.mockResolvedValue({ ok: false });
    expect(await verifyPartnerMfaAction(TOKEN, '123456')).toMatchObject({ ok: false });
    expect(m.invite.mock.calls).toEqual([['203.0.113.7']]);
    expect(m.mfaUserId).not.toHaveBeenCalled();
    expect(m.verifyMfa).not.toHaveBeenCalled();
  });

  it('segundo fator no limite não chega a verificar o código', async () => {
    m.mfaUserId.mockResolvedValue('usuario');
    m.mfa.mockResolvedValue({ ok: false });
    expect(await verifyPartnerMfaAction(TOKEN, '123456')).toMatchObject({ ok: false });
    expect(m.verifyMfa).not.toHaveBeenCalled();
  });
});

describe('leitura do convite sem token válido', () => {
  it.each([undefined, '', 'abc'])('recusa explicitamente sem consultar: %s', async (token) => {
    expect(await readPartnerInviteAction(token as never)).toEqual({ step: 'invalid', ok: false });
    expect(m.read).not.toHaveBeenCalled();
  });
});

describe('sair da conta atual no convite', () => {
  const getUser = vi.fn();
  const signOut = vi.fn(async () => ({ error: null }));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createServerClient).mockResolvedValue({ auth: { getUser, signOut } } as never);
  });

  it('recusa quem não tem conta aberta, sem encerrar nada', async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(leavePartnerSessionAction()).resolves.toEqual({
      ok: false,
      error: expect.stringContaining('Não há conta aberta'),
    });
    expect(signOut).not.toHaveBeenCalled();
    expect(clearSupabaseSessionSelector).not.toHaveBeenCalled();
  });

  it('encerra só a sessão deste navegador', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u' } } });
    await expect(leavePartnerSessionAction()).resolves.toEqual({ ok: true });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(clearSupabaseSessionSelector).toHaveBeenCalled();
  });
});
