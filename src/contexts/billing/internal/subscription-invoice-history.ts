import 'server-only';

import { and, desc, eq } from 'drizzle-orm';

import { withTenant } from '@/lib/db/tenant';
import { getAbacatePayReceiptsForInvoices } from '@/lib/payments/abacatepay/receipt-history';

import { invoices, subscriptions } from '../schema';

/** The tenant role enforces RLS; the current subscription also bounds the history. */
export async function getSubscriptionInvoiceHistory(clinicId: string) {
  const history = await withTenant(clinicId, (tx) =>
    tx
      .select({
        id: invoices.id,
        totalAmount: invoices.totalAmount,
        status: invoices.status,
        dueDate: invoices.dueDate,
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
  const paidIds = history
    .filter((invoice) => invoice.status === 'paid')
    .map((invoice) => invoice.id);
  if (paidIds.length === 0) return history.map((invoice) => ({ ...invoice, receiptUrl: null }));
  const receipts = await getAbacatePayReceiptsForInvoices(clinicId, paidIds);
  return history.map((invoice) => ({
    ...invoice,
    receiptUrl: invoice.status === 'paid' ? (receipts.get(invoice.id) ?? null) : null,
  }));
}
