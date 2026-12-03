import 'server-only';

import { createHash } from 'node:crypto';

import { and, desc, eq, gt, sql } from 'drizzle-orm';

import type { Tx } from '@/lib/db';
import { idempotencyKeys } from '@/lib/db/schema/infra/idempotency';
import { withTenant } from '@/lib/db/tenant';
import { isPurgedResponse } from '@/lib/idempotency/purged';

import { feedbackSuggestions } from '../schema';

/** Envios novos aceitos por autor e clínica dentro da janela. A repetição de um envio não conta. */
export const FEEDBACK_LIMIT = 5;
export const FEEDBACK_WINDOW_MINUTES = 10;

export type FeedbackContent = {
  title: string;
  description: string;
  category: 'feature' | 'improvement' | 'bug' | 'other';
  priority: 'low' | 'medium' | 'high';
};

export type FeedbackSubmission = {
  clinicId: string;
  userId: string;
  /** UUID gerado no cliente e mantido enquanto a mesma tentativa for repetida. */
  clientKey: string;
  content: FeedbackContent;
};

export class FeedbackRateLimitError extends Error {
  constructor(readonly retryAfterMinutes: number) {
    super('Limite de envios de feedback atingido');
    this.name = 'FeedbackRateLimitError';
  }
}

/**
 * O protocolo deriva de clínica + autor + chave da tentativa. Assim a chave primária guarda a
 * identidade do envio: a repetição encontra o mesmo registro mesmo depois de o cache idempotente
 * (24 h) expirar, e a chave de outra pessoa nunca leva ao registro dela.
 */
export function feedbackProtocol(submission: FeedbackSubmission): string {
  const hex = createHash('sha256')
    .update(
      `feedback:${submission.clinicId}:${submission.userId}:${submission.clientKey.toLowerCase()}`,
    )
    .digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 3) | 8).toString(16);
  // UUID versão 8: formato reservado a valores definidos pela aplicação (RFC 9562).
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export const feedbackIdempotencyKey = (submission: FeedbackSubmission): string =>
  `feedback:submit:${feedbackProtocol(submission).replace(/-/g, '')}`;

const sameContent = (stored: FeedbackContent, sent: FeedbackContent): boolean =>
  stored.title === sent.title &&
  stored.description === sent.description &&
  stored.category === sent.category &&
  stored.priority === sent.priority;

export type PreviousSubmission =
  | { kind: 'none' }
  | { kind: 'same'; protocol: string }
  | { kind: 'different'; protocol: string }
  | { kind: 'removed' };

/** O que já existe para esta tentativa, só entre os registros do próprio autor nesta clínica. */
export async function findPreviousSubmission(
  submission: FeedbackSubmission,
): Promise<PreviousSubmission> {
  const { clinicId, userId, content } = submission;
  return withTenant(
    clinicId,
    async (tx) => {
      const own = async (id: string): Promise<PreviousSubmission> => {
        const [row] = await tx
          .select({
            title: feedbackSuggestions.title,
            description: feedbackSuggestions.description,
            category: feedbackSuggestions.category,
            priority: feedbackSuggestions.priority,
            deletedAt: feedbackSuggestions.deletedAt,
          })
          .from(feedbackSuggestions)
          .where(
            and(
              eq(feedbackSuggestions.id, id),
              eq(feedbackSuggestions.clinicId, clinicId),
              eq(feedbackSuggestions.userId, userId),
            ),
          )
          .limit(1);
        if (!row) return { kind: 'none' };
        if (row.deletedAt) return { kind: 'removed' };
        return { kind: sameContent(row, content) ? 'same' : 'different', protocol: id };
      };

      const current = await own(feedbackProtocol(submission));
      if (current.kind !== 'none') return current;

      // Envio aceito antes deste contrato: a chave ainda não incluía autor e clínica.
      const [legacy] = await tx
        .select({ response: idempotencyKeys.response })
        .from(idempotencyKeys)
        .where(
          and(
            eq(
              idempotencyKeys.key,
              `feedback:submit:${submission.clientKey.toLowerCase().replace(/-/g, '')}`,
            ),
            eq(idempotencyKeys.clinicId, clinicId),
            eq(idempotencyKeys.userId, userId),
          ),
        )
        .limit(1);
      if (!legacy) return { kind: 'none' };
      if (isPurgedResponse(legacy.response)) return { kind: 'removed' };
      const id = (legacy.response as { id?: unknown } | null)?.id;
      if (typeof id !== 'string') return { kind: 'none' };
      const found = await own(id);
      // A resposta existe e o registro não: foi expurgado. Não recriar.
      if (found.kind === 'none') return { kind: 'removed' };
      return found;
    },
    userId,
  );
}

/** Roda na transação do envio. Conta só os registros do autor, que é o que a RLS deixa ver. */
export async function assertFeedbackAllowed(
  tx: Tx,
  { clinicId, userId }: Pick<FeedbackSubmission, 'clinicId' | 'userId'>,
): Promise<void> {
  // Envios simultâneos do mesmo autor contam um de cada vez.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`feedback:${clinicId}:${userId}`}, 0))`,
  );
  const recent = await tx
    .select({
      minutes: sql<number>`ceil(extract(epoch from ${feedbackSuggestions.createdAt}
        + make_interval(mins => ${FEEDBACK_WINDOW_MINUTES}::int) - now()) / 60)::int`,
    })
    .from(feedbackSuggestions)
    .where(
      and(
        eq(feedbackSuggestions.clinicId, clinicId),
        eq(feedbackSuggestions.userId, userId),
        gt(
          feedbackSuggestions.createdAt,
          sql`now() - make_interval(mins => ${FEEDBACK_WINDOW_MINUTES}::int)`,
        ),
      ),
    )
    .orderBy(desc(feedbackSuggestions.createdAt))
    .limit(FEEDBACK_LIMIT);
  const oldest = recent[FEEDBACK_LIMIT - 1];
  if (oldest) throw new FeedbackRateLimitError(Math.max(1, oldest.minutes));
}
