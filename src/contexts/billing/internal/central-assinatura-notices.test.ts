import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BillingGatewaySql } from '@/lib/payments/saas/postgres-store';
import { selectCentralNotices } from './central-assinatura-store';
vi.mock('@/lib/db/tenant', () => ({ withTenant: vi.fn() }));

// Run the production SELECT and bound parameters over synthetic relations, without a service.
const alfa = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const beta = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const nova = '33333333-3333-4333-8333-333333333333';
const account = { environment: 'sandbox', account: 'conta_um', generation: nova } as const;
const dialect = new PgDialect();
let db: DatabaseSync;
const gateway: BillingGatewaySql = {
  async execute(query) {
    const { sql, params } = dialect.sqlToQuery(query);
    const bindings = Object.fromEntries(params.map((value, i) => [`$${i + 1}`, String(value)]));
    return db.prepare(sql).all(bindings);
  },
};

function notice(
  clinic: string,
  sub: string,
  remote: string,
  kind: string,
  extra: Record<string, unknown> = {},
  store = 'account-a',
  refs: {
    checkout?: string | null;
    payment?: string | null;
    received?: string;
    recorded?: string;
  } = {},
) {
  const id = randomUUID();
  const event = randomUUID();
  db.prepare('INSERT INTO billing_gateway.event_inbox VALUES(?,?,?,?,?,?,?,?,?,?)').run(
    store,
    event,
    clinic,
    sub,
    kind,
    remote,
    'cust_sintetico',
    refs.checkout === undefined ? 'bill_sintetico' : refs.checkout,
    refs.payment === undefined ? 'pay_sintetico' : refs.payment,
    refs.received ?? '2026-12-01T12:00:00Z',
  );
  const payload = {
    provider: 'abacatepay',
    eventId: event,
    clinicId: clinic,
    subscriptionId: sub,
    externalSubscriptionId: remote,
    accessEffect: 'keep_paid_period_human_review',
    eventType: kind,
    evidenceLevel: 'subscription_status_only',
    refundDebitMinor: null,
    reversalObserved: false,
    ...extra,
  };
  db.prepare('INSERT INTO public.billing_events VALUES(?,?,?,?,?)').run(
    id,
    clinic,
    'subscription.financial.notification_checked',
    refs.recorded ?? refs.received ?? '2026-12-01T12:00:00Z',
    JSON.stringify(payload),
  );
  return id;
}

type StatementScope = {
  store?: string;
  checkout?: string;
  payment?: string | null;
  customer?: string | null;
  at?: string;
  conflict?: boolean;
  generation?: string;
  ledgerId?: string;
};

