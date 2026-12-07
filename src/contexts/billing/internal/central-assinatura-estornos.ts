import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';

import type { RefundStatement } from '@/lib/payments/abacatepay/negative-payment';
import { opaqueBillingId } from '@/lib/payments/saas/contracts';

// The adjustments cache retains only these two movement categories. Reading it needs no transport.
const cachedAdjustment = z.object({
  id: opaqueBillingId.refine((id) => id.startsWith('tran_')),
  currency: z.literal('BRL'),
  createdAt: z.iso.datetime({ offset: true }),
  checkoutId: opaqueBillingId.refine((id) => id.startsWith('bill_')),
  paymentIntentId: opaqueBillingId.nullable(),
  customer: z
    .object({ publicId: opaqueBillingId.refine((id) => id.startsWith('cust_')).optional() })
    .nullish(),
  movements: z
    .array(
      z.object({
        category: z.enum(['refund', 'reversal']),
        balanceEffect: z.enum(['credit', 'debit', 'none']),
        amount: z.number().int().min(0).max(999_999_999_999),
      }),
    )
    .max(20),
}) satisfies z.ZodType<RefundStatement>;

// PostgreSQL retains microseconds. Keep the fraction that the driver's Date cannot represent.
const microsecondsWithinMillisecond = z
  .string()
  .optional()
  .transform((timestamp) => {
    const digits = timestamp?.match(/:\d{2}\.\d{3}(\d{1,3})/u)?.[1] ?? '';
    return Number(digits.padEnd(3, '0'));
  });

export const centralNoticeSchema = z.object({
  id: z.uuid(),
  generation: z.uuid(),
  groupId: z.uuid(),
  recordedAt: z.coerce.date(),
  recordedMicros: microsecondsWithinMillisecond,
  receivedAt: z.coerce.date(),
  customer: z.string(),
  checkout: z.string().nullable(),
  payment: z.string().nullable(),
  eventType: z.enum([
    'checkout.refunded',
    'checkout.disputed',
    'checkout.lost',
    'subscription.payment_failed',
  ]),
  evidence: z.string().nullable(),
  debit: z.string().nullable(),
  reversal: z.string().nullable(),
});
type CentralNotice = z.infer<typeof centralNoticeSchema>;

export const centralStatementSchema = z
  .object({
    checkout: z.string(),
    generation: z.uuid(),
    customer: z.string(),
    statementId: z.string(),
    at: z.coerce.date(),
    statementMicros: microsecondsWithinMillisecond,
    conflict: z.coerce.number(),
    body: z.string(),
  })
  .transform(({ body, ...row }) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    const entry = cachedAdjustment.safeParse(parsed).data;
    return {
      ...row,
      entry:
        entry &&
        entry.id === row.statementId &&
        entry.checkoutId === row.checkout &&
        Date.parse(entry.createdAt) === row.at.getTime()
          ? entry
          : null,
    };
  });
type CentralStatement = z.output<typeof centralStatementSchema>;

type NoticeLabel =
  | 'aviso_disputa'
  | 'aviso_perda_disputa'
  | 'aviso_falha'
  | 'aviso_estorno'
  | 'estorno_em_revisao'
  | 'reversao_em_revisao'
  | 'reversao_observada'
  | 'debito_estorno_confirmado';
type Fact = {
  id: string;
  generation: string;
  registradoEm: string;
  fato: NoticeLabel;
  debitoCentavos: number | null;
};

function noticeFact(notice: CentralNotice, fato: NoticeLabel): Fact {
  return {
    id: notice.id,
    generation: notice.generation,
    registradoEm: notice.recordedAt.toISOString(),
    fato,
    debitoCentavos: null,
  };
}

const notificationLabels = {
  'checkout.disputed': 'aviso_disputa',
  'checkout.lost': 'aviso_perda_disputa',
  'subscription.payment_failed': 'aviso_falha',
} as const;
const verifiedCents = /^(0|[1-9]\d{0,11})$/u;

function inReadbackWindow({ at, statementMicros }: CentralStatement, notice: CentralNotice) {
  const time = at.getTime();
  const delta = time - notice.receivedAt.getTime();
  const checked = notice.recordedAt.getTime();
  // A later scan can add entries inside the provider window but created after this check.
  const existedAtCheck =
    time === checked ? statementMicros <= notice.recordedMicros : time < checked;
  return delta >= -31 * 86_400_000 && delta < 60_000 && existedAtCheck;
}

function review(notice: CentralNotice, reversal = false) {
  return noticeFact(notice, reversal ? 'reversao_em_revisao' : 'estorno_em_revisao');
}

// Within an owned checkout/payment, distinguish a statement's debit from its reversal.
type StatementFacts = Map<string, Fact[]>;

