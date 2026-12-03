import 'server-only';

import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Tx } from '@/lib/db';
import { withTenant } from '@/lib/db/tenant';

import { feedbackHistory, feedbackSuggestions } from '../schema';

export type CreateFeedbackSuggestionInput = {
  /** Protocolo do envio, calculado por `feedbackProtocol`. */
  id: string;
  clinicId: string;
  userId: string;
  title: string;
  description: string;
  category: 'feature' | 'improvement' | 'bug' | 'other';
  priority: 'low' | 'medium' | 'high';
  browser: string | null;
  platform: string | null;
  appVersion: string | null;
};

export async function createFeedbackSuggestion(
  tx: Tx,
  input: CreateFeedbackSuggestionInput,
): Promise<{ id: string; status: 'received' }> {
  const [created] = await tx
    .insert(feedbackSuggestions)
    .values({
      id: input.id,
      clinicId: input.clinicId,
      userId: input.userId,
      title: input.title,
      description: input.description,
      category: input.category,
      priority: input.priority,
      browser: input.browser,
      platform: input.platform,
      appVersion: input.appVersion,
      attachments: [],
    })
    .returning({ id: feedbackSuggestions.id, status: feedbackSuggestions.status });
  if (!created) throw new Error('feedback suggestion was not created');
  await tx.insert(feedbackHistory).values({
    clinicId: input.clinicId,
    feedbackId: created.id,
    action: 'created',
    toStatus: 'received',
    changedBy: input.userId,
  });
  return { id: created.id, status: 'received' };
}

export type OwnFeedbackSuggestion = {
  /** Protocolo: o mesmo ID da triagem administrativa. */
  id: string;
  title: string;
  category: 'feature' | 'improvement' | 'bug' | 'other';
  priority: 'low' | 'medium' | 'high';
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
};

export type FeedbackStatus =
  | 'received'
  | 'under_review'
  | 'planned'
  | 'in_development'
  | 'completed'
  | 'rejected'
  | 'archived';

export const OWN_FEEDBACK_PAGE_SIZE = 20;

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
// Microssegundos do Postgres: com a data em milissegundos do JS, dois envios próximos pulariam linha.
const CURSOR = new RegExp(`^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z)_(${UUID})$`, 'u');

/**
 * `null` também para data fora do calendário, que o Postgres recusaria. A ida e volta confere só até
 * os segundos: o texto original, com os microssegundos, segue intacto para a consulta.
 */
function parseCursor(cursor: string | undefined): { at: string; id: string } | null {
  const [, at, id] = CURSOR.exec(cursor ?? '') ?? [];
  if (!at || !id || at.startsWith('0000')) return null;
  const seconds = at.slice(0, 19);
  const date = new Date(`${seconds}Z`);
  const real = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(seconds);
  return real ? { at, id } : null;
}

const OWN_COLUMNS = {
  id: feedbackSuggestions.id,
  title: feedbackSuggestions.title,
  category: feedbackSuggestions.category,
  priority: feedbackSuggestions.priority,
  status: feedbackSuggestions.status,
  createdAt: feedbackSuggestions.createdAt,
  updatedAt: feedbackSuggestions.updatedAt,
};

/** O que o cliente pode ler: só o próprio autor, na clínica da sessão, e sem os excluídos. */
const ownVisible = (clinicId: string, userId: string) =>
  and(
    eq(feedbackSuggestions.clinicId, clinicId),
    eq(feedbackSuggestions.userId, userId),
    isNull(feedbackSuggestions.deletedAt),
  );

/** A leitura do cliente é limitada ao próprio autor, além do isolamento tenant. */
export async function listOwnFeedbackSuggestions(
  clinicId: string,
  userId: string,
  cursor?: string,
): Promise<{ items: OwnFeedbackSuggestion[]; nextCursor: string | null }> {
  // Cursor adulterado ou antigo volta ao começo da lista: não é erro para a pessoa.
  const after = parseCursor(cursor);
  return withTenant(
    clinicId,
    async (tx) => {
      const rows = await tx
        .select({
          ...OWN_COLUMNS,
          position: sql<string>`to_char(${feedbackSuggestions.createdAt} at time zone 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(feedbackSuggestions)
        .where(
          and(
            ownVisible(clinicId, userId),
            after
              ? sql`(${feedbackSuggestions.createdAt}, ${feedbackSuggestions.id})
                  < (${after.at}::timestamptz, ${after.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(feedbackSuggestions.createdAt), desc(feedbackSuggestions.id))
        .limit(OWN_FEEDBACK_PAGE_SIZE + 1);
      const page = rows.slice(0, OWN_FEEDBACK_PAGE_SIZE);
      const last = page.at(-1);
      return {
        items: page.map(({ position: _position, ...row }) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        })),
        nextCursor: last && rows.length > page.length ? `${last.position}_${last.id}` : null,
      };
    },
    userId,
  );
}

export type OwnFeedbackProgress = {
  suggestion: OwnFeedbackSuggestion;
  /** Criação e mudanças de situação. Sem nota interna, sem quem mudou. */
  steps: { status: FeedbackStatus; at: string }[];
};

/** `null` para protocolo alheio, inexistente, excluído ou malformado: a resposta é a mesma. */
export async function getOwnFeedbackProgress(
  clinicId: string,
  userId: string,
  protocol: string,
): Promise<OwnFeedbackProgress | null> {
  if (!new RegExp(`^${UUID}$`, 'iu').test(protocol)) return null;
  return withTenant(
    clinicId,
    async (tx) => {
      const [row] = await tx
        .select(OWN_COLUMNS)
        .from(feedbackSuggestions)
        .where(and(eq(feedbackSuggestions.id, protocol), ownVisible(clinicId, userId)))
        .limit(1);
      if (!row) return null;
      const history = await tx
        .select({ status: feedbackHistory.toStatus, at: feedbackHistory.createdAt })
        .from(feedbackHistory)
        .where(
          and(
            eq(feedbackHistory.feedbackId, row.id),
            eq(feedbackHistory.clinicId, clinicId),
            inArray(feedbackHistory.action, ['created', 'status_changed', 'archived']),
            // Nota interna sem mudança de situação também é gravada como `status_changed`.
            sql`${feedbackHistory.fromStatus} is distinct from ${feedbackHistory.toStatus}`,
          ),
        )
        .orderBy(asc(feedbackHistory.createdAt), asc(feedbackHistory.id));
      return {
        suggestion: {
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        },
        steps: history.flatMap(({ status, at }) =>
          status ? [{ status, at: at.toISOString() }] : [],
        ),
      };
    },
    userId,
  );
}
