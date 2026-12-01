import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  guard: vi.fn(),
  listFactors: vi.fn(),
  verify: vi.fn(),
  set: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock('../_lib/guard', () => ({ guardAdminAccess: m.guard }));
vi.mock('@/lib/auth/mfa', () => ({ listFactors: m.listFactors, challengeAndVerify: m.verify }));
vi.mock('@/lib/auth/supabase-server', () => ({ createServerClient: async () => ({}) }));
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
  m.set.mockResolvedValue({ available: true, changed: true, clinicsEnabled: 0 });
});

describe('setConveniosAvailabilityAction (P1.13/P15.8)', () => {
  it('sem super admin AAL2: o guard barra antes de tudo (nada é lido nem gravado)', async () => {
    m.guard.mockRejectedValue(new Error('NEXT_NOT_FOUND'));
    await expect(setConveniosAvailabilityAction({ error: null }, form())).rejects.toThrow('NEXT_NOT_FOUND');
    expect(m.listFactors).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('motivo obrigatório, código de 6 dígitos e valor só true/false', async () => {
    expect((await setConveniosAvailabilityAction({ error: null }, form({ reason: 'ok' }))).error).toMatch(/motivo/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ code: '12' }))).error).toMatch(/6 dígitos/u);
    expect((await setConveniosAvailabilityAction({ error: null }, form({ available: 'sim' }))).error).toBeTruthy();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('MFA a cada mudança: sem TOTP configurado ou com código errado, nada é gravado', async () => {
    m.listFactors.mockResolvedValueOnce([]);
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/TOTP/u);
    m.verify.mockRejectedValueOnce(new Error('Código inválido.'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toBe('Código inválido.');
    m.listFactors.mockRejectedValueOnce(new Error('rede'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/MFA/u);
    expect(m.set).not.toHaveBeenCalled();
  });

  it('liga com motivo, revalida o painel e informa o resultado', async () => {
    const out = await setConveniosAvailabilityAction({ error: null }, form());
    expect(out).toEqual({ error: null, done: 'enabled', clinicsEnabled: 0 });
    expect(m.set).toHaveBeenCalledWith(
      { available: true, reason: 'Piloto interno P15.8, autorização do fundador' },
      { ip: null },
    );
    expect(m.revalidate).toHaveBeenCalledWith('/admin/config');
  });

  it('desliga e informa quantas clínicas seguem ligadas; o estado atual não grava nada ("unchanged")', async () => {
    m.set.mockResolvedValueOnce({ available: false, changed: true, clinicsEnabled: 1 });
    expect(await setConveniosAvailabilityAction({ error: null }, form({ available: 'false' }))).toEqual({
      error: null,
      done: 'disabled',
      clinicsEnabled: 1,
    });
    m.set.mockResolvedValueOnce({ available: false, changed: false, clinicsEnabled: 0 });
    expect((await setConveniosAvailabilityAction({ error: null }, form({ available: 'false' }))).done).toBe('unchanged');
  });

  it('erro conhecido do serviço vira mensagem; erro inesperado sobe', async () => {
    m.set.mockRejectedValueOnce(new ConveniosPlatformError('Informe o motivo (5 caracteres ou mais).', 'invalid'));
    expect((await setConveniosAvailabilityAction({ error: null }, form())).error).toMatch(/motivo/u);
    m.set.mockRejectedValueOnce(new Error('falha interna'));
    await expect(setConveniosAvailabilityAction({ error: null }, form())).rejects.toThrow('falha interna');
  });
});