// Null means the local evidence is inconsistent or cannot identify a movement.
function reconcileObservation(
  n: CentralNotice,
  statements: CentralStatement[],
  account: string,
): StatementFacts | null {
  const isDebit = n.evidence === 'refund_debit_verified';
  const isReversal = n.reversal === 'true';
  const relevant = statements.filter((s) => inReadbackWindow(s, n));
  const pieces: StatementFacts = new Map();
  if (n.evidence === 'subscription_status_only' && n.debit === null && n.reversal === 'false')
    return pieces;
  if (n.evidence === 'status_only' && n.debit === '0' && n.reversal === 'false') {
    const contradictory = relevant.some(
      (s) =>
        s.conflict ||
        !s.entry ||
        s.entry.movements.some(
          (m) => m.category === 'refund' && m.balanceEffect === 'debit' && m.amount > 0,
        ),
    );
    return contradictory ? null : pieces;
  }
  if (
    !n.checkout ||
    !n.payment ||
    n.debit === null ||
    !verifiedCents.test(n.debit) ||
    (!isDebit && !isReversal) ||
    (isReversal && n.evidence !== 'status_only') ||
    (isDebit && (n.reversal !== 'false' || Number(n.debit) === 0))
  )
    return null;

  // The producer reconciles the total of the checkout. Display only this payment's movements.
  let observedDebit = 0;
  let sawSignal = false;
  for (const s of relevant) {
    const item = s.entry;
    if (!s.conflict && item?.movements.length === 0) continue;
    if (s.conflict || !item || item.customer?.publicId !== n.customer || !item.paymentIntentId)
      return null;
    for (const [position, m] of item.movements.entries()) {
      const debit = m.category === 'refund' && m.balanceEffect === 'debit' && m.amount > 0;
      const reversal = m.category === 'reversal' && isReversal;
      if (debit) observedDebit += m.amount;
      if (item.paymentIntentId !== n.payment || (!debit && !reversal)) continue;
      // Position distinguishes equal partials within one canonical statement snapshot.
      // It is only an opaque render key, never an external refund ID.
      const id = createHash('sha256')
        .update(
          JSON.stringify([
            account,
            n.generation,
            n.checkout,
            n.payment,
            item.id,
            position,
            m.category,
          ]),
        )
        .digest('hex');
      const identity = item.id + ':' + m.category;
      const fact = {
        ...noticeFact(n, debit ? 'debito_estorno_confirmado' : 'reversao_observada'),
        id,
        debitoCentavos: debit ? m.amount : null,
      };
      const sameStatement = pieces.get(identity);
      if (sameStatement) sameStatement.push(fact);
      else pieces.set(identity, [fact]);
      if (isReversal ? reversal : debit) sawSignal = true;
    }
  }
  return observedDebit === Number(n.debit) && sawSignal ? pieces : null;
}

function refundFacts(
  observations: CentralNotice[],
  statements: CentralStatement[],
  account: string,
): Fact[] {
  const latest = observations[0];
  if (!latest) return [];
  const confirmed: StatementFacts = new Map();
  let inconsistent = false;
  for (const n of observations) {
    const pieces = reconcileObservation(n, statements, account);
    if (pieces === null) {
      inconsistent = true;
      continue;
    }
    for (const [identity, movements] of pieces) {
      if (!confirmed.has(identity)) confirmed.set(identity, movements);
    }
  }
  const facts = [...confirmed.values()].flat();
  if (inconsistent) {
    const reversals = facts.filter((f) => f.fato === 'reversao_observada');
    const unresolvedReversal = !reversals.length && observations.some((n) => n.reversal === 'true');
    return [review(latest, unresolvedReversal), ...reversals];
  }
  return facts.length ? facts : [noticeFact(latest, 'aviso_estorno')];
}

export function projectCentralNotices(
  notices: CentralNotice[],
  statements: CentralStatement[],
  account: string,
): Fact[] {
  const groups = new Map<string, CentralNotice[]>();
  for (const n of notices) {
    const group = groups.get(n.groupId);
    if (group) group.push(n);
    else groups.set(n.groupId, [n]);
  }
  const result: Fact[] = [];
  for (const group of groups.values()) {
    const n = group[0];
    if (!n) continue;
    if (n.eventType === 'checkout.refunded') {
      result.push(
        ...refundFacts(
          group,
          statements.filter(
            (s) =>
              s.checkout === n.checkout &&
              s.generation === n.generation &&
              s.customer === n.customer,
          ),
          account,
        ),
      );
    } else result.push(noticeFact(n, notificationLabels[n.eventType]));
  }
  return result
    .sort((a, b) => b.registradoEm.localeCompare(a.registradoEm) || b.id.localeCompare(a.id))
    .slice(0, 12);
}
