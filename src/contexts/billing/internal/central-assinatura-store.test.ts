import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import { readCentralTenant, selectCentralBinding } from './central-assinatura-store';

const { scoped, execute } = vi.hoisted(() => ({
  scoped: vi.fn(),
  execute: vi.fn<(statement: SQL) => Promise<unknown>>(),
}));
vi.mock('@/lib/db/tenant', () => ({ withTenant: scoped }));

const clinicId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const subscriptionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const dialect = new PgDialect();
const binding = {
  provider: 'abacatepay',
  environment: 'sandbox',
  account: 'conta_ficticia',
  customer: 'cust_ficticio',
  remoteSubscription: 'subs_ficticia',
  generation: subscriptionId,
  method: 'CARD',
  cancellationRequested: false,
  cancellationConfirmed: false,
  underReview: false,
  checkedNotice: true,
};

describe('leituras de assinatura', () => {
  it('esquema privado incompleto retorna vínculo indisponível antes de consultar tabelas privadas', async () => {
    const database = {
      execute: vi
        .fn()
        .mockResolvedValueOnce([{ ready: false, hasBindings: false, hasStatements: false }]),
    };
    await expect(selectCentralBinding(database, clinicId, subscriptionId)).resolves.toBeNull();
    expect(database.execute).toHaveBeenCalledTimes(1);
  });
  it.each([true, false])(
    'com esquema incompleto distingue registro privado existente (%s) de legado ausente',
    async (linked) => {
      const database = {
        execute: vi
          .fn()
          .mockResolvedValueOnce([{ ready: false, hasBindings: true, hasStatements: true }])
          .mockResolvedValueOnce([{ linked }]),
      };
      expect(await selectCentralBinding(database, clinicId, subscriptionId)).toBe(
        linked ? undefined : null,
      );
    },
  );

  it('reconhece um aviso conferido sem atribuir a ele uma pendência e parametriza a origem', async () => {
    const database = {
      execute: vi
        .fn<(statement: SQL) => Promise<unknown>>()
        .mockResolvedValueOnce([{ ready: true, hasBindings: true, hasStatements: true }])
        .mockResolvedValueOnce([binding])
        .mockResolvedValueOnce([]),
    };
    expect(await selectCentralBinding(database, clinicId, subscriptionId)).toEqual({
      ...binding,
      notices: [],
    });
    const queries = database.execute.mock.calls.map(([query]) => dialect.sqlToQuery(query));
    expect(queries[1]?.params).toEqual([clinicId, subscriptionId]);
    expect(queries[1]?.sql).toContain('b.clinic_id=$1::uuid AND b.subscription_id=$2::uuid');
  });

  it('recusa mais de um vínculo, em vez de escolher a primeira origem', async () => {
    const database = {
      execute: vi
        .fn()
        .mockResolvedValueOnce([{ ready: true, hasBindings: true, hasStatements: true }])
        .mockResolvedValueOnce([binding, { ...binding, account: 'outra_conta' }]),
    };
    await expect(selectCentralBinding(database, clinicId, subscriptionId)).rejects.toThrow();
  });

  it('clínica sem assinatura não dispara leitura de faturas', async () => {
    scoped.mockImplementation((_id, run) => run({ execute }));
    execute.mockReset().mockResolvedValueOnce([]);
    expect(await readCentralTenant(clinicId)).toBeNull();
    expect(scoped).toHaveBeenCalledWith(clinicId, expect.any(Function));
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('usa a assinatura visível nas duas consultas, inclusive para uma fatura fora do histórico recente', async () => {
    const contract = {
      id: subscriptionId,
      provider: 'asaas',
      localSubscription: 'sub_teste',
      localCustomer: 'cus_teste',
      status: 'past_due',
      clinicStatus: 'suspended_readonly',
      plan: 'Histórico',
      priceId: subscriptionId,
      amount: '100.20',
      currency: 'BRL',
      cycle: 'monthly',
      campaign: null,
      start: null,
      end: null,
      trialEnd: null,
      enforceTrial: false,
      graceEnd: null,
      cancelAtEnd: false,
      pendingKind: null,
      pendingAt: null,
    };
    const open = {
      id: clinicId,
      total: '110.00',
      status: 'overdue',
      due: '2026-01-01',
      start: null,
      end: null,
      paidAt: null,
    };
    scoped.mockImplementation((_id, run) => run({ execute }));
    execute
      .mockReset()
      .mockResolvedValueOnce([contract])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([open]);
    expect(await readCentralTenant(clinicId)).toEqual({ contract, history: [], open: [open] });
    const queries = execute.mock.calls.map(([query]) => dialect.sqlToQuery(query));
    expect(queries.map((q) => q.params)).toEqual([
      [clinicId],
      [clinicId, subscriptionId],
      [clinicId, subscriptionId],
    ]);
    expect(queries[1]?.sql).toContain('LIMIT 12');
    expect(queries[2]?.sql).toContain("i.status IN ('open','partial','overdue')");
    expect(queries[2]?.sql).toContain('LIMIT 2');
  });
});
