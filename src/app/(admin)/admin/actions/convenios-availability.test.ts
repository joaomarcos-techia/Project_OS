import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  guard: vi.fn(),
  listFactors: vi.fn(),
  verify: vi.fn(),
  set: vi.fn(),
  revalidate: vi.fn(),
  requireUser: vi.fn(),
  stepUpReference: vi.fn(),
}));

vi.mock('../_lib/guard', () => ({ guardAdminAccess: m.guard }));
vi.mock('@/lib/auth/mfa', () => ({ listFactors: m.listFactors, challengeAndVerify: m.verify }));
vi.mock('@/lib/auth/supabase-server', () => ({ createServerClient: async () => ({}) }));
vi.mock('@/lib/auth/tenant-context', () => ({ requireUser: m.requireUser }));
vi.mock('@/lib/auth/step-up-replay', () => ({ stepUpReference: m.stepUpReference }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidate }));
vi.mock('@/lib/audit/request-context', () => ({ buildRequestContext: () => ({ ip: null }) }));
vi.mock('@/contexts/health-insurance', () => {
  class ConveniosPlatformError extends Error {
    constructor(
      message: string,
      readonly code: string,
    ) {
      super(message);
    }
  }
  return { ConveniosPlatformError, setConveniosAvailability: m.set };
});

import { ConveniosPlatformError } from '@/contexts/health-insurance';

import { setConveniosAvailabilityAction } from './convenios-availability';

const ADMIN = '00000000-0000-4000-8000-00000000a001';
const REF = 'a'.repeat(40);
const form = (o: Partial<Record<'available' | 'reason' | 'code', string>> = {}) => {
  const f = new FormData();
  f.set('available', o.available ?? 'true');
  f.set('reason', o.reason ?? 'Piloto interno P15.8, autorização do fundador');
  f.set('code', o.code ?? '123456');
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  m.guard.mockResolvedValue(undefined);
  m.listFactors.mockResolvedValue([{ id: 'f1', status: 'verified' }]);
  m.verify.mockResolvedValue(undefined);
  m.requireUser.mockResolvedValue({ userId: ADMIN, isSuperAdmin: true });
  m.stepUpReference.mockReturnValue(REF);
  m.set.mockResolvedValue({ available: true, previous: false, changed: true, clinicsEnabled: 0 });
});

describe('setConveniosAvailabilityAction (P1.13/P15.8)', () => {
  it.each([
    ['usuário comum', 'NEXT_NOT_FOUND'],
    ['gestor (dono) de uma clínica', 'NEXT_NOT_FOUND'],
    ['usuário de outra clínica', 'NEXT_NOT_FOUND'],
    ['super admin sem AAL2 (vai para a tela do autenticador)', 'NEXT_REDIRECT'],
    ['sessão expirada', 'NEXT_NOT_FOUND'],
  ])('%s: o guard barra antes de tudo (nada é lido, verificado nem gravado)', async (_who, signal) => {
    m.guard.mockRejectedValue(new Error(signal));
    await expect(setConveniosAvailabilityAction({ error: null }, form())).rejects.toThrow(signal);
    expect(m.listFactors).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('motivo obrigatório (vazio ou curto), código de 6 dígitos e valor só true/false', async () => {
    expect((await setConveniosAvailabilityAction({ error: null }, form({ reason: '' }))).error).toMatch(/motivo/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ reason: '   ok  ' }))).error).toMatch(/motivo/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ code: '' }))).error).toMatch(/6 dígitos/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ code: '12' }))).error).toMatch(/6 dígitos/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ available: 'sim' }))).error).toBeTruthy();
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('MFA a cada mudança: sem TOTP configurado, código inválido ou falha do provedor, nada é gravado', async () => {
    m.listFactors.mockResolvedValueOnce([]);
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/TOTP/u);
    m.listFactors.mockResolvedValueOnce([{ id: 'f0', status: 'unverified' }]);
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/TOTP/u);
    m.verify.mockRejectedValueOnce(new Error('Código inválido.'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toBe('Código inválido.');
    m.listFactors.mockRejectedValueOnce(new Error('rede'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/MFA/u);
    expect(m.stepUpReference).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('liga com motivo e a referência do código aceito (usuário + fator + código), revalida o painel e informa o resultado', async () => {
    const out = await setConveniosAvailabilityAction({ error: null }, form());
    expect(out).toEqual({ error: null, done: 'enabled', clinicsEnabled: 0 });
    expect(m.verify).toHaveBeenCalledWith({}, 'f1', '123456');
    expect(m.stepUpReference).toHaveBeenCalledWith({ userId: ADMIN, factorId: 'f1', code: '123456' });
    expect(m.set).toHaveBeenCalledWith(
      { available: true, reason: 'Piloto interno P15.8, autorização do fundador' },
      { ip: null },
      { ref: REF },
    );
    expect(m.revalidate).toHaveBeenCalledWith('/admin/config');
  });

  it('TOTP reutilizado: o serviço recusa a referência já usada e nada muda (mensagem pede o próximo código)', async () => {
    m.set.mockRejectedValueOnce(
      new ConveniosPlatformError('Este código do autenticador já foi usado. Aguarde o próximo código e tente de novo.', 'replay'),
    );
    const out = await setConveniosAvailabilityAction({ error: null }, form());
    expect(out.error).toMatch(/já foi usado/u);
    expect(out.done).toBeUndefined();
    expect(m.revalidate).not.toHaveBeenCalled();
  });

  it('reversão: desliga e informa quantas clínicas seguem ligadas; o estado atual não grava nada ("unchanged")', async () => {
    m.set.mockResolvedValueOnce({ available: false, previous: true, changed: true, clinicsEnabled: 1 });
    expect(await setConveniosAvailabilityAction({ error: null }, form({ available: 'false' }))).toEqual({
      error: null,
      done: 'disabled',
      clinicsEnabled: 1,
    });
    m.set.mockResolvedValueOnce({ available: false, previous: false, changed: false, clinicsEnabled: 0 });
    expect((await setConveniosAvailabilityAction({ error: null }, form({ available: 'false' }))).done).toBe('unchanged');
  });

  it('falha fechada: erro conhecido vira mensagem; falha de gravação da flag ou da auditoria sobe sem "done"', async () => {
    m.set.mockRejectedValueOnce(new ConveniosPlatformError('Informe o motivo (5 caracteres ou mais).', 'invalid'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/motivo/u);
    m.set.mockRejectedValueOnce(new Error('insert super_admin_actions falhou'));
    await expect(setConveniosAvailabilityAction({ error: null }, form())).rejects.toThrow('super_admin_actions');
    m.set.mockRejectedValueOnce(new Error('upsert platform_settings falhou'));
    await expect(setConveniosAvailabilityAction({ error: null }, form())).rejects.toThrow('platform_settings');
    expect(m.revalidate).not.toHaveBeenCalled();
  });
});
