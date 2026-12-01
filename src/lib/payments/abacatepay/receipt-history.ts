import 'server-only';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { dbAdmin } from '@/lib/db';
import { validAbacatePayReceiptUrl } from './webhook';

/**
 * The caller first reads paid invoice IDs through tenant RLS. This private
 * gateway lookup repeats the clinic, invoice and subscription binding before
 * exposing a provider link. It never treats a URL as payment evidence.
 */
export async function getAbacatePayReceiptsForInvoices(
  clinicId: string,
  invoiceIds: string[],
): Promise<Map<string, string>> {
  const clinic = z.uuid().parse(clinicId);
  const ids = z.array(z.uuid()).min(1).max(12).parse(invoiceIds);
  const [schema] = z.tuple([z.object({ available: z.boolean() })]).parse(
    await dbAdmin.execute(sql`SELECT EXISTS (
      SELECT 1 FROM pg_attribute WHERE attrelid='billing_gateway.event_inbox'::regclass
        AND attname='receipt_url' AND NOT attisdropped
    ) AS available`),
  );
  if (!schema.available) return new Map();
  const invoiceList = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = z
    .array(z.object({ invoice_id: z.uuid(), receipt_url: z.string() }))
    .max(12)
    .parse(
      await dbAdmin.execute(sql`
        WITH linked AS (
          SELECT event.account_id,paid.invoice_id,paid.clinic_id,paid.subscription_id,event.receipt_url
          FROM billing_gateway.event_inbox event
          JOIN billing_gateway.paid_checkouts paid ON paid.account_id=event.account_id
            AND paid.checkout_id=event.external_checkout_id
          JOIN billing_gateway.bindings binding ON binding.account_id=paid.account_id
            AND binding.subscription_id=paid.subscription_id AND binding.clinic_id=paid.clinic_id
            AND binding.external_subscription_id=event.external_subscription_id
            AND binding.external_customer_id=event.external_customer_id
          WHERE event.event_type='subscription.completed' AND event.state='applied'
            AND event.external_payment_id IS NOT NULL AND event.receipt_url IS NOT NULL
            AND paid.clinic_id=${clinic}::uuid AND paid.invoice_id IN (${invoiceList})
          UNION ALL
          SELECT event.account_id,recontract.invoice_id,recontract.clinic_id,
            recontract.subscription_id,event.receipt_url
          FROM billing_gateway.event_inbox event
          JOIN billing_gateway.recontracts recontract ON recontract.account_id=event.account_id
            AND recontract.external_checkout_id=event.external_checkout_id
            AND recontract.external_subscription_id=event.external_subscription_id
            AND recontract.external_customer_id=event.external_customer_id
            AND recontract.invoice_id IS NOT NULL
          WHERE event.event_type='subscription.completed' AND event.state='applied'
            AND event.external_payment_id IS NOT NULL AND event.receipt_url IS NOT NULL
            AND recontract.clinic_id=${clinic}::uuid AND recontract.invoice_id IN (${invoiceList})
          UNION ALL
          SELECT event.account_id,period.invoice_id,period.clinic_id,
            period.subscription_id,event.receipt_url
          FROM billing_gateway.event_inbox event
          JOIN billing_gateway.recurring_access_periods period ON period.account_id=event.account_id
            AND period.payment_id=event.external_payment_id
            AND period.external_subscription_id=event.external_subscription_id
          JOIN billing_gateway.recurring_payment_observations observation
            ON observation.account_id=period.account_id AND observation.payment_id=period.payment_id
            AND observation.subscription_id=period.subscription_id
            AND observation.clinic_id=period.clinic_id
            AND observation.external_customer_id=event.external_customer_id
          WHERE event.event_type='subscription.renewed' AND event.state='applied'
            AND event.receipt_url IS NOT NULL
            AND period.clinic_id=${clinic}::uuid AND period.invoice_id IN (${invoiceList})
        )
        SELECT invoice.id::text invoice_id,min(linked.receipt_url) receipt_url
        FROM linked
        JOIN billing_gateway.accounts account ON account.id=linked.account_id
          AND account.provider='abacatepay'
        JOIN public.invoices invoice ON invoice.id=linked.invoice_id
          AND invoice.clinic_id=linked.clinic_id AND invoice.subscription_id=linked.subscription_id
        JOIN public.subscriptions subscription ON subscription.id=invoice.subscription_id
          AND subscription.clinic_id=invoice.clinic_id
          AND subscription.billing_provider='abacatepay'
        WHERE invoice.clinic_id=${clinic}::uuid AND invoice.id IN (${invoiceList})
          AND invoice.status='paid'
        GROUP BY invoice.id
        HAVING count(DISTINCT linked.receipt_url)=1`),
    );
  const receipts = new Map<string, string>();
  for (const row of rows) {
    const url = validAbacatePayReceiptUrl(row.receipt_url);
    if (url) receipts.set(row.invoice_id, url);
  }
  return receipts;
}
