import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  guard: vi.fn(),
  verify: vi.fn(),
  factors: vi.fn(),
  mutate: vi.fn(),
  read: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireSuperAdmin: m.guard,
  requireUser: async () => ({ userId: '11111111-1111-4111-8111-111111111111' }),
  AuthError: class AuthError extends Error {},
}));
vi.mock('@/lib/auth/supabase-server', () => ({ createServerClient: async () => ({}) }));
vi.mock('@/lib/auth/mfa', () => ({ listFactors: m.factors, challengeAndVerify: m.verify }));
vi.mock('@/lib/auth/step-up-replay', () => ({
  stepUpReference: () => 'a'.repeat(40),
  StepUpReplayError: class extends Error {},
}));
vi.mock('../_lib/partner-mfa-store', () => ({
  changeRecovery: m.mutate,
  readRecovery: m.read,
}));
import { AuthError } from '@/lib/auth/tenant-context';
import { getPartnerMfaRecovery, partnerMfaRecoveryAction } from './partner-mfa-recovery';
import { allowedOperations, RecoveryDenied } from '../_lib/partner-mfa-recovery';

const id = '33333333-3333-4333-8333-333333333333';
const sa1 = '11111111-1111-4111-8111-111111111111';
const sa2 = '22222222-2222-4222-8222-222222222222';
const code = '123456';
const input = {
  operation: 'verificar',
  requestId: id,
  method: 'video',
  verified: 'sim',
  stepUpCode: code,
};
function invoke(fields: Record<string, string>, duplicate = false) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (duplicate) form.append('requestId', id);
  return partnerMfaRecoveryAction(
    {
      outcome: 'registrado',
      request: { requestId: id, status: 'aprovado', expiresAt: null, allowed: ['executar'] },
    },
    form,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  m.factors.mockResolvedValue([{ id: 'current', status: 'verified' }]);
});
describe('recuperação do parceiro, fronteira do suporte', () => {
  it('AAL1 não consulta nem altera um pedido, mesmo com estado anterior forjado', async () => {
    m.guard.mockRejectedValue(new AuthError('MFA', 'forbidden', 403, 'MFA_REQUIRED'));
    expect(await getPartnerMfaRecovery(id)).toEqual({ outcome: 'erro', code: 'NEGADO' });
    expect(await invoke(input)).toEqual({ outcome: 'erro', code: 'NEGADO' });
    expect(m.read).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.mutate).not.toHaveBeenCalled();
  });
  it.each([
    { operation: 'reconvidar' },
    { verified: 'talvez' },
    { requestId: 'x' },
    { method: 'texto com documento' },
    { operatorId: sa2 },
    { factorId: id },
    { partnerUserId: id },
    { stepUpCode: '00000' },
    { documento: 'indevido' },
  ])('recusa campos inválidos ou estranhos %o', async (fields) => {
    expect(await invoke({ ...input, ...fields })).toEqual({ outcome: 'erro', code: 'INVALIDO' });
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.mutate).not.toHaveBeenCalled();
  });
  it('recusa campos repetidos e arquivo', async () => {
    expect(await invoke(input, true)).toEqual({ outcome: 'erro', code: 'INVALIDO' });
    const form = new FormData();
    Object.entries(input).forEach(([key, value]) => form.set(key, value));
    form.set('method', new Blob(['x']), 'video');
    expect(await partnerMfaRecoveryAction({ outcome: 'inicial' }, form)).toEqual({
      outcome: 'erro',
      code: 'INVALIDO',
    });
    expect(m.mutate).not.toHaveBeenCalled();
  });
  it('exige desafio novo em cada etapa, sem persistir o código', async () => {
    m.mutate.mockRejectedValue(new RecoveryDenied());
    expect(await invoke(input)).toEqual({ outcome: 'erro', code: 'NEGADO' });
    expect(m.verify).toHaveBeenCalledWith({}, 'current', code);
    expect(m.mutate).toHaveBeenCalledOnce();
    expect(JSON.stringify(m.mutate.mock.calls)).not.toContain(code);
    m.verify.mockRejectedValueOnce(new Error('otp'));
    expect(await invoke(input)).toEqual({ outcome: 'erro', code: 'NEGADO' });
    expect(m.mutate).toHaveBeenCalledOnce();
    m.factors.mockResolvedValueOnce([]);
    expect(await invoke(input)).toEqual({ outcome: 'erro', code: 'NEGADO' });
    expect(m.mutate).toHaveBeenCalledOnce();
  });
  it('só SA1 verifica, só outro SA aprova e só os dois retomam', () => {
    const row = { operator: sa1, approver: null, target: id };
    expect(allowedOperations({ ...row, status: 'aberto' }, sa2)).not.toContain('verificar');
    expect(allowedOperations({ ...row, status: 'aberto' }, sa1)).toContain('verificar');
    expect(allowedOperations({ ...row, status: 'verificado' }, sa1)).not.toContain('aprovar');
    expect(allowedOperations({ ...row, status: 'verificado' }, sa2)).toContain('aprovar');
    expect(allowedOperations({ ...row, status: 'verificado' }, id)).toEqual([]);
    expect(allowedOperations({ ...row, status: 'executando', approver: sa2 }, sa2)).toEqual([
      'retomar',
    ]);
    expect(allowedOperations({ ...row, status: 'aprovado', approver: sa2 }, 'outro')).toEqual([]);
    for (const status of ['executado', 'recusado', 'expirado'] as const)
      expect(allowedOperations({ ...row, status }, sa1)).toEqual([]);
  });
});
