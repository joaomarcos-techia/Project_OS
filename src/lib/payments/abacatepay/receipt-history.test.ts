import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn<(statement: SQL) => Promise<unknown>>() }));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute } }));

import { getAbacatePayReceiptsForInvoices } from './receipt-history';

const clinic = '11111111-1111-4111-8111-111111111111';
const invoice = '22222222-2222-4222-8222-222222222222';

describe('private AbacatePay receipt lookup', () => {
  beforeEach(() => execute.mockReset());

  it('binds the clinic, paid invoice and applied event for each payment generation', async () => {
    execute.mockResolvedValue([
      { invoice_id: invoice, receipt_url: 'https://app.abacatepay.com/receipt/card_test' },
    ]);
    expect(await getAbacatePayReceiptsForInvoices(clinic, [invoice])).toEqual(
      new Map([[invoice, 'https://app.abacatepay.com/receipt/card_test']]),
    );
    const call = execute.mock.calls[0];
    if (!call) throw new Error('Receipt query was not executed');
    const query = new PgDialect().sqlToQuery(call[0]);
    expect(query.sql).not.toContain(clinic);
    expect(query.sql).not.toContain(invoice);
    expect(query.params).toContain(clinic);
    expect(query.params).toContain(invoice);
    expect(query.sql).toContain("event.state='applied'");
    expect(query.sql).toContain("invoice.status='paid'");
    expect(query.sql).toContain('paid.invoice_id');
    expect(query.sql).toContain('recontract.invoice_id');
    expect(query.sql).toContain('period.payment_id=event.external_payment_id');
    expect(query.sql).toContain('HAVING count(DISTINCT linked.receipt_url)=1');
  });

  it('rejects wrong-tenant inputs and drops malformed provider links', async () => {
    await expect(getAbacatePayReceiptsForInvoices('wrong-clinic', [invoice])).rejects.toThrow();
    await expect(getAbacatePayReceiptsForInvoices(clinic, [])).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
    execute.mockResolvedValue([
      { invoice_id: invoice, receipt_url: 'https://evil.test/receipt/card_test' },
    ]);
    expect(await getAbacatePayReceiptsForInvoices(clinic, [invoice])).toEqual(new Map());
  });
});
