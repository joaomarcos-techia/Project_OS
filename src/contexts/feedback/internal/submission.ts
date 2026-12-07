import 'server-only';

import { createHash } from 'node:crypto';

import { and, eq, sql } from 'drizzle-orm';

import type { Tx } from '@/lib/db';
import { idempotencyKeys } from '@/lib/db/schema/infra/idempotency';
import { withTenant } from '@/lib/db/tenant';
import { isPurgedResponse } from '@/lib/idempotency/purged';

/**
 * Envios novos aceitos por autor e clínica dentro da janela. A repetição de um envio não conta.
 * Quem aplica é `feedback_rate_limit()` no banco (0176); estes valores acompanham as mensagens e o
 * harness confere que os dois batem.
 */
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
      // O estado vem do banco: a leitura direta já não vê descrição nem excluídos (0176).
      const own = async (id: string): Promise<PreviousSubmission> => {
        const [row] = await tx.execute<{ state: string }>(
          sql`select public.feedback_submission_state(${id}::uuid, ${content.title},
            ${content.description}, ${content.category}::feedback_category,
            ${content.priority}::feedback_priority) as state`,
        );
        const state = row?.state;
        if (state === 'same' || state === 'different') return { kind: state, protocol: id };
        if (state === 'removed') return { kind: 'removed' };
        return { kind: 'none' };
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

export class FeedbackPreviousSubmissionError extends Error {
  constructor(readonly previous: Exclude<PreviousSubmission, { kind: 'none' }>) {
    super('Esta tentativa de feedback já tem registro');
    this.name = 'FeedbackPreviousSubmissionError';
  }
}

export type FeedbackClientInfo = {
  browser: string | null;
  platform: string | null;
  appVersion: string | null;
};

type SubmitRow = { outcome: string; protocol: string | null; retry_after_minutes: number | null };

/**
 * Único caminho de escrita do autor: `feedback_submit` (0176) deriva autor e clínica da sessão,
 * confere a repetição antes do limite e grava relato e evento `created`. Roda na transação de
 * `idempotentMutation`; repetição e limite lançam e desfazem a transação inteira.
 */
export async function submitFeedback(
  tx: Tx,
  submission: FeedbackSubmission,
  client: FeedbackClientInfo,
): Promise<{ id: string; status: 'received' }> {
  const { title, description, category, priority } = submission.content;
  const [row] = await tx.execute<SubmitRow>(
    sql`select outcome, protocol, retry_after_minutes from public.feedback_submit(
      ${submission.clientKey}::uuid, ${title}, ${description},
      ${category}::feedback_category, ${priority}::feedback_priority,
      ${client.browser}, ${client.platform}, ${client.appVersion})`,
  );
  const expected = feedbackProtocol(submission);
  switch (row?.outcome) {
    case 'created':
      // Sessão e protocolo da aplicação precisam bater com os do banco.
      if (row.protocol !== expected) throw new Error('feedback protocol mismatch');
      return { id: expected, status: 'received' };
    case 'rate_limited':
      throw new FeedbackRateLimitError(Math.max(1, row.retry_after_minutes ?? 1));
    case 'same':
    case 'different':
      throw new FeedbackPreviousSubmissionError({ kind: row.outcome, protocol: expected });
    case 'removed':
      throw new FeedbackPreviousSubmissionError({ kind: 'removed' });
    default:
      throw new Error('feedback submit returned no outcome');
  }
}
