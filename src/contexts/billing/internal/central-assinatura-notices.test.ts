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
) {
  const id = randomUUID();
  const event = randomUUID();
  db.prepare('INSERT INTO billing_gateway.event_inbox VALUES(?,?,?,?,?,?,?)').run(
    store,
    event,
    clinic,
    sub,
    kind,
    remote,
    'cust_sintetico',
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
    '2026-12-01T12:00:00Z',
    JSON.stringify(payload),
  );
  return id;
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(`
    ATTACH ':memory:' AS public;
    ATTACH ':memory:' AS billing_gateway;
    CREATE TABLE public.subscriptions(id,clinic_id,billing_provider,asaas_subscription_id);
    CREATE TABLE billing_gateway.accounts(id,provider,environment,external_account_id);
    CREATE TABLE billing_gateway.bindings(account_id,clinic_id,subscription_id,external_subscription_id,external_customer_id);
    CREATE TABLE billing_gateway.recontracts(account_id,clinic_id,subscription_id,id,external_subscription_id,external_customer_id,invoice_id,created_at);
    CREATE TABLE public.billing_events(id,clinic_id,type,created_at,payload);
    CREATE TABLE billing_gateway.event_inbox(account_id,event_id,clinic_id,subscription_id,event_type,external_subscription_id,external_customer_id);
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
    db.prepare('INSERT INTO billing_gateway.bindings VALUES(?,?,?,?,?)').run(
      store,
      clinic,
      sub,
      'subs_original',
      'cust_sintetico',
    );
  }
  db.prepare("INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,?,'2026-11-01')").run(
    'account-a',
    alfa,
    a,
    nova,
    'subs_nova',
    'cust_sintetico',
    'fatura_quitada',
  );
});
afterEach(() => db.close());

describe('histórico negativo AbacatePay por conta, clínica, assinatura e geração', () => {
  it('separa as duas clínicas com o mesmo identificador externo e preserva só os débitos comprovados', async () => {
    const debit = notice(alfa, a, 'subs_original', 'checkout.refunded', {
      evidenceLevel: 'refund_debit_verified',
      refundDebitMinor: 6000,
    });
    const dispute = notice(alfa, a, 'subs_nova', 'checkout.disputed', { refundDebitMinor: 7000 });
    const reversed = notice(alfa, a, 'subs_original', 'checkout.refunded', {
      reversalObserved: true,
      refundDebitMinor: 6000,
    });
    const other = notice(beta, b, 'subs_original', 'checkout.lost', {}, 'account-b');
    notice(alfa, a, 'subs_original', 'checkout.refunded', {}, 'account-b');
    notice(alfa, a, 'subs_sem_pagamento', 'checkout.disputed');
    const facts = await selectCentralNotices(gateway, alfa, a, account);
    expect(facts).toHaveLength(3);
    expect(facts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: debit,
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
          id: reversed,
          generation: a,
          fato: 'reversao_observada',
          debitoCentavos: null,
        }),
      ]),
    );
    expect(
      await selectCentralNotices(gateway, beta, b, {
        ...account,
        account: 'conta_dois',
        generation: b,
      }),
    ).toEqual([
      expect.objectContaining({ id: other, fato: 'aviso_perda_disputa', debitoCentavos: null }),
    ]);
    expect(await selectCentralNotices(gateway, beta, a, account)).toEqual([]);
    expect(await selectCentralNotices(gateway, alfa, a, { ...account, generation: a })).toEqual([]);
    expect(
      await selectCentralNotices(gateway, alfa, a, { ...account, environment: 'production' }),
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
    db.prepare("INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,NULL,'2026-12-01')").run(
      'account-a',
      alfa,
      a,
      randomUUID(),
      'subs_proposta',
      'cust_sintetico',
    );
    notice(alfa, a, 'subs_proposta', 'checkout.disputed');
    expect(await selectCentralNotices(gateway, alfa, a, account)).toEqual([
      expect.objectContaining({ id: onlyNotice, fato: 'aviso_estorno', debitoCentavos: null }),
    ]);
  });

  it('mostra uma conferência por evento e omite a recorrência associada a duas gerações', async () => {
    const original = notice(alfa, a, 'subs_original', 'checkout.disputed');
    const repeated = randomUUID();
    db.prepare(
      `INSERT INTO public.billing_events
      SELECT ?,clinic_id,type,?,payload FROM public.billing_events WHERE id=?`,
    ).run(repeated, '2026-12-02T10:00:00Z', original);
    expect(await selectCentralNotices(gateway, alfa, a, account)).toEqual([
      expect.objectContaining({ id: repeated, generation: a, fato: 'aviso_disputa' }),
    ]);
    db.prepare("INSERT INTO billing_gateway.recontracts VALUES(?,?,?,?,?,?,?,'2026-10-01')").run(
      'account-a',
      alfa,
      a,
      randomUUID(),
      'subs_original',
      'cust_sintetico',
      'fatura_ambigua',
    );
    expect(await selectCentralNotices(gateway, alfa, a, account)).toEqual([]);
  });
});
