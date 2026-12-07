import 'server-only';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { withTenant } from '@/lib/db/tenant';
import { billingAccountSchema, opaqueBillingId } from '@/lib/payments/saas/contracts';
import type { BillingGatewaySql } from '@/lib/payments/saas/postgres-store';
import { billingCycle, invoiceStatus, subscriptionBillingStatus } from '../schema';
import {
  centralNoticeSchema,
  centralStatementSchema,
  projectCentralNotices,
} from './central-assinatura-estornos';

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

/** Only the checked ledger and its matching inbox notification establish a historical fact. */
export async function selectCentralNotices(
  database: BillingGatewaySql,
  clinicId: string,
  subscriptionId: string,
  binding: Pick<z.infer<typeof bindingSchema>, 'environment' | 'account' | 'generation'>,
  hasStatements: boolean,
) {
  const rows = z.array(centralNoticeSchema).parse(
    await database.execute(sql`
    WITH origin AS (
      SELECT b.account_id,b.clinic_id,b.subscription_id,b.external_subscription_id,b.external_customer_id
      FROM billing_gateway.bindings b JOIN billing_gateway.accounts a ON a.id=b.account_id
      JOIN public.subscriptions s ON s.id=b.subscription_id AND s.clinic_id=b.clinic_id
      WHERE b.clinic_id=${clinicId} AND b.subscription_id=${subscriptionId}
        AND a.provider='abacatepay' AND a.environment=${binding.environment} AND a.external_account_id=${binding.account}
        AND s.billing_provider='abacatepay' AND s.asaas_subscription_id IS NULL
        AND coalesce((SELECT r.id FROM billing_gateway.recontracts r WHERE r.account_id=b.account_id
          AND r.clinic_id=b.clinic_id AND r.subscription_id=b.subscription_id AND r.invoice_id IS NOT NULL
          ORDER BY r.created_at DESC,r.id DESC LIMIT 1),b.subscription_id)=${binding.generation}
    ), generations AS (
      SELECT account_id,clinic_id,subscription_id,subscription_id AS generation,
        external_subscription_id,external_customer_id FROM origin
      UNION ALL
      SELECT r.account_id,r.clinic_id,r.subscription_id,r.id,r.external_subscription_id,r.external_customer_id
      FROM billing_gateway.recontracts r JOIN origin b ON b.account_id=r.account_id
        AND b.clinic_id=r.clinic_id AND b.subscription_id=r.subscription_id WHERE r.invoice_id IS NOT NULL
    ), identified AS (
      SELECT g.*,count(*) OVER (PARTITION BY g.account_id,g.external_subscription_id) AS matches
      FROM generations g WHERE g.external_subscription_id IS NOT NULL AND g.external_customer_id IS NOT NULL
    ), notices AS (
      SELECT be.id,g.generation,be.created_at AS "recordedAt",e.event_type AS "eventType",
        e.event_id delivery,e.received_at AS "receivedAt",g.external_customer_id customer,
        e.external_checkout_id checkout,e.external_payment_id payment,
        be.payload->>'evidenceLevel' AS evidence,CAST(be.payload->>'refundDebitMinor' AS text) AS debit,
        CAST(be.payload->'reversalObserved' AS text) AS reversal,
        row_number() OVER (PARTITION BY e.account_id,e.event_id ORDER BY be.created_at DESC,be.id DESC) AS revision
      FROM identified g JOIN public.billing_events be ON be.clinic_id=g.clinic_id
        AND be.type='subscription.financial.notification_checked' AND be.payload->>'provider'='abacatepay'
        AND be.payload->>'clinicId'=CAST(g.clinic_id AS text)
        AND be.payload->>'subscriptionId'=CAST(g.subscription_id AS text)
        AND be.payload->>'externalSubscriptionId'=g.external_subscription_id
        AND be.payload->>'accessEffect'='keep_paid_period_human_review'
      JOIN billing_gateway.event_inbox e ON e.account_id=g.account_id AND e.event_id=be.payload->>'eventId'
        AND e.clinic_id=g.clinic_id AND e.subscription_id=g.subscription_id
        AND e.event_type=be.payload->>'eventType'
        AND (e.external_subscription_id IS NULL OR e.external_subscription_id=g.external_subscription_id)
        AND (e.external_customer_id IS NULL OR e.external_customer_id=g.external_customer_id)
      WHERE g.matches=1 AND e.event_type IN ('checkout.refunded','checkout.disputed','checkout.lost','subscription.payment_failed')
    ), scoped AS (
      SELECT notices.*,first_value(id) OVER (
        PARTITION BY generation,"eventType",checkout,payment,
          CASE WHEN "eventType"='checkout.refunded' AND checkout IS NOT NULL AND payment IS NOT NULL THEN NULL ELSE delivery END
        ORDER BY "recordedAt" DESC,id DESC) AS "groupId"
      FROM notices WHERE revision=1 OR "eventType"='checkout.refunded'
    ), recent AS (
      SELECT "groupId" FROM scoped GROUP BY "groupId" ORDER BY max("recordedAt") DESC,"groupId" DESC LIMIT 12
    ) SELECT s.id,s.generation,s."groupId",s."recordedAt",CAST(s."recordedAt" AS text) AS "recordedMicros",
        s."receivedAt",s."eventType",s.evidence,
        s.debit,s.reversal,s.customer,s.checkout,s.payment FROM scoped s JOIN recent r ON r."groupId"=s."groupId"
      ORDER BY s."recordedAt" DESC,s.id DESC
  `),
  );
  const checkouts = [
    ...new Set(
      rows.flatMap((n) =>
        n.eventType === 'checkout.refunded' &&
        n.checkout &&
        n.payment &&
        (n.evidence === 'refund_debit_verified' || n.reversal === 'true')
          ? [n.checkout]
          : [],
      ),
    ),
  ];
  if (!hasStatements || !checkouts.length) return projectCentralNotices(rows, [], binding.account);
  const statements = z.array(centralStatementSchema).parse(
    await database.execute(sql`
    WITH requested(checkout) AS (VALUES ${sql.join(
      checkouts.map((id) => sql`(CAST(${id} AS text))`),
      sql`, `,
    )}),
    account AS (
      SELECT a.id FROM billing_gateway.accounts a JOIN billing_gateway.bindings b ON b.account_id=a.id
      WHERE a.provider='abacatepay' AND a.environment=${binding.environment} AND a.external_account_id=${binding.account}
        AND b.clinic_id=${clinicId} AND b.subscription_id=${subscriptionId}
        AND coalesce((SELECT r.id FROM billing_gateway.recontracts r WHERE r.account_id=b.account_id
          AND r.clinic_id=b.clinic_id AND r.subscription_id=b.subscription_id AND r.invoice_id IS NOT NULL
          ORDER BY r.created_at DESC,r.id DESC LIMIT 1),b.subscription_id)=${binding.generation}
    ), owners AS (
      SELECT b.account_id,b.clinic_id,b.subscription_id,b.subscription_id generation,b.external_customer_id customer,q.checkout
        FROM requested q JOIN billing_gateway.bindings b ON b.external_checkout_id=q.checkout JOIN account a ON a.id=b.account_id
      UNION SELECT r.account_id,r.clinic_id,r.subscription_id,r.id,r.external_customer_id,q.checkout
        FROM requested q JOIN billing_gateway.recontracts r ON r.external_checkout_id=q.checkout JOIN account a ON a.id=r.account_id
        WHERE r.invoice_id IS NOT NULL
      UNION SELECT o.account_id,o.clinic_id,o.subscription_id,coalesce(r.id,b.subscription_id),o.external_customer_id,q.checkout
        FROM requested q JOIN billing_gateway.recurring_payment_observations o ON o.checkout_id=q.checkout
        JOIN account a ON a.id=o.account_id JOIN billing_gateway.bindings b ON b.account_id=o.account_id
          AND b.clinic_id=o.clinic_id AND b.subscription_id=o.subscription_id
        LEFT JOIN billing_gateway.recontracts r ON r.account_id=o.account_id AND r.clinic_id=o.clinic_id
          AND r.subscription_id=o.subscription_id AND r.external_subscription_id=o.external_subscription_id
          AND r.external_customer_id=o.external_customer_id AND r.invoice_id IS NOT NULL
        WHERE r.id IS NOT NULL OR (b.external_subscription_id=o.external_subscription_id AND b.external_customer_id=o.external_customer_id)
    ), ownership AS (
      SELECT owners.*,count(*) OVER (PARTITION BY account_id,checkout) matches FROM owners
    ), scoped AS (
      SELECT i.checkout_id checkout,o.generation,o.customer,i.statement_id AS "statementId",i.statement_created_at AS at,
        CASE WHEN i.conflict OR s.state<>'complete' OR s.generation<>i.seen_generation
          OR i.statement_created_at>s.started_at THEN 1 ELSE 0 END AS conflict,CAST(i.payload AS text) AS body
      FROM billing_gateway.statement_scan_items i
      JOIN billing_gateway.statement_scans s ON s.id=i.scan_id AND s.account_id=i.account_id AND s.purpose=i.purpose
      JOIN ownership o ON o.account_id=i.account_id AND o.checkout=i.checkout_id AND o.matches=1
      WHERE i.purpose='adjustments' AND o.customer IS NOT NULL
        AND o.clinic_id=${clinicId} AND o.subscription_id=${subscriptionId}
    ) SELECT checkout,generation,customer,"statementId",at,CAST(at AS text) AS "statementMicros",conflict,body FROM scoped
  `),
  );
  return projectCentralNotices(rows, statements, binding.account);
}

