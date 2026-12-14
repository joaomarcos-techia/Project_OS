import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  claim: vi.fn(),
  admin: vi.fn(),
  publish: vi.fn(),
  audit: vi.fn(),
  result: vi.fn(),
}));
vi.mock('@/lib/db', () => ({
  dbAdmin: {
    transaction: (fn: (tx: { execute: typeof m.execute }) => unknown) => fn({ execute: m.execute }),
  },
}));
vi.mock('@/lib/audit/log', () => ({ logAudit: m.audit }));
vi.mock('@/lib/outbox/publish', () => ({ publishEvent: m.publish }));
vi.mock('@/lib/auth/supabase-admin', () => ({ createAdminClient: m.admin }));
vi.mock('@/lib/auth/step-up-replay', () => ({
  claimStepUpTx: m.claim,
  STEP_UP_REF_FIELD: 'step_up_ref',
}));
vi.mock('@/lib/audit/super-admin', () => ({
  superAdminAction: async (
    options: { action: string; resultPayload: (row: unknown) => unknown },
    run: (tx: { execute: typeof m.execute }) => Promise<unknown>,
  ) => {
    const row = await run({ execute: m.execute });
    if (options.action === 'partner.mfa.result') m.result(options.resultPayload(row));
    return row;
  },
}));
import { RecoveryDenied, RecoveryExpired } from './partner-mfa-recovery';
import { changeRecovery } from './partner-mfa-store';

const id = '11111111-1111-4111-8111-111111111111';
const operator = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';
const target = '44444444-4444-4444-8444-444444444444';
const factor = '55555555-5555-4555-8555-555555555555';
const existing = {
  id,
  target,
  operator,
  factor,
  approver: null,
  status: 'aberto',
  method: null,
  verified: null,
  expires: new Date('2030-02-01T00:00:00Z'),
  expired: false,
};

function reopen(overrides: Partial<typeof existing> = {}) {
  // Dois operadores habilitados, um vínculo ativo e um TOTP. A inserção
  // encontra a restrição de pedido aberto para a mesma conta.
  m.execute
    .mockResolvedValueOnce([{ id: operator }, { id: other }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ clinic_id: other }])
    .mockResolvedValueOnce([{ id: factor, factor_type: 'totp' }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ id }])
    .mockResolvedValueOnce([{ ...existing, ...overrides }]);
  return changeRecovery({ operation: 'abrir', partnerUserId: target }, operator, 'a'.repeat(40), {
    requestId: id,
    ip: null,
    userAgent: null,
  });
}

describe('resposta perdida após abertura do pedido de recuperação', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  it('devolve o mesmo pedido sem renovar prazo nem remover fator', async () => {
    await expect(reopen()).resolves.toEqual({
      outcome: 'registrado',
      request: {
        requestId: id,
        status: 'aberto',
        expiresAt: existing.expires.toISOString(),
        allowed: ['verificar', 'recusar'],
      },
    });
    expect(m.claim).toHaveBeenCalledOnce();
    expect(m.admin).not.toHaveBeenCalled();
  });
  it.each([
    { operator: other },
    { target: other },
    { factor: other },
    { expired: true },
    { status: 'verificado' },
  ])('não revela o identificador com outra autoria, conta, fator ou estado %o', async (changed) => {
    await expect(reopen(changed)).rejects.toBeInstanceOf(RecoveryDenied);
    expect(m.admin).not.toHaveBeenCalled();
  });
});

describe('retomada da remoção após perda da resposta do Auth', () => {
  const replacement = '66666666-6666-4666-8666-666666666666';
  const context = { requestId: id, ip: null, userAgent: null };
  const retry = () =>
    changeRecovery({ operation: 'retomar', requestId: id }, other, 'b'.repeat(40), context);
  const remove = vi.fn();
  const dialect = new PgDialect();

  function pending(factors: { id: string; status: string }[], expired = false, active = false) {
    const row = {
      ...existing,
      approver: other,
      expired,
      status: 'executando',
      verified: true,
      method: 'video',
    };
    m.admin.mockReturnValue({
      auth: {
        admin: {
          mfa: {
            listFactors: async () => ({ data: { factors }, error: null }),
            deleteFactor: remove,
          },
        },
      },
    });
    m.execute.mockImplementation(async (query: SQL) => {
      const { sql, params } = dialect.sqlToQuery(query);
      if (sql.includes('SELECT id, partner_id')) return [{ ...row }];
      if (sql.includes('FROM public.profiles p JOIN')) return [{ id: operator }, { id: other }];
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('FROM public.clinic_partner_links'))
        return active ? [{ clinic_id: operator }] : [];
      if (sql.includes('SELECT 1 FROM partner_internal.mfa_recovery_requests'))
        return expired ? [] : [{}];
      if (sql.includes('FROM public.clinics')) return [];
      if (sql.includes('FROM auth.sessions')) return [];
      if (sql.includes('UPDATE partner_internal.mfa_recovery_requests')) {
        row.status = sql.includes("status='executado'") ? 'executado' : String(params[0]);
        return [{ id }];
      }
      throw new Error('Consulta inesperada na retomada');
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([false, true])(
    'conclui uma vez sem vínculo, mesmo com substituto = %s',
    async (replaced) => {
      pending(replaced ? [{ id: replacement, status: 'verified' }] : [], replaced);
      await expect(retry()).resolves.toMatchObject({
        outcome: 'registrado',
        request: { requestId: id, status: 'executado', allowed: [] },
      });
      await expect(retry()).rejects.toBeInstanceOf(RecoveryDenied);
      expect(remove).not.toHaveBeenCalled();
      expect(m.result).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ requestId: id, status: 'executado' }),
      );
      expect(m.audit).not.toHaveBeenCalled();
      expect(m.publish).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.objectContaining({
          clinicId: id,
          correlationId: id,
          payload: { requestId: id, recipient: 'partner' },
        }),
      );
    },
  );

  it.each([
    { expired: false, active: false, status: 'verified', expected: 'recusado' },
    { expired: true, active: false, status: 'verified', expected: 'expirado' },
    { expired: true, active: true, status: 'verified', expected: 'expirado' },
    { expired: false, active: true, status: 'unverified', expected: 'recusado' },
  ])(
    'encerra sem nova remoção com fator original presente %o',
    async ({ expired, active, status, expected }) => {
      pending([{ id: factor, status }], expired, active);
      await expect(retry()).resolves.toMatchObject({
        outcome: 'registrado',
        request: { status: expected, allowed: [] },
      });
      await expect(retry()).rejects.toBeInstanceOf(
        expected === 'expirado' ? RecoveryExpired : RecoveryDenied,
      );
      expect(remove).not.toHaveBeenCalled();
      expect(m.result).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ requestId: id, status: expected }),
      );
      expect(m.publish).not.toHaveBeenCalled();
      expect(m.audit).not.toHaveBeenCalled();
    },
  );
});