function statement(id: string, movements: (number | 'reversal')[], scope: StatementScope = {}) {
  const checkout = scope.checkout ?? 'bill_sintetico';
  const store = scope.store ?? 'account-a';
  const at = scope.at ?? '2026-12-01T10:00:00Z';
  const payload = {
    id: scope.ledgerId ?? id,
    currency: 'BRL',
    createdAt: at,
    checkoutId: checkout,
    paymentIntentId: scope.payment === undefined ? 'pay_sintetico' : scope.payment,
    customer: scope.customer === null ? null : { publicId: scope.customer ?? 'cust_sintetico' },
    movements: movements.map((m) =>
      m === 'reversal'
        ? { amount: 0, category: 'reversal', balanceEffect: 'credit' }
        : { amount: m, category: 'refund', balanceEffect: 'debit' },
    ),
  };
  db.prepare('INSERT INTO billing_gateway.statement_scan_items VALUES(?,?,?,?,?,?,?,?,?)').run(
    store,
    'adjustments',
    id,
    'scan-' + store,
    scope.generation ?? 'g',
    checkout,
    at,
    scope.conflict ? 1 : 0,
    JSON.stringify(payload),
  );
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(`
    ATTACH ':memory:' AS public;
    ATTACH ':memory:' AS billing_gateway;
    CREATE TABLE public.subscriptions(id,clinic_id,billing_provider,asaas_subscription_id);
    CREATE TABLE billing_gateway.accounts(id,provider,environment,external_account_id);
    CREATE TABLE billing_gateway.bindings(account_id,clinic_id,subscription_id,external_subscription_id,external_customer_id,external_checkout_id);
    CREATE TABLE billing_gateway.recontracts(account_id,clinic_id,subscription_id,id,external_subscription_id,external_customer_id,invoice_id,created_at,external_checkout_id);
    CREATE TABLE billing_gateway.recurring_payment_observations(account_id,clinic_id,subscription_id,external_subscription_id,external_customer_id,checkout_id);
    CREATE TABLE public.billing_events(id,clinic_id,type,created_at,payload);
    CREATE TABLE billing_gateway.event_inbox(account_id,event_id,clinic_id,subscription_id,event_type,external_subscription_id,external_customer_id,external_checkout_id,external_payment_id,received_at);
    CREATE TABLE billing_gateway.statement_scans(id,account_id,purpose,generation,state,started_at);
    CREATE TABLE billing_gateway.statement_scan_items(account_id,purpose,statement_id,scan_id,seen_generation,checkout_id,statement_created_at,conflict,payload);
    INSERT INTO billing_gateway.statement_scans VALUES
      ('scan-account-a','account-a','adjustments','g','complete','2026-12-31T00:00:00Z'),
      ('scan-account-b','account-b','adjustments','g','complete','2026-12-31T00:00:00Z');
    INSERT INTO billing_gateway.accounts VALUES('account-a','abacatepay','sandbox','conta_um'),('account-b','abacatepay','sandbox','conta_dois');
  `);
  for (const [clinic, sub, store] of [
    [alfa, a, 'account-a'],
    [beta, b, 'account-b'],
  ] as const) {
    db.prepare('INSERT INTO public.subscriptions VALUES(?,?,?,NULL)').run(
      sub,
      clinic,
      'abacatepay',
    );
    db.prepare("INSERT INTO billing_gateway.bindings VALUES(?,?,?,?,?,'bill_sintetico')").run(
      store,
      clinic,
      sub,
      'subs_original',
      'cust_sintetico',
    );
  }
  db.prepare(
    "INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,?,'2026-11-01','bill_nova')",
  ).run('account-a', alfa, a, nova, 'subs_nova', 'cust_sintetico', 'fatura_quitada');
});
afterEach(() => db.close());

const verified = (amount: number) => ({
  evidenceLevel: 'refund_debit_verified',
  refundDebitMinor: amount,
});
const readAlfa = (hasStatements = true) =>
  selectCentralNotices(gateway, alfa, a, account, hasStatements);

const firstCheck = { received: '2026-12-01T14:00:00Z', recorded: '2026-12-01T14:00:08Z' };
const nextCheck = { received: '2026-12-01T14:01:30Z', recorded: '2026-12-01T14:01:50Z' };
const refundCheck = (amount: number, times: typeof firstCheck) =>
  notice(alfa, a, 'subs_original', 'checkout.refunded', verified(amount), 'account-a', times);