/** Private facts are bounded again by the tenant-visible subscription and clinic. */
export async function selectCentralBinding(
  database: BillingGatewaySql,
  clinicId: string,
  subscriptionId: string,
) {
  const [schema] = z
    .tuple([z.object({ hasBindings: z.boolean(), hasStatements: z.boolean(), ready: z.boolean() })])
    .parse(
      await database.execute(sql`
    SELECT to_regclass('billing_gateway.bindings') IS NOT NULL AS "hasBindings",
      (to_regclass('billing_gateway.statement_scans') IS NOT NULL
      AND to_regclass('billing_gateway.recurring_payment_observations') IS NOT NULL
      AND to_regclass('billing_gateway.statement_scan_items') IS NOT NULL) AS "hasStatements",
      to_regclass('billing_gateway.bindings') IS NOT NULL
      AND to_regclass('billing_gateway.accounts') IS NOT NULL
      AND to_regclass('billing_gateway.event_inbox') IS NOT NULL
      AND to_regclass('billing_gateway.paid_checkouts') IS NOT NULL
      AND to_regclass('billing_gateway.recurring_access_periods') IS NOT NULL
      AND to_regclass('billing_gateway.recontracts') IS NOT NULL
      AND to_regclass('billing_gateway.cancellations') IS NOT NULL AS ready
  `),
    );
  if (!schema.hasBindings) return null;
  if (!schema.ready) {
    const [row] = z.tuple([z.object({ linked: z.boolean() })]).parse(
      await database.execute(sql`
      SELECT EXISTS (SELECT 1 FROM billing_gateway.bindings
        WHERE clinic_id=${clinicId}::uuid AND subscription_id=${subscriptionId}::uuid) AS linked
    `),
    );
    // An existing but unreadable binding must never be mistaken for a legacy account.
    return row.linked ? undefined : null;
  }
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
          AND e.clinic_id=b.clinic_id AND e.subscription_id=b.subscription_id AND e.event_type=be.payload->>'eventType'
          AND (e.external_subscription_id IS NULL OR e.external_subscription_id=coalesce(r.external_subscription_id,b.external_subscription_id))
          AND (e.external_customer_id IS NULL OR e.external_customer_id=coalesce(r.external_customer_id,b.external_customer_id))
        WHERE be.clinic_id=b.clinic_id AND be.type='subscription.financial.notification_checked'
          AND be.payload->>'clinicId'=b.clinic_id::text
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
  if (!binding) return null;
  const notices =
    binding.provider === 'abacatepay'
      ? await selectCentralNotices(
          database,
          clinicId,
          subscriptionId,
          binding,
          schema.hasStatements,
        )
      : [];
  return { ...binding, notices };
}
