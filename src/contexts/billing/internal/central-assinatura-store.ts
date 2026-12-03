import 'server-only';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { withTenant } from '@/lib/db/tenant';
import { billingAccountSchema, opaqueBillingId } from '@/lib/payments/saas/contracts';
import type { BillingGatewaySql } from '@/lib/payments/saas/postgres-store';
import { billingCycle, invoiceStatus, subscriptionBillingStatus } from '../schema';

const amount = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const instant = z.coerce.date().nullable();
const provider = billingAccountSchema.unwrap().shape.provider;
const contractSchema = z.object({
  id: z.uuid(),
  provider,
  localSubscription: z.string().nullable(),
  localCustomer: z.string().nullable(),
  status: z.enum(subscriptionBillingStatus.enumValues),
  clinicStatus: z.enum([
    'trial',
    'active',
    'suspended_readonly',
    'suspended',
    'cancelled',
    'pending_payment',
  ]),
  plan: z.string(),
  priceId: z.uuid(),
  amount: amount.nullable(),
  currency: z.string().nullable(),
  cycle: z.enum(billingCycle.enumValues).nullable(),
  campaign: z.string().nullable(),
  start: instant,
  end: instant,
  trialEnd: instant,
  enforceTrial: z.boolean(),
  graceEnd: instant,
  cancelAtEnd: z.boolean(),
  pendingKind: z.enum(['upgrade', 'downgrade', 'cycle_change', 'cancellation']).nullable(),
  pendingAt: instant,
});

const invoiceSchema = z.object({
  id: z.uuid(),
  total: amount,
  status: z.enum(invoiceStatus.enumValues),
  due: z.iso.date(),
  start: z.iso.date().nullable(),
  end: z.iso.date().nullable(),
  paidAt: instant,
});

/** Public billing facts are read under tenant RLS. An old price is selected by its fixed ID. */
export async function readCentralTenant(clinicId: string) {
  return withTenant(clinicId, async (tx) => {
    const [contract] = z
      .array(contractSchema)
      .max(1)
      .parse(
        await tx.execute(sql`
      SELECT s.id,s.billing_provider provider,s.asaas_subscription_id "localSubscription",
        customer.asaas_customer_id "localCustomer",s.billing_status status,c.status "clinicStatus",
        p.name plan,s.price_id "priceId",pr.amount::text,pr.currency,pr.billing_cycle cycle,
        pr.campaign_code campaign,s.current_period_start start,s.current_period_end "end",
        s.trial_ends_at "trialEnd",s.enforce_trial_deadline "enforceTrial",
        s.grace_period_until "graceEnd",s.cancel_at_period_end "cancelAtEnd",
        pending.kind "pendingKind",pending.effective_at "pendingAt"
      FROM public.subscriptions s
      JOIN public.clinics c ON c.id=s.clinic_id
      JOIN public.plans p ON p.id=s.plan_id
      LEFT JOIN public.prices pr ON pr.id=s.price_id AND pr.plan_id=s.plan_id
      LEFT JOIN public.billing_customers customer ON customer.clinic_id=s.clinic_id
      LEFT JOIN LATERAL (
        SELECT req.kind,req.effective_at FROM public.subscription_change_requests req
        WHERE req.clinic_id=s.clinic_id AND req.subscription_id=s.id
          AND req.status IN ('scheduled','pending_payment')
        ORDER BY req.created_at DESC,req.id DESC LIMIT 1
      ) pending ON true
      WHERE s.clinic_id=${clinicId}::uuid
    `),
      );
    if (!contract) return null;
    const scope = sql`i.clinic_id=${clinicId}::uuid AND i.subscription_id=${contract.id}::uuid`;
    const invoice = sql`SELECT i.id,i.total_amount::text total,i.status,i.due_date::text due,
      i.period_start::text start,i.period_end::text "end",i.paid_at "paidAt" FROM public.invoices i`;
    const history = z
      .array(invoiceSchema)
      .max(12)
      .parse(
        await tx.execute(sql`
      ${invoice} WHERE ${scope} ORDER BY i.created_at DESC,i.id DESC LIMIT 12
    `),
      );
    // A second open invoice makes the obligation ambiguous, even outside the last 12 records.
    const open = z
      .array(invoiceSchema)
      .max(2)
      .parse(
        await tx.execute(sql`
      ${invoice} WHERE ${scope} AND i.status IN ('open','partial','overdue')
      ORDER BY i.due_date,i.id LIMIT 2
    `),
      );
    return { contract, history, open };
  });
}