describe('extrato disponível no instante da conferência', () => {
  it('preserva o primeiro parcial quando o segundo entra depois e só o confirma na próxima conferência', async () => {
    refundCheck(3000, firstCheck);
    statement('tran_parcial_um', [3000], { at: '2026-12-01T13:59:58Z' });
    const first = await readAlfa();
    expect(first.map((n) => n.debitoCentavos)).toEqual([3000]);

    statement('tran_parcial_dois', [3000], { at: '2026-12-01T14:00:36Z' });
    expect(await readAlfa()).toEqual(first);
    refundCheck(6000, nextCheck);
    const both = await readAlfa();
    expect(both.map((n) => [n.fato, n.debitoCentavos])).toEqual([
      ['debito_estorno_confirmado', 3000],
      ['debito_estorno_confirmado', 3000],
    ]);
    expect(new Set(both.map((n) => n.id)).size).toBe(2);
    expect(both.map((n) => n.id)).toContain(first[0]?.id);
    refundCheck(6000, nextCheck);
    expect(await readAlfa()).toEqual(both);
  });

  it('concilia conferências recebidas ou persistidas fora de ordem', async () => {
    refundCheck(6000, { received: firstCheck.received, recorded: nextCheck.recorded });
    refundCheck(3000, { received: '2026-12-01T14:00:04Z', recorded: firstCheck.recorded });
    statement('tran_segundo', [3000], { at: '2026-12-01T14:00:36Z' });
    statement('tran_primeiro', [3000], { at: firstCheck.recorded });
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000, 3000]);
  });

  it('distingue lançamentos separados por um microssegundo no mesmo milissegundo da conferência', async () => {
    const checked = '2026-12-01T14:00:08.123456Z';
    refundCheck(3000, { ...firstCheck, recorded: checked });
    statement('tran_no_corte', [3000], { at: checked });
    statement('tran_apos_corte', [3000], { at: '2026-12-01T14:00:08.123457Z' });
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000]);
    refundCheck(6000, nextCheck);
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000, 3000]);
  });

  it('preserva a conferência de zero anterior ao primeiro débito', async () => {
    notice(
      alfa,
      a,
      'subs_original',
      'checkout.refunded',
      {
        evidenceLevel: 'status_only',
        refundDebitMinor: 0,
      },
      'account-a',
      firstCheck,
    );
    statement('tran_posterior', [3000], { at: '2026-12-01T14:00:08.001Z' });
    refundCheck(3000, nextCheck);
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000]);
  });

  it('mantém o fim da janela do provedor exclusivo mesmo se a conferência terminar depois', async () => {
    refundCheck(3000, { ...firstCheck, recorded: nextCheck.recorded });
    statement('tran_antes', [3000], { at: '2026-12-01T14:00:59.999Z' });
    statement('tran_no_fim', [3000], { at: '2026-12-01T14:01:00Z' });
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000]);
  });

  it('mantém revisão se um item retrodatado torna a conferência antiga impossível de reconstruir', async () => {
    statement('tran_original', [3000], { at: '2026-12-01T13:59:58Z' });
    refundCheck(3000, firstCheck);
    expect((await readAlfa()).map((n) => n.debitoCentavos)).toEqual([3000]);
    statement('tran_atrasado', [3000], { at: '2026-12-01T14:00:07Z' });
    refundCheck(6000, nextCheck);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });
});

