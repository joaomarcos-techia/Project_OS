import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

import { createPostgresGatewayInbox } from './postgres-store';

const account = {
  provider: 'abacatepay' as const,
  environment: 'sandbox' as const,
  accountId: 'synthetic_receipt_account',
};
const event = {
  eventId: 'evt_receipt_test',
  eventType: 'subscription.completed',
  subscriptionId: 'subs_receipt_test',
  checkoutId: 'bill_receipt_test',
  paymentId: 'pay_receipt_test',
  customerId: 'cust_receipt_test',
  receiptUrl: 'https://app.abacatepay.com/receipt/synthetic',
};
const hash = 'a'.repeat(64);
const dialect = new PgDialect();

describe('gateway inbox during receipt migration rollout', () => {
  it.each([
    { available: false, persistsReceipt: false },
    { available: true, persistsReceipt: true },
  ])(
    'persists verified webhooks with receipt column available=$available',
    async ({ available, persistsReceipt }) => {
      const statements: SQL[] = [];
      const execute = vi.fn(async (statement: SQL): Promise<unknown> => {
        statements.push(statement);
        return statements.length === 1 ? [{ available }] : [{ event_id: event.eventId }];
      });
      const inbox = createPostgresGatewayInbox(account, { execute });
      expect(await inbox.accept(event, hash)).toBe('accepted');
      expect(statements).toHaveLength(2);
      const insert = dialect.sqlToQuery(statements[1]!);
      expect(insert.sql.includes('receipt_url')).toBe(persistsReceipt);
      expect(insert.params.includes(event.receiptUrl)).toBe(persistsReceipt);
    },
  );

  it('does not inspect schema for events without a receipt', async () => {
    const execute = vi.fn(
      async (_statement: SQL): Promise<unknown> => [{ event_id: event.eventId }],
    );
    const inbox = createPostgresGatewayInbox(account, { execute });
    expect(await inbox.accept({ ...event, receiptUrl: null }, hash)).toBe('accepted');
    expect(execute).toHaveBeenCalledTimes(1);
    expect(dialect.sqlToQuery(execute.mock.calls[0]![0]).sql).not.toContain('receipt_url');
  });
});
