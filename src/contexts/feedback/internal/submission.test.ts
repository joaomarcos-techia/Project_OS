import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withTenant } = vi.hoisted(() => ({ withTenant: vi.fn() }));
vi.mock('@/lib/db/tenant', () => ({ withTenant }));

import type { Tx } from '@/lib/db';

import {
  FeedbackPreviousSubmissionError,
  FeedbackRateLimitError,
  feedbackIdempotencyKey,
  feedbackProtocol,
  findPreviousSubmission,
  submitFeedback,
} from './submission';

const content = {
  title: 'Filtro por médico',
  description: 'Quero filtrar a agenda por médico.',
  category: 'feature',
  priority: 'medium',
} as const;
const submission = {
  clinicId: '10000000-0000-4000-8000-000000000001',
  userId: '20000000-0000-4000-8000-000000000001',
  clientKey: '30000000-0000-4000-8000-00000000000a',
  content,
};
const state = (value: string) => [{ state: value }];

/**
 * Cada `select` ou `execute` devolve o próximo resultado da fila; o SQL real (funções da 0176,
 * privilégios e RLS) é provado em `scripts/security/feedback-submission-db.ts`.
 */
function fakeTx(...results: unknown[][]): Tx {
  const select = () => {
    const rows = results.shift() ?? [];
    const query = {
      from: () => query,
      where: () => query,
      orderBy: () => query,
      limit: async () => rows,
    };
    return query;
  };
  const execute = vi.fn(async () => results.shift() ?? []);
  return { select, execute } as unknown as Tx;
}
const database = (...results: unknown[][]) =>
  withTenant.mockImplementation((_clinic: string, run: (tx: Tx) => unknown) =>
    run(fakeTx(...results)),
  );

// Com chaves: uma função devolvida por `beforeEach` é executada no fim do teste.
beforeEach(() => {
  withTenant.mockReset();
});

describe('feedbackProtocol', () => {
  it('é um UUID v8 estável para a mesma tentativa, sem depender de caixa', () => {
    const protocol = feedbackProtocol(submission);
    expect(protocol).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    expect(feedbackProtocol({ ...submission, clientKey: submission.clientKey.toUpperCase() })).toBe(
      protocol,
    );
  });

  it('a mesma chave em outra clínica ou de outro autor é outro envio', () => {
    const all = [
      submission,
      { ...submission, clinicId: '10000000-0000-4000-8000-000000000002' },
      { ...submission, userId: '20000000-0000-4000-8000-000000000002' },
    ].map(feedbackProtocol);
    expect(new Set(all).size).toBe(3);
  });

  it('gera chave aceita pelo contrato idempotente', () => {
    expect(feedbackIdempotencyKey(submission)).toMatch(/^feedback:submit:[a-f0-9]{32}$/u);
  });
});

describe('findPreviousSubmission', () => {
  const protocol = feedbackProtocol(submission);
  const legacyId = '40000000-0000-4000-8000-000000000001';

  it('lê na clínica da sessão e com o próprio autor', async () => {
    database(state('none'), []);
    await findPreviousSubmission(submission);
    expect(withTenant).toHaveBeenCalledWith(
      submission.clinicId,
      expect.any(Function),
      submission.userId,
    );
  });

  it.each([
    ['nada gravado', [state('none'), []], { kind: 'none' }],
    ['mesmo conteúdo', [state('same')], { kind: 'same', protocol }],
    ['outro conteúdo', [state('different')], { kind: 'different', protocol }],
    ['registro excluído', [state('removed')], { kind: 'removed' }],
    [
      'envio anterior a este contrato',
      [state('none'), [{ response: { id: legacyId } }], state('same')],
      { kind: 'same', protocol: legacyId },
    ],
    [
      'envio antigo já expurgado',
      [state('none'), [{ response: { id: legacyId } }], state('none')],
      { kind: 'removed' },
    ],
    ['envio antigo sem resposta', [state('none'), [{ response: null }]], { kind: 'none' }],
  ])('%s', async (_name, results, expected) => {
    database(...(results as unknown[][]));
    await expect(findPreviousSubmission(submission)).resolves.toEqual(expected);
  });
});

describe('submitFeedback', () => {
  const protocol = feedbackProtocol(submission);
  const client = { browser: null, platform: null, appVersion: null };
  const outcome = (value: string, extra: Record<string, unknown> = {}) => [
    { outcome: value, protocol: null, retry_after_minutes: null, ...extra },
  ];

  it('grava pelo comando e confere o protocolo devolvido pelo banco', async () => {
    const tx = fakeTx(outcome('created', { protocol }));
    await expect(submitFeedback(tx, submission, client)).resolves.toEqual({
      id: protocol,
      status: 'received',
    });
    expect(tx.execute).toHaveBeenCalledTimes(1);
  });

  it('protocolo diferente do da aplicação aborta a transação', async () => {
    const other = '50000000-0000-4000-8000-000000000001';
    await expect(
      submitFeedback(fakeTx(outcome('created', { protocol: other })), submission, client),
    ).rejects.toThrow('protocol mismatch');
  });

  it('limite: informa quando o envio mais antigo sai da janela', async () => {
    await expect(
      submitFeedback(
        fakeTx(outcome('rate_limited', { retry_after_minutes: 5 })),
        submission,
        client,
      ),
    ).rejects.toEqual(new FeedbackRateLimitError(5));
  });

  it.each([
    ['same', { kind: 'same', protocol }],
    ['different', { kind: 'different', protocol }],
    ['removed', { kind: 'removed' }],
  ])('repetição (%s) desfaz a transação com o estado do registro', async (value, previous) => {
    const error = await submitFeedback(fakeTx(outcome(value)), submission, client).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(FeedbackPreviousSubmissionError);
    expect((error as FeedbackPreviousSubmissionError).previous).toEqual(previous);
  });

  it('sem resposta do comando não vira sucesso', async () => {
    await expect(submitFeedback(fakeTx([]), submission, client)).rejects.toThrow('no outcome');
  });
});