describe('identidade econômica dos ajustes', () => {
  it('duas entregas do mesmo pagamento exigem o lançamento para mostrar um débito', async () => {
    for (let i = 0; i < 15; i++)
      notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    notice(alfa, a, 'subs_nova', 'checkout.disputed');
    for (const hasStatements of [false, true]) {
      const pending = await readAlfa(hasStatements);
      expect(pending.map((n) => n.fato).sort()).toEqual(['aviso_disputa', 'estorno_em_revisao']);
      expect(pending.every((n) => n.debitoCentavos === null)).toBe(true);
    }
    statement('tran_mesmo', [6000]);
    const confirmed = await readAlfa();
    expect(confirmed).toHaveLength(2);
    expect(
      confirmed.filter((n) => n.fato === 'debito_estorno_confirmado').map((n) => n.debitoCentavos),
    ).toEqual([6000]);
  });

  it('preserva dois lançamentos parciais de mesmo valor e os movimentos distintos num lançamento', async () => {
    const end = { received: '2026-12-03T12:00:00Z' };
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(3000));
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(9000), 'account-a', end);
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(9000), 'account-a', end);
    statement('tran_parcial_1', [3000]);
    statement('tran_parcial_2', [3000], { at: '2026-12-02T11:00:00Z' });
    statement('tran_parcial_3', [1500, 1500], { at: '2026-12-03T11:00:00Z' });
    const facts = await readAlfa();
    expect(facts.map((n) => n.debitoCentavos).sort()).toEqual([1500, 1500, 3000, 3000]);
    expect(new Set(facts.map((n) => n.id)).size).toBe(4);
    expect(JSON.stringify(facts)).not.toMatch(/tran_parcial_|pay_sintetico|bill_sintetico/);
  });

  it('conserva o débito e a reversão como fatos distintos mesmo com reentrega', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    for (let i = 0; i < 2; i++)
      notice(alfa, a, 'subs_original', 'checkout.refunded', {
        evidenceLevel: 'status_only',
        refundDebitMinor: 6000,
        reversalObserved: true,
      });
    statement('tran_ajuste', [6000, 'reversal']);
    const facts = await readAlfa();
    expect(facts.map((n) => [n.fato, n.debitoCentavos])).toEqual(
      expect.arrayContaining([
        ['debito_estorno_confirmado', 6000],
        ['reversao_observada', null],
      ]),
    );
    expect(facts).toHaveLength(2);
  });

  it('separa pagamentos, mesmo que o total conferido pelo produtor seja o do checkout inteiro', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(9000));
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(9000), 'account-a', {
      payment: 'pay_dois',
    });
    statement('tran_primeiro', [5000]);
    statement('tran_segundo', [4000], { payment: 'pay_dois' });
    expect((await readAlfa()).map((n) => n.debitoCentavos).sort()).toEqual([4000, 5000]);
  });

  it('em duas contas com os mesmos IDs externos, atribui o valor só ao dono do checkout e à geração correta', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    notice(alfa, a, 'subs_nova', 'checkout.refunded', verified(6000));
    notice(beta, b, 'subs_original', 'checkout.refunded', verified(4000), 'account-b');
    statement('tran_comum', [6000]);
    statement('tran_comum', [4000], { store: 'account-b' });
    expect(await readAlfa()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          generation: a,
          fato: 'debito_estorno_confirmado',
          debitoCentavos: 6000,
        }),
        expect.objectContaining({
          generation: nova,
          fato: 'estorno_em_revisao',
          debitoCentavos: null,
        }),
      ]),
    );
    expect(
      await selectCentralNotices(
        gateway,
        beta,
        b,
        { ...account, account: 'conta_dois', generation: b },
        true,
      ),
    ).toEqual([expect.objectContaining({ generation: b, debitoCentavos: 4000 })]);
    expect(await selectCentralNotices(gateway, beta, a, account, true)).toEqual([]);
  });

  it('vincula o checkout de renovação à recontratação paga pelo registro local', async () => {
    db.prepare(
      'INSERT INTO billing_gateway.recurring_payment_observations VALUES(?,?,?,?,?,?)',
    ).run('account-a', alfa, a, 'subs_nova', 'cust_sintetico', 'bill_renovacao');
    notice(alfa, a, 'subs_nova', 'checkout.refunded', verified(2400), 'account-a', {
      checkout: 'bill_renovacao',
    });
    statement('tran_renovacao', [2400], { checkout: 'bill_renovacao' });
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ generation: nova, debitoCentavos: 2400 }),
    ]);
  });

  it.each([
    ['marcado em conflito', { conflict: true }],
    ['ID inconsistente no extrato', { ledgerId: 'tran_divergente' }],
    ['cliente divergente', { customer: 'cust_outro' }],
    ['pagamento indefinido', { payment: null }],
    ['geração desatualizada da varredura', { generation: 'anterior' }],
    ['fora da janela', { at: '2026-10-01T12:00:00Z' }],
  ] as const)('mantém revisão sem cifra para lançamento %s', async (_why, scope) => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    statement('tran_sintetico', [6000], scope);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('observações incompatíveis para a mesma janela nunca escolhem a maior, a última ou a soma', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(2000));
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    statement('tran_inconsistente', [6000]);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('sinaliza revisão quando o mesmo intervalo foi conferido como zero e como débito', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', {
      evidenceLevel: 'status_only',
      refundDebitMinor: 0,
    });
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    statement('tran_inconsistente', [6000]);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('um valor que coincide com um subconjunto não resolve um segundo lançamento sem varredura válida', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    statement('tran_conferida', [6000]);
    statement('tran_sem_cobertura', [6000], { generation: 'desatualizada' });
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('não mostra a cifra de um checkout reclamado por duas clínicas na mesma conta', async () => {
    db.prepare('INSERT INTO billing_gateway.bindings VALUES(?,?,?,?,?,?)').run(
      'account-a',
      beta,
      b,
      'subs_beta',
      'cust_sintetico',
      'bill_sintetico',
    );
    notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000));
    statement('tran_ambigua', [6000]);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({ fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('sem a identidade de pagamento da notificação, solicitar revisão preserva a origem local', async () => {
    const id = notice(alfa, a, 'subs_original', 'checkout.refunded', verified(6000), 'account-a', {
      payment: null,
    });
    statement('tran_sem_vinculo', [6000]);
    expect(await readAlfa()).toEqual([
      expect.objectContaining({
        id,
        generation: a,
        fato: 'estorno_em_revisao',
        debitoCentavos: null,
      }),
    ]);
  });
});

describe('histórico negativo AbacatePay por conta, clínica, assinatura e geração', () => {
  it('separa as duas clínicas com o mesmo identificador externo e preserva só os débitos comprovados', async () => {
    notice(alfa, a, 'subs_original', 'checkout.refunded', {
      evidenceLevel: 'refund_debit_verified',
      refundDebitMinor: 6000,
    });
    const dispute = notice(alfa, a, 'subs_nova', 'checkout.disputed', { refundDebitMinor: 7000 });
    notice(alfa, a, 'subs_original', 'checkout.refunded', {
      reversalObserved: true,
      evidenceLevel: 'status_only',
      refundDebitMinor: 6000,
    });
    const other = notice(beta, b, 'subs_original', 'checkout.lost', {}, 'account-b');
    notice(alfa, a, 'subs_original', 'checkout.refunded', {}, 'account-b');
    notice(alfa, a, 'subs_sem_pagamento', 'checkout.disputed');
    statement('tran_controle', [6000, 'reversal']);
    const facts = await selectCentralNotices(gateway, alfa, a, account, true);
    expect(facts).toHaveLength(3);
    expect(facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          generation: a,
          fato: 'debito_estorno_confirmado',
          debitoCentavos: 6000,
        }),
        expect.objectContaining({
          id: dispute,
          generation: nova,
          fato: 'aviso_disputa',
          debitoCentavos: null,
        }),
        expect.objectContaining({
          generation: a,
          fato: 'reversao_observada',
          debitoCentavos: null,
        }),
      ]),
    );
    expect(
      await selectCentralNotices(
        gateway,
        beta,
        b,
        {
          ...account,
          account: 'conta_dois',
          generation: b,
        },
        true,
      ),
    ).toEqual([
      expect.objectContaining({ id: other, fato: 'aviso_perda_disputa', debitoCentavos: null }),
    ]);
    expect(await selectCentralNotices(gateway, beta, a, account, true)).toEqual([]);
    expect(
      await selectCentralNotices(gateway, alfa, a, { ...account, generation: a }, true),
    ).toEqual([]);
    expect(
      await selectCentralNotices(gateway, alfa, a, { ...account, environment: 'production' }, true),
    ).toEqual([]);
  });

  it('não atribui débito a aviso parcial, evento sem origem verificável ou contratação não paga', async () => {
    const onlyNotice = notice(alfa, a, 'subs_original', 'checkout.refunded', {
      evidenceLevel: 'status_only',
      refundDebitMinor: 8500,
    });
    notice(alfa, a, 'subs_original', 'checkout.disputed', { clinicId: beta });
    notice(alfa, a, 'subs_original', 'checkout.disputed', { subscriptionId: b });
    notice(alfa, a, 'subs_original', 'checkout.disputed', { externalSubscriptionId: 'subs_nova' });
    notice(alfa, a, 'subs_original', 'checkout.disputed', { eventType: 'checkout.refunded' });
    db.prepare(
      "INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,NULL,'2026-12-01',NULL)",
    ).run('account-a', alfa, a, randomUUID(), 'subs_proposta', 'cust_sintetico');
    notice(alfa, a, 'subs_proposta', 'checkout.disputed');
    expect(await selectCentralNotices(gateway, alfa, a, account, true)).toEqual([
      expect.objectContaining({ id: onlyNotice, fato: 'estorno_em_revisao', debitoCentavos: null }),
    ]);
  });

  it('mostra uma conferência por evento e omite a recorrência associada a duas gerações', async () => {
    const original = notice(alfa, a, 'subs_original', 'checkout.disputed');
    const repeated = randomUUID();
    db.prepare(
      `INSERT INTO public.billing_events
      SELECT ?,clinic_id,type,?,payload FROM public.billing_events WHERE id=?`,
    ).run(repeated, '2026-12-02T10:00:00Z', original);
    expect(await selectCentralNotices(gateway, alfa, a, account, true)).toEqual([
      expect.objectContaining({ id: repeated, generation: a, fato: 'aviso_disputa' }),
    ]);
    db.prepare(
      "INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,?,'2026-10-01','bill_duplicada')",
    ).run('account-a', alfa, a, randomUUID(), 'subs_original', 'cust_sintetico', 'fatura_ambigua');
    expect(await selectCentralNotices(gateway, alfa, a, account, true)).toEqual([]);
  });
});
