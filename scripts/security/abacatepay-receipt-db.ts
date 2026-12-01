/** Real migration chain on loopback PostgreSQL with synthetic event identities. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import { readMigrations, startScratchSchema } from './scratch-schema';

const PORT = 55496;
const cluster = await startScratchSchema({ port: PORT });
const { sql } = cluster;
let checks = 0;

async function rejects(operation: () => Promise<unknown>, code: string) {
  await assert.rejects(operation, (error: unknown) => {
    assert.ok(error instanceof Error && 'code' in error);
    assert.equal(error.code, code);
    return true;
  });
  checks++;
}

try {
  assert.equal(new URL(cluster.url).hostname, '127.0.0.1');
  const [schema] = await sql<{ receipt_column: boolean; invoice_column: boolean; rls: boolean }[]>`
    SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='billing_gateway'
        AND table_name='event_inbox' AND column_name='receipt_url') receipt_column,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='invoices' AND column_name='receipt_url') invoice_column,
      (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class
        WHERE oid='billing_gateway.event_inbox'::regclass) rls`;
  assert.deepEqual(schema, { receipt_column: true, invoice_column: false, rls: true });
  checks++;

  const account = randomUUID();
  await sql`INSERT INTO billing_gateway.accounts(id,provider,environment,external_account_id)
    VALUES (${account}::uuid,'abacatepay','sandbox','synthetic_receipt_account')`;
  const eventId = 'evt_receipt_synthetic';
  const receipt = 'https://app.abacatepay.com/receipt/synthetic_1';
  await sql`INSERT INTO billing_gateway.event_inbox
    (account_id,event_id,event_type,payload_hash,external_payment_id,receipt_url)
    VALUES (${account}::uuid,${eventId},'subscription.completed',${'a'.repeat(64)},
      'pay_receipt_synthetic',${receipt})`;
  const [stored] = await sql<{ receipt_url: string }[]>`
    SELECT receipt_url FROM billing_gateway.event_inbox
    WHERE account_id=${account}::uuid AND event_id=${eventId}`;
  assert.equal(stored?.receipt_url, receipt);
  checks++;

  await rejects(
    () => sql`UPDATE billing_gateway.event_inbox SET receipt_url='https://app.abacatepay.com/receipt/forged'
      WHERE account_id=${account}::uuid AND event_id=${eventId}`,
    '23514',
  );
  await rejects(
    () => sql`INSERT INTO billing_gateway.event_inbox
      (account_id,event_id,event_type,payload_hash,external_payment_id,receipt_url)
      VALUES (${account}::uuid,'evt_bad_origin','subscription.completed',${'b'.repeat(64)},
        'pay_bad_origin','https://evil.test/receipt/synthetic')`,
    '23514',
  );
  await rejects(
    () => sql`INSERT INTO billing_gateway.event_inbox
      (account_id,event_id,event_type,payload_hash,external_payment_id,receipt_url)
      VALUES (${account}::uuid,'evt_unpaid','subscription.payment_failed',${'c'.repeat(64)},
        'pay_unpaid',${receipt})`,
    '23514',
  );
  await rejects(
    () =>
      sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE authenticated`;
        await tx`SELECT receipt_url FROM billing_gateway.event_inbox WHERE account_id=${account}::uuid`;
      }),
    '42501',
  );

  const clinic = randomUUID();
  const owner = randomUUID();
  await sql`INSERT INTO auth.users(id,email) VALUES (${owner}::uuid,${`${owner}@example.invalid`})`;
  await sql`INSERT INTO public.clinics(id,slug,nome,status)
    VALUES (${clinic}::uuid,${`receipt-${clinic.slice(0, 8)}`},'Synthetic receipt clinic','active')`;
  await sql`INSERT INTO public.profiles(id,clinic_id,nome,role,ativo,invite_accepted_at)
    VALUES (${owner}::uuid,${clinic}::uuid,'Synthetic owner','owner',true,now())`;
  const [catalog] = await sql<{ plan_id: string; price_id: string; amount: string }[]>`
    SELECT plan.id plan_id,price.id price_id,price.amount::text amount
    FROM public.plans plan JOIN public.prices price ON price.plan_id=plan.id
    WHERE plan.code='clinica_2026_2' AND price.billing_cycle='monthly'
      AND price.active_until IS NULL AND price.campaign_code IS NULL LIMIT 1`;
  assert.ok(catalog);
  const [subscription] = await sql<{ id: string }[]>`
    INSERT INTO public.subscriptions
      (clinic_id,plan_id,price_id,billing_status,billing_provider,trial_ends_at)
    VALUES (${clinic}::uuid,${catalog.plan_id}::uuid,${catalog.price_id}::uuid,
      'active','abacatepay',now()+interval '14 days') RETURNING id::text`;
  assert.ok(subscription);
  const [invoice] = await sql<{ id: string }[]>`
    INSERT INTO public.invoices
      (clinic_id,subscription_id,total_amount,status,due_date,period_start,period_end,paid_at,payment_method)
    VALUES (${clinic}::uuid,${subscription.id}::uuid,${catalog.amount},'paid',current_date,
      current_date,current_date+30,now(),'CARD') RETURNING id::text`;
  assert.ok(invoice);
  await sql`INSERT INTO billing_gateway.bindings
    (subscription_id,clinic_id,account_id,external_customer_id,external_checkout_id,
      external_subscription_id)
    VALUES (${subscription.id}::uuid,${clinic}::uuid,${account}::uuid,'cust_receipt_test',
      'bill_receipt_test','subs_receipt_test')`;
  await sql`INSERT INTO billing_gateway.paid_checkouts
    (account_id,checkout_id,subscription_id,clinic_id,invoice_id,period_start,period_end)
    VALUES (${account}::uuid,'bill_receipt_test',${subscription.id}::uuid,${clinic}::uuid,
      ${invoice.id}::uuid,now(),now()+interval '1 month')`;
  const boundEvent = 'evt_receipt_bound';
  await sql`INSERT INTO billing_gateway.event_inbox
    (account_id,event_id,event_type,payload_hash,subscription_id,clinic_id,
      external_subscription_id,external_checkout_id,external_payment_id,external_customer_id,receipt_url)
    VALUES (${account}::uuid,${boundEvent},'subscription.completed',${'d'.repeat(64)},
      ${subscription.id}::uuid,${clinic}::uuid,'subs_receipt_test','bill_receipt_test',
      'pay_receipt_bound','cust_receipt_test',${receipt})`;

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: cluster.url,
    DATABASE_URL_RUNTIME: cluster.url,
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_synthetic_receipt',
    SUPABASE_PROJECT_ENV: 'dev',
  });
  const { getAbacatePayReceiptsForInvoices } =
    await import('../../src/lib/payments/abacatepay/receipt-history');
  assert.equal((await getAbacatePayReceiptsForInvoices(clinic, [invoice.id])).size, 0);
  checks++;
  await sql`UPDATE billing_gateway.event_inbox SET state='applied',processed_at=now()
    WHERE account_id=${account}::uuid AND event_id=${boundEvent}`;
  assert.deepEqual(
    await getAbacatePayReceiptsForInvoices(clinic, [invoice.id]),
    new Map([[invoice.id, receipt]]),
  );
  checks++;
  assert.equal((await getAbacatePayReceiptsForInvoices(randomUUID(), [invoice.id])).size, 0);
  checks++;

  const [renewalInvoice] = await sql<{ id: string }[]>`
    INSERT INTO public.invoices
      (clinic_id,subscription_id,total_amount,status,due_date,period_start,period_end,paid_at,payment_method)
    VALUES (${clinic}::uuid,${subscription.id}::uuid,${catalog.amount},'paid',current_date,
      current_date,current_date+30,now(),'PIX') RETURNING id::text`;
  assert.ok(renewalInvoice);
  const renewalReceipt = 'https://app.abacatepay.com/receipt/synthetic_renewal';
  const renewalEvent = 'evt_receipt_renewed';
  const renewalPayment = 'pay_receipt_renewal';
  await sql`INSERT INTO billing_gateway.event_inbox
    (account_id,event_id,event_type,payload_hash,subscription_id,clinic_id,
      external_subscription_id,external_checkout_id,external_payment_id,external_customer_id,receipt_url)
    VALUES (${account}::uuid,${renewalEvent},'subscription.renewed',${'e'.repeat(64)},
      ${subscription.id}::uuid,${clinic}::uuid,'subs_receipt_test','bill_receipt_renewal',
      ${renewalPayment},'cust_receipt_test',${renewalReceipt})`;
  await sql`INSERT INTO billing_gateway.recurring_payment_observations
    (account_id,payment_id,statement_id,checkout_id,origin_checkout_id,
      external_subscription_id,external_customer_id,subscription_id,clinic_id,source_event_id,
      price_id,product_id,amount_minor,currency,charge_created_at,confirmed_at,
      observed_recurrence,settlement)
    VALUES (${account}::uuid,${renewalPayment},'tran_receipt_renewal','bill_receipt_renewal',
      'bill_receipt_test','subs_receipt_test','cust_receipt_test',${subscription.id}::uuid,
      ${clinic}::uuid,${renewalEvent},${catalog.price_id}::uuid,'prod_synthetic_receipt',
      (${catalog.amount}::numeric*100)::bigint,'BRL',now(),now(),'running','unknown')`;
  await sql`INSERT INTO billing_gateway.recurring_access_periods
    (account_id,payment_id,external_subscription_id,subscription_id,clinic_id,invoice_id,
      cycle_index,anchor_start,period_start,period_end,access_effect)
    VALUES (${account}::uuid,${renewalPayment},'subs_receipt_test',${subscription.id}::uuid,
      ${clinic}::uuid,${renewalInvoice.id}::uuid,1,'2026-01-01T00:00:00Z',
      '2026-02-01T00:00:00Z','2026-03-01T00:00:00Z','advanced')`;
  assert.equal((await getAbacatePayReceiptsForInvoices(clinic, [renewalInvoice.id])).size, 0);
  checks++;
  await sql`UPDATE billing_gateway.event_inbox SET state='applied',processed_at=now()
    WHERE account_id=${account}::uuid AND event_id=${renewalEvent}`;
  assert.deepEqual(
    await getAbacatePayReceiptsForInvoices(clinic, [renewalInvoice.id]),
    new Map([[renewalInvoice.id, renewalReceipt]]),
  );
  checks++;
} finally {
  await cluster.stop();
}

// A deployment before 0175 must still accept existing subscription webhooks.
const legacy = await startScratchSchema({
  port: PORT,
  migrations: (await readMigrations()).filter(({ file }) => !file.startsWith('0175_')),
});
try {
  const accountId = randomUUID();
  const externalAccountId = 'synthetic_legacy_receipt_account';
  await legacy.sql`INSERT INTO billing_gateway.accounts(id,provider,environment,external_account_id)
    VALUES (${accountId}::uuid,'abacatepay','sandbox',${externalAccountId})`;
  const dialect = new PgDialect();
  const { createPostgresGatewayInbox } = await import('../../src/lib/payments/saas/postgres-store');
  const inbox = createPostgresGatewayInbox(
    { provider: 'abacatepay', environment: 'sandbox', accountId: externalAccountId },
    {
      async execute(statement: SQL) {
        const query = dialect.sqlToQuery(statement);
        return legacy.sql.unsafe(query.sql, z.array(z.string().nullable()).parse(query.params));
      },
    },
  );
  const legacyEvent = {
    eventId: 'evt_legacy_receipt_test',
    eventType: 'subscription.completed',
    subscriptionId: 'subs_legacy_receipt_test',
    checkoutId: 'bill_legacy_receipt_test',
    paymentId: 'pay_legacy_receipt_test',
    customerId: 'cust_legacy_receipt_test',
    receiptUrl: 'https://app.abacatepay.com/receipt/synthetic_legacy',
  };
  assert.equal(await inbox.accept(legacyEvent, 'f'.repeat(64)), 'accepted');
  assert.equal(await inbox.accept(legacyEvent, 'f'.repeat(64)), 'duplicate');
  const [saved] = await legacy.sql<{ event_id: string }[]>`
    SELECT event_id FROM billing_gateway.event_inbox
    WHERE account_id=${accountId}::uuid AND event_id=${legacyEvent.eventId}`;
  assert.equal(saved?.event_id, legacyEvent.eventId);
  checks++;
  console.log(`[abacatepay-receipt-db] PASS ${checks} checks including pre-0175 compatibility`);
} finally {
  await legacy.stop();
}
