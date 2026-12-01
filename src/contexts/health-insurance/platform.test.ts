/**
 * P1.13 — contrato de plataforma: só o super admin (AAL2) liga ou lista; ligar exige a
 * disponibilidade comercial `true` literal; motivo obrigatório; cada chamada fica em
 * `super_admin_actions`. O banco (ligar uma clínica não toca outra, D24, trilha da clínica) está
 * provado em scripts/security/health-insurance-platform-db.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  requireUser: vi.fn(),
  superAdminAction: vi.fn(),
  getPlatformSetting: vi.fn(),
  claimStepUp: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/tenant-context', () => ({ requireSuperAdmin: m.requireSuperAdmin, requireUser: m.requireUser }));
vi.mock('@/lib/audit/super-admin', () => ({ superAdminAction: m.superAdminAction }));
vi.mock('@/lib/platform-settings', () => ({ getPlatformSetting: m.getPlatformSetting }));
vi.mock('@/lib/audit/log', () => ({ logAudit: vi.fn() }));
vi.mock('@/lib/auth/step-up-replay', () => {
  class StepUpReplayError extends Error {
    readonly code = 'step_up_replay';
    constructor() {
      super('Este código do autenticador já foi usado. Aguarde o próximo código e tente de novo.');
      this.name = 'StepUpReplayError';
    }
  }
  return {
    STEP_UP_REF_FIELD: 'step_up_ref',
    StepUpReplayError,
    isStepUpReference: (v: unknown) => typeof v === 'string' && /^[a-f0-9]{40}$/u.test(v),
    claimStepUpTx: m.claimStepUp,
  };
});

import { StepUpReplayError } from '@/lib/auth/step-up-replay';

import {
  CONVENIOS_AVAILABILITY_KEY,
  ConveniosPlatformError,
  isConveniosAvailableOnPlatform,
  listConveniosModuleStates,
  setConveniosAvailability,
  setConveniosModuleForClinic,
} from './platform';

const rc = { ip: null, userAgent: null, requestId: 'req-1', correlationId: null } as never;
const CLINIC = '00000000-0000-4000-8000-0000000000c1';
const ADMIN = '00000000-0000-4000-8000-00000000a001';
const SU = { ref: 'c'.repeat(40) };

beforeEach(() => {
  vi.clearAllMocks();
  m.requireSuperAdmin.mockResolvedValue(undefined);
  m.requireUser.mockResolvedValue({ userId: ADMIN, isSuperAdmin: true });
  m.claimStepUp.mockResolvedValue(undefined);
  m.superAdminAction.mockImplementation(async (_opts: unknown, fn: (tx: unknown) => unknown) => fn({ execute: vi.fn().mockResolvedValue([]) }));
});

describe('disponibilidade comercial (D8: nada ligado por padrão)', () => {
  it('só `true` literal libera; ausência, texto ou erro mantêm desligado', async () => {
    for (const [value, expected] of [[true, true], [false, false], ['true', false], [1, false], [undefined, false]] as const) {
      m.getPlatformSetting.mockResolvedValueOnce(value === undefined ? false : value);
      expect(await isConveniosAvailableOnPlatform()).toBe(expected);
    }
    expect(m.getPlatformSetting).toHaveBeenCalledWith(CONVENIOS_AVAILABILITY_KEY, false);
  });
});

describe('ligar e desligar pela plataforma', () => {
  it('sem super admin (ou sem AAL2), recusa antes de ler qualquer coisa', async () => {
    m.requireSuperAdmin.mockRejectedValueOnce(new Error('Requer super_admin'));
    await expect(setConveniosModuleForClinic({ clinicId: CLINIC, enabled: true, reason: 'piloto aprovado' }, rc, SU)).rejects.toThrow(/super_admin/u);
    expect(m.getPlatformSetting).not.toHaveBeenCalled();
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('ligar com a disponibilidade comercial desligada é recusado e nada é gravado', async () => {
    m.getPlatformSetting.mockResolvedValueOnce(false);
    await expect(setConveniosModuleForClinic({ clinicId: CLINIC, enabled: true, reason: 'piloto aprovado' }, rc, SU)).rejects.toMatchObject({
      name: 'ConveniosPlatformError',
      code: 'unavailable',
    });
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('desligar não depende da disponibilidade (sempre é possível conter)', async () => {
    m.superAdminAction.mockImplementationOnce(async (_opts: unknown, fn: (tx: unknown) => unknown) =>
      fn({ execute: vi.fn().mockResolvedValueOnce([{ id: CLINIC }]).mockResolvedValueOnce([]) }),
    );
    const out = await setConveniosModuleForClinic({ clinicId: CLINIC, enabled: false, reason: 'contenção de incidente' }, rc, SU);
    expect(m.getPlatformSetting).not.toHaveBeenCalled();
    expect(m.superAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'health_insurance.module.disable',
        targetClinicId: CLINIC,
        payload: { enabled: false, reason: 'contenção de incidente', step_up_ref: SU.ref },
        resultPayload: expect.any(Function),
      }),
      expect.any(Function),
    );
    // Sem linha de configuração, desligar é idempotente (nada a mudar).
    expect(out).toEqual({ clinicId: CLINIC, enabled: false, changed: false });
    expect(m.claimStepUp).toHaveBeenCalledWith(expect.anything(), { userId: ADMIN, ref: SU.ref });
  });

  it('estado anterior e posterior vão para super_admin_actions (resultPayload)', async () => {
    m.superAdminAction.mockImplementationOnce(async (_opts: unknown, fn: (tx: unknown) => unknown) =>
      fn({ execute: vi.fn().mockResolvedValueOnce([{ id: CLINIC }]).mockResolvedValueOnce([{ enabled: true }]).mockResolvedValue([]) }),
    );
    await setConveniosModuleForClinic({ clinicId: CLINIC, enabled: false, reason: 'contenção de incidente' }, rc, SU);
    const opts = m.superAdminAction.mock.calls[0]![0] as { resultPayload: (r: unknown) => unknown };
    expect(opts.resultPayload({ clinicId: CLINIC, enabled: false, changed: true })).toEqual({ before: true, after: false, changed: true });
    expect(opts.resultPayload({ clinicId: CLINIC, enabled: false, changed: false })).toEqual({ before: false, after: false, changed: false });
  });

  it('sem a referência do código (ou com valor estranho), recusa antes do banco', async () => {
    for (const bad of [undefined, { ref: '' }, { ref: '123456' }, { ref: 'Z'.repeat(40) }]) {
      await expect(
        setConveniosModuleForClinic({ clinicId: CLINIC, enabled: false, reason: 'contenção de incidente' }, rc, bad as never),
      ).rejects.toMatchObject({ code: 'invalid' });
    }
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('código reutilizado: a reserva recusa na transação e a clínica não muda (erro "replay")', async () => {
    const execute = vi.fn().mockResolvedValue([]);
    m.superAdminAction.mockImplementationOnce(async (_opts: unknown, fn: (tx: unknown) => unknown) => fn({ execute }));
    m.claimStepUp.mockRejectedValueOnce(new StepUpReplayError());
    await expect(
      setConveniosModuleForClinic({ clinicId: CLINIC, enabled: false, reason: 'contenção de incidente' }, rc, SU),
    ).rejects.toMatchObject({ name: 'ConveniosPlatformError', code: 'replay' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('motivo e clínica são obrigatórios (erro de dados, sem chamar o banco)', async () => {
    await expect(setConveniosModuleForClinic({ clinicId: CLINIC, enabled: false, reason: 'x' }, rc, SU)).rejects.toBeInstanceOf(ConveniosPlatformError);
    await expect(setConveniosModuleForClinic({ clinicId: 'não-é-uuid', enabled: false, reason: 'motivo válido' }, rc, SU)).rejects.toMatchObject({ code: 'invalid' });
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('clínica inexistente: erro conhecido, sem detalhe interno', async () => {
    m.getPlatformSetting.mockResolvedValueOnce(true);
    await expect(setConveniosModuleForClinic({ clinicId: CLINIC, enabled: true, reason: 'piloto aprovado' }, rc, SU)).rejects.toMatchObject({
      code: 'not_found',
      message: 'Clínica não encontrada.',
    });
  });
});

describe('disponibilidade comercial pelo console (P15.8)', () => {
  const txWith = (...results: unknown[][]) => {
    const execute = vi.fn();
    for (const r of results) execute.mockResolvedValueOnce(r);
    return { execute };
  };
  const runWith = (tx: { execute: ReturnType<typeof vi.fn> }) =>
    m.superAdminAction.mockImplementationOnce(async (_opts: unknown, fn: (t: unknown) => unknown) => fn(tx));

  it('a chave é a mesma lida por isConveniosAvailableOnPlatform', () => {
    expect(CONVENIOS_AVAILABILITY_KEY).toBe('convenios.available');
  });

  it('sem super admin (ou sem AAL2), recusa antes de gravar', async () => {
    m.requireSuperAdmin.mockRejectedValueOnce(new Error('Requer super_admin'));
    await expect(setConveniosAvailability({ available: true, reason: 'piloto aprovado' }, rc, SU)).rejects.toThrow(/super_admin/u);
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('motivo obrigatório (erro de dados, sem chamar o banco)', async () => {
    await expect(setConveniosAvailability({ available: true, reason: 'x' }, rc, SU)).rejects.toMatchObject({ code: 'invalid' });
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('ligar: registra em super_admin_actions com motivo e grava a flag (ausente → true)', async () => {
    const tx = txWith([], [], [{ n: 0 }], []);
    runWith(tx);
    const out = await setConveniosAvailability({ available: true, reason: 'Piloto interno P15.8' }, rc, SU);
    expect(out).toEqual({ available: true, previous: false, changed: true, clinicsEnabled: 0 });
    expect(m.superAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'health_insurance.availability.enable',
        targetClinicId: null,
        payload: { key: 'convenios.available', available: true, reason: 'Piloto interno P15.8', step_up_ref: SU.ref },
        resultPayload: expect.any(Function),
      }),
      expect.any(Function),
    );
    expect(m.claimStepUp).toHaveBeenCalledWith(tx, { userId: ADMIN, ref: SU.ref });
    expect(tx.execute).toHaveBeenCalledTimes(4);
    const opts = m.superAdminAction.mock.calls[0]![0] as { resultPayload: (r: unknown) => unknown };
    expect(opts.resultPayload(out)).toEqual({ before: false, after: true, changed: true });
  });

  it('a reserva do código acontece ANTES de ler ou gravar a flag', async () => {
    const order: string[] = [];
    const execute = vi.fn(async () => {
      order.push('execute');
      return [];
    });
    m.claimStepUp.mockImplementationOnce(async () => {
      order.push('claim');
    });
    runWith({ execute });
    await setConveniosAvailability({ available: false, reason: 'pausa do piloto' }, rc, SU);
    expect(order[0]).toBe('claim');
  });

  it('código reutilizado: recusa com "replay" e não toca a flag', async () => {
    const tx = txWith();
    runWith(tx);
    m.claimStepUp.mockRejectedValueOnce(new StepUpReplayError());
    await expect(setConveniosAvailability({ available: true, reason: 'Piloto interno P15.8' }, rc, SU)).rejects.toMatchObject({
      code: 'replay',
      message: expect.stringMatching(/já foi usado/u),
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('sem a referência do código, recusa antes do banco', async () => {
    await expect(
      setConveniosAvailability({ available: true, reason: 'Piloto interno P15.8' }, rc, undefined as never),
    ).rejects.toMatchObject({ code: 'invalid' });
    expect(m.superAdminAction).not.toHaveBeenCalled();
  });

  it('falha da auditoria ou da gravação da flag sobe sem virar sucesso (a transação desfaz tudo)', async () => {
    m.superAdminAction.mockRejectedValueOnce(new Error('insert super_admin_actions falhou'));
    await expect(setConveniosAvailability({ available: true, reason: 'Piloto interno P15.8' }, rc, SU)).rejects.toThrow(
      'super_admin_actions',
    );
    const tx = { execute: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ n: 0 }]).mockRejectedValueOnce(new Error('upsert falhou')) };
    runWith(tx);
    await expect(setConveniosAvailability({ available: true, reason: 'Piloto interno P15.8' }, rc, SU)).rejects.toThrow('upsert falhou');
  });

  it('repetir o estado atual não grava a flag (idempotente)', async () => {
    const tx = txWith([], [{ value: true }], [{ n: 1 }]);
    runWith(tx);
    expect(await setConveniosAvailability({ available: true, reason: 'pedido repetido' }, rc, SU)).toEqual({
      available: true,
      previous: true,
      changed: false,
      clinicsEnabled: 1,
    });
    expect(tx.execute).toHaveBeenCalledTimes(3);
  });

  it('desligar grava false e informa as clínicas que seguem ligadas (não as desliga)', async () => {
    const tx = txWith([], [{ value: true }], [{ n: 1 }], []);
    runWith(tx);
    expect(await setConveniosAvailability({ available: false, reason: 'pausa do piloto' }, rc, SU)).toEqual({
      available: false,
      previous: true,
      changed: true,
      clinicsEnabled: 1,
    });
    expect(m.superAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'health_insurance.availability.disable' }),
      expect.any(Function),
    );
    expect(tx.execute).toHaveBeenCalledTimes(4);
  });

  it('valor estranho gravado (texto "true") conta como indisponível: ligar grava o booleano', async () => {
    const tx = txWith([], [{ value: 'true' }], [{ n: 0 }], []);
    runWith(tx);
    expect((await setConveniosAvailability({ available: true, reason: 'corrigir valor' }, rc, SU)).changed).toBe(true);
  });
});

describe('lista para o console', () => {
  it('exige super admin e registra a leitura em super_admin_actions', async () => {
    m.getPlatformSetting.mockResolvedValueOnce(false);
    const out = await listConveniosModuleStates({ limit: 10 }, rc);
    expect(out).toEqual({ available: false, clinics: [] });
    expect(m.requireSuperAdmin).toHaveBeenCalled();
    expect(m.superAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'health_insurance.module.states_read', targetClinicId: null }),
      expect.any(Function),
    );
  });
});
