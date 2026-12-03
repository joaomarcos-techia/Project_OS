import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findPrevious: vi.fn(),
  submit: vi.fn(),
  mutation: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireClinicId: async () => 'clinic-a',
  requireUser: async () => ({ userId: 'user-1' }),
}));
vi.mock('@/lib/idempotency/mutation', () => ({ idempotentMutation: mocks.mutation }));
vi.mock('@/lib/db/tenant', () => ({ withTenant: vi.fn() }));
vi.mock('@/contexts/feedback/internal/submission', async (original) => ({
  ...(await original<typeof Submission>()),
  findPreviousSubmission: mocks.findPrevious,
  submitFeedback: mocks.submit,
}));

import type * as Submission from '@/contexts/feedback/internal/submission';
import {
  FeedbackPreviousSubmissionError,
  FeedbackRateLimitError,
  feedbackProtocol,
} from '@/contexts/feedback/internal/submission';
import { IdempotencyConflictError, IdempotencyInFlightError } from '@/lib/idempotency/errors';

import { submitFeedbackAction } from './actions';

const KEY = '30000000-0000-4000-8000-00000000000a';
const content = {
  title: 'Filtro por médico',
  description: 'Quero filtrar a agenda por médico.',
  category: 'feature',
  priority: 'medium',
} as const;
const protocol = feedbackProtocol({
  clinicId: 'clinic-a',
  userId: 'user-1',
  clientKey: KEY,
  content,
});

function submit(overrides: Record<string, string> = {}) {
  const form = new FormData();
  const fields = { ...content, idempotencyKey: KEY, ...overrides };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return submitFeedbackAction({ error: null }, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findPrevious.mockResolvedValue({ kind: 'none' });
  mocks.submit.mockResolvedValue({ id: protocol, status: 'received' });
  mocks.mutation.mockImplementation((_opts: unknown, run: (tx: object) => unknown) => run({}));
});

describe('submitFeedbackAction', () => {
  it('grava com clínica e autor da sessão e devolve o protocolo', async () => {
    const state = await submit({ clinicId: 'clinic-b', userId: 'user-2', id: 'forjado' });

    expect(state).toEqual({ error: null, success: true, protocol, status: 'received' });
    expect(mocks.submit).toHaveBeenCalledWith(
      {},
      { clinicId: 'clinic-a', userId: 'user-1', clientKey: KEY, content },
      { browser: null, platform: null, appVersion: null },
    );
    expect(mocks.revalidate).toHaveBeenCalledWith('/configuracoes/sugestoes');
  });

  it('repetir o envio devolve o mesmo protocolo sem gravar nem contar no limite', async () => {
    mocks.findPrevious.mockResolvedValue({ kind: 'same', protocol });

    expect(await submit()).toMatchObject({ success: true, protocol });
    expect(mocks.mutation).not.toHaveBeenCalled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it.each([
    ['conteúdo diferente', { kind: 'different', protocol }, { protocol }],
    ['registro removido', { kind: 'removed' }, {}],
  ])('%s: não grava e pede um novo relato', async (_name, previous, extra) => {
    mocks.findPrevious.mockResolvedValue(previous);

    const state = await submit();
    expect(state).toEqual({ error: expect.any(String), needsNewReport: true, ...extra });
    expect(mocks.mutation).not.toHaveBeenCalled();
  });

  it('resposta do cache só vira sucesso depois de conferida no registro do autor', async () => {
    mocks.mutation.mockResolvedValue({ id: 'de-outra-aba' });
    mocks.findPrevious
      .mockResolvedValueOnce({ kind: 'none' })
      .mockResolvedValueOnce({ kind: 'same', protocol });
    expect(await submit()).toMatchObject({ success: true, protocol });

    mocks.findPrevious.mockResolvedValue({ kind: 'none' });
    expect(await submit()).toMatchObject({ needsNewReport: true });
  });

  it('duas abas com textos diferentes: a segunda recebe o protocolo da primeira', async () => {
    mocks.mutation.mockRejectedValue(new IdempotencyConflictError('chave'));
    mocks.findPrevious
      .mockResolvedValueOnce({ kind: 'none' })
      .mockResolvedValueOnce({ kind: 'different', protocol });

    expect(await submit()).toMatchObject({ needsNewReport: true, protocol });
  });

  it('informa o tempo de espera do limite', async () => {
    mocks.submit.mockRejectedValue(new FeedbackRateLimitError(4));

    expect((await submit()).error).toContain('4 min');
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['mesmo texto', { kind: 'same', protocol } as const, { success: true, protocol }],
    ['outro texto', { kind: 'different', protocol } as const, { needsNewReport: true, protocol }],
    ['removido', { kind: 'removed' } as const, { needsNewReport: true }],
  ])('outra aba gravou entre a consulta e o comando (%s)', async (_name, previous, expected) => {
    mocks.submit.mockRejectedValue(new FeedbackPreviousSubmissionError(previous));

    expect(await submit()).toMatchObject(expected);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('envio em andamento e falha do banco não viram sucesso nem expõem o erro', async () => {
    mocks.mutation.mockRejectedValueOnce(new IdempotencyInFlightError('chave'));
    expect((await submit()).error).toContain('processado');

    mocks.mutation.mockRejectedValueOnce(new Error('senha do banco'));
    expect(await submit()).toEqual({
      error: 'Não foi possível enviar sua sugestão agora. Tente novamente.',
    });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('entrada inválida para antes do banco', async () => {
    expect((await submit({ title: 'abc' })).error).toContain('título');
    expect((await submit({ idempotencyKey: 'x' })).error).toContain('Recarregue');
    expect(mocks.findPrevious).not.toHaveBeenCalled();
  });
});
