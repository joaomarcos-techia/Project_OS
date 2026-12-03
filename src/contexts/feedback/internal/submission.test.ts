import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withTenant } = vi.hoisted(() => ({ withTenant: vi.fn() }));
vi.mock('@/lib/db/tenant', () => ({ withTenant }));

import type { Tx } from '@/lib/db';

import {
  FEEDBACK_LIMIT,
  FeedbackRateLimitError,
  assertFeedbackAllowed,
  feedbackIdempotencyKey,
  feedbackProtocol,
  findPreviousSubmission,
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
const stored = { ...content, deletedAt: null as Date | null };

/** Cada `select` devolve o próximo resultado da fila; o SQL real é provado em `scripts/security`. */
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
  return { select, execute: vi.fn() } as unknown as Tx;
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
    database([]);
    await findPreviousSubmission(submission);
    expect(withTenant).toHaveBeenCalledWith(
      submission.clinicId,
      expect.any(Function),
      submission.userId,
    );
  });

  it.each([
    ['nada gravado', [[], []], { kind: 'none' }],
    ['mesmo conteúdo', [[stored]], { kind: 'same', protocol }],
    ['outro conteúdo', [[{ ...stored, title: 'Outro' }]], { kind: 'different', protocol }],
    ['registro excluído', [[{ ...stored, deletedAt: new Date() }]], { kind: 'removed' }],
    [
      'envio anterior a este contrato',
      [[], [{ response: { id: legacyId } }], [stored]],
      { kind: 'same', protocol: legacyId },
    ],
    ['envio antigo já expurgado', [[], [{ response: { id: legacyId } }], []], { kind: 'removed' }],
    ['envio antigo sem resposta', [[], [{ response: null }]], { kind: 'none' }],
  ])('%s', async (_name, results, expected) => {
    database(...(results as unknown[][]));
    await expect(findPreviousSubmission(submission)).resolves.toEqual(expected);
  });
});

describe('assertFeedbackAllowed', () => {
  const recent = (count: number) => Array.from({ length: count }, (_, i) => ({ minutes: 9 - i }));

  it('aceita abaixo do limite', async () => {
    await expect(
      assertFeedbackAllowed(fakeTx(recent(FEEDBACK_LIMIT - 1)), submission),
    ).resolves.toBeUndefined();
  });

  it('no limite, informa quando o envio mais antigo sai da janela', async () => {
    await expect(assertFeedbackAllowed(fakeTx(recent(FEEDBACK_LIMIT)), submission)).rejects.toEqual(
      new FeedbackRateLimitError(5),
    );
  });
});
