import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withTenant, getReceipts } = vi.hoisted(() => ({
  withTenant: vi.fn(),
  getReceipts: vi.fn(),
}));
vi.mock('@/lib/db/tenant', () => ({ withTenant }));
vi.mock('@/lib/payments/abacatepay/receipt-history', () => ({
  getAbacatePayReceiptsForInvoices: getReceipts,
}));

import { getSubscriptionInvoiceHistory } from './subscription-invoice-history';

const clinic = '11111111-1111-4111-8111-111111111111';
const paid = { id: '22222222-2222-4222-8222-222222222222', status: 'paid' };
const open = { id: '33333333-3333-4333-8333-333333333333', status: 'open' };

describe('tenant invoice history', () => {
  beforeEach(() => {
    withTenant.mockReset();
    getReceipts.mockReset();
  });

  it('only asks for receipts of paid invoices in the tenant result', async () => {
    withTenant.mockResolvedValue([paid, open]);
    getReceipts.mockResolvedValue(
      new Map([[paid.id, 'https://app.abacatepay.com/receipt/card_test']]),
    );
    expect(await getSubscriptionInvoiceHistory(clinic)).toEqual([
      { ...paid, receiptUrl: 'https://app.abacatepay.com/receipt/card_test' },
      { ...open, receiptUrl: null },
    ]);
    expect(withTenant).toHaveBeenCalledWith(clinic, expect.any(Function));
    expect(getReceipts).toHaveBeenCalledWith(clinic, [paid.id]);
  });

  it('does not query private receipts for unpaid history', async () => {
    withTenant.mockResolvedValue([open]);
    expect(await getSubscriptionInvoiceHistory(clinic)).toEqual([{ ...open, receiptUrl: null }]);
    expect(getReceipts).not.toHaveBeenCalled();
  });

  it('does not invent historical receipts and propagates lookup failures', async () => {
    withTenant.mockResolvedValue([paid]);
    getReceipts.mockResolvedValue(new Map());
    expect(await getSubscriptionInvoiceHistory(clinic)).toEqual([{ ...paid, receiptUrl: null }]);
    getReceipts.mockRejectedValue(new Error('private lookup unavailable'));
    await expect(getSubscriptionInvoiceHistory(clinic)).rejects.toThrow(
      'private lookup unavailable',
    );
  });
});
