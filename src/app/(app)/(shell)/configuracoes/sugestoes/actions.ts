'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { buildRequestContext } from '@/lib/audit/request-context';
import { requireClinicId, requireUser } from '@/lib/auth/tenant-context';
import { IdempotencyConflictError, IdempotencyInFlightError } from '@/lib/idempotency/errors';
import { idempotentMutation } from '@/lib/idempotency/mutation';
import {
  FeedbackRateLimitError,
  assertFeedbackAllowed,
  feedbackIdempotencyKey,
  feedbackProtocol,
  findPreviousSubmission,
  type PreviousSubmission,
} from '@/contexts/feedback/internal/submission';
import { createFeedbackSuggestion } from '@/contexts/feedback/internal/suggestions';

const SubmitFeedbackSchema = z.object({
  title: z.string().trim().min(4, 'Informe um título com ao menos 4 caracteres.').max(160),
  description: z
    .string()
    .trim()
    .min(10, 'Descreva a sugestão com ao menos 10 caracteres.')
    .max(8_000),
  category: z.enum(['feature', 'improvement', 'bug', 'other']),
  priority: z.enum(['low', 'medium', 'high']),
  browser: z.string().trim().max(512).optional().nullable(),
  platform: z.string().trim().max(256).optional().nullable(),
  appVersion: z.string().trim().max(128).optional().nullable(),
  idempotencyKey: z.string().uuid('Solicitação inválida. Recarregue a página e tente novamente.'),
});

export type SubmitFeedbackState = {
  error: string | null;
  success?: boolean;
  /** ID do registro. Acompanha o sucesso e o aviso de que a versão anterior já foi recebida. */
  protocol?: string;
  status?: 'received';
  /** A tentativa já terminou: só um relato novo, com outra chave, pode seguir. */
  needsNewReport?: boolean;
};

/** Resposta de uma tentativa que já tem registro. `none` continua para o envio. */
function previousState(previous: PreviousSubmission): SubmitFeedbackState | null {
  switch (previous.kind) {
    case 'same':
      return { error: null, success: true, protocol: previous.protocol, status: 'received' };
    case 'different':
      return {
        error: 'A versão anterior deste relato já foi recebida e não foi alterada.',
        protocol: previous.protocol,
        needsNewReport: true,
      };
    case 'removed':
      return {
        error: 'Este relato já tinha sido recebido e foi removido.',
        needsNewReport: true,
      };
    case 'none':
      return null;
  }
}

function optionalField(value: FormDataEntryValue | null): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export async function submitFeedbackAction(
  _previous: SubmitFeedbackState,
  formData: FormData,
): Promise<SubmitFeedbackState> {
  const parsed = SubmitFeedbackSchema.safeParse({
    title: formData.get('title'),
    description: formData.get('description'),
    category: formData.get('category'),
    priority: formData.get('priority'),
    browser: optionalField(formData.get('browser')),
    platform: optionalField(formData.get('platform')),
    appVersion: optionalField(formData.get('appVersion')),
    idempotencyKey: formData.get('idempotencyKey'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };

  const user = await requireUser();
  const clinicId = await requireClinicId();
  const requestContext = buildRequestContext(await headers());
  const { title, description, category, priority } = parsed.data;
  const submission = {
    clinicId,
    userId: user.userId,
    clientKey: parsed.data.idempotencyKey,
    content: { title, description, category, priority },
  };
  try {
    const previous = previousState(await findPreviousSubmission(submission));
    if (previous) return previous;

    let created = false;
    await idempotentMutation(
      {
        idempotency: {
          key: feedbackIdempotencyKey(submission),
          payload: submission.content,
        },
        audit: {
          action: 'feedback.submitted',
          resourceType: 'feedback_suggestion',
          resourceId: null,
          before: null,
          requestContext,
        },
      },
      async (tx) => {
        await assertFeedbackAllowed(tx, submission);
        const result = await createFeedbackSuggestion(tx, {
          id: feedbackProtocol(submission),
          clinicId,
          userId: user.userId,
          ...submission.content,
          browser: parsed.data.browser ?? null,
          platform: parsed.data.platform ?? null,
          appVersion: parsed.data.appVersion ?? null,
        });
        created = true;
        return result;
      },
    );
    // Resposta do cache: outra aba venceu. O protocolo só sai depois de conferido como do autor.
    if (!created) {
      return (
        previousState(await findPreviousSubmission(submission)) ??
        previousState({ kind: 'removed' })!
      );
    }
    revalidatePath('/configuracoes/sugestoes');
    return {
      error: null,
      success: true,
      protocol: feedbackProtocol(submission),
      status: 'received',
    };
  } catch (error) {
    if (error instanceof FeedbackRateLimitError) {
      return {
        error: `Você enviou vários relatos em pouco tempo. Tente de novo em ${error.retryAfterMinutes} min.`,
      };
    }
    if (error instanceof IdempotencyInFlightError) {
      return { error: 'Seu envio ainda está sendo processado. Tente de novo em instantes.' };
    }
    if (error instanceof IdempotencyConflictError) {
      // Duas abas, mesma chave e textos diferentes: a outra já foi gravada.
      const other = await findPreviousSubmission(submission).catch(() => null);
      const state = other && previousState(other);
      if (state) return state;
    }
    return { error: 'Não foi possível enviar sua sugestão agora. Tente novamente.' };
  }
}