const bindingSchema = z.object({
  provider,
  environment: z.enum(['sandbox', 'production']),
  account: opaqueBillingId,
  customer: opaqueBillingId.nullable(),
  remoteSubscription: opaqueBillingId.nullable(),
  generation: z.uuid(),
  method: z.string().nullable(),
  cancellationRequested: z.boolean(),
  cancellationConfirmed: z.boolean(),
  underReview: z.boolean(),
  checkedNotice: z.boolean(),
});

/** Private facts are bounded again by the tenant-visible subscription and clinic. */
export async function selectCentralBinding(
  database: BillingGatewaySql,
  clinicId: string,
  subscriptionId: string,
) {
  const [schema] = z.tuple([z.object({ ready: z.boolean() })]).parse(
    await database.execute(sql`
    SELECT to_regclass('billing_gateway.bindings') IS NOT NULL
      AND to_regclass('billing_gateway.accounts') IS NOT NULL
      AND to_regclass('billing_gateway.event_inbox') IS NOT NULL
      AND to_regclass('billing_gateway.paid_checkouts') IS NOT NULL
      AND to_regclass('billing_gateway.recurring_access_periods') IS NOT NULL
      AND to_regclass('billing_gateway.recontracts') IS NOT NULL
      AND to_regclass('billing_gateway.cancellations') IS NOT NULL AS ready
  `),
  );
  if (!schema.ready) return null;
  const [binding] = z
    .array(bindingSchema)
    .max(1)
    .parse(
      await database.execute(sql`
    SELECT a.provider,a.environment,a.external_account_id account,
      coalesce(r.external_customer_id,b.external_customer_id) customer,
      coalesce(r.external_subscription_id,b.external_subscription_id) "remoteSubscription",
      coalesce(r.id,b.subscription_id) generation,i.payment_method method,
      (c.requested_at IS NOT NULL) "cancellationRequested",(c.confirmed_at IS NOT NULL) "cancellationConfirmed",
      (EXISTS (SELECT 1 FROM billing_gateway.event_inbox e WHERE e.account_id=b.account_id
        AND e.clinic_id=b.clinic_id AND e.subscription_id=b.subscription_id AND e.state='review'
        AND e.external_subscription_id=coalesce(r.external_subscription_id,b.external_subscription_id)
        AND e.external_customer_id=coalesce(r.external_customer_id,b.external_customer_id))
       OR EXISTS (SELECT 1 FROM billing_gateway.recurring_access_periods ap
         WHERE ap.account_id=b.account_id AND ap.clinic_id=b.clinic_id AND ap.subscription_id=b.subscription_id
           AND ap.external_subscription_id=coalesce(r.external_subscription_id,b.external_subscription_id)
           AND ap.access_effect='review')) "underReview",
      EXISTS (SELECT 1 FROM public.billing_events be JOIN billing_gateway.event_inbox e
        ON e.account_id=b.account_id AND e.event_id=be.payload->>'eventId'
        WHERE be.clinic_id=b.clinic_id AND be.type='subscription.financial.notification_checked'
          AND be.payload->>'provider'='abacatepay' AND be.payload->>'subscriptionId'=b.subscription_id::text
          AND be.payload->>'externalSubscriptionId'=coalesce(r.external_subscription_id,b.external_subscription_id)
          AND be.payload->>'accessEffect'='keep_paid_period_human_review') "checkedNotice"
    FROM billing_gateway.bindings b JOIN billing_gateway.accounts a ON a.id=b.account_id
    LEFT JOIN LATERAL (
      SELECT rc.id,rc.external_customer_id,rc.external_subscription_id,rc.invoice_id
      FROM billing_gateway.recontracts rc WHERE rc.account_id=b.account_id
        AND rc.clinic_id=b.clinic_id AND rc.subscription_id=b.subscription_id AND rc.invoice_id IS NOT NULL
      ORDER BY rc.created_at DESC,rc.id DESC LIMIT 1
    ) r ON true
    LEFT JOIN billing_gateway.paid_checkouts paid ON paid.account_id=b.account_id
      AND paid.clinic_id=b.clinic_id AND paid.subscription_id=b.subscription_id
      AND paid.checkout_id=b.external_checkout_id
    LEFT JOIN public.invoices i ON i.id=coalesce(r.invoice_id,paid.invoice_id)
      AND i.clinic_id=b.clinic_id AND i.subscription_id=b.subscription_id AND i.status='paid'
    LEFT JOIN billing_gateway.cancellations c ON c.account_id=b.account_id
      AND c.clinic_id=b.clinic_id AND c.subscription_id=b.subscription_id
      AND c.external_subscription_id=coalesce(r.external_subscription_id,b.external_subscription_id)
      AND c.external_customer_id=coalesce(r.external_customer_id,b.external_customer_id)
    WHERE b.clinic_id=${clinicId}::uuid AND b.subscription_id=${subscriptionId}::uuid
  `),
    );
  return binding ?? null;
}
