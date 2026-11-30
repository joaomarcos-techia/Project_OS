import 'server-only';

import { and, desc, eq } from 'drizzle-orm';

import { withTenant } from '@/lib/db/tenant';

import { invoices, subscriptions } from '../schema';

/** The tenant role enforces RLS; the current subscription also bounds the history. */
export async function getSubscriptionInvoiceHistory(clinicId: string) {
  return withTenant(clinicId, (tx) =>
    tx
      .select({
        id: invoices.id,
        totalAmount: invoices.totalAmount,
        status: invoices.status,
        dueDate: invoices.dueDate,
        receiptUrl: invoices.receiptUrl,
      })
      .from(invoices)
      .innerJoin(
        subscriptions,
        and(
          eq(invoices.subscriptionId, subscriptions.id),
          eq(invoices.clinicId, subscriptions.clinicId),
        ),
      )
      .where(
        and(
          eq(invoices.clinicId, clinicId),
          eq(subscriptions.clinicId, clinicId),
          eq(subscriptions.billingProvider, 'abacatepay'),
        ),
      )
      .orderBy(desc(invoices.createdAt))
      .limit(12),
  );
}
