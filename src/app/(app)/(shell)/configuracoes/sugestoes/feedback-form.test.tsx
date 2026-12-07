// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { submitFeedbackAction } = vi.hoisted(() => ({ submitFeedbackAction: vi.fn() }));
vi.mock('./actions', () => ({ submitFeedbackAction }));

import { FeedbackForm } from './feedback-form';

const PROTOCOL = '50000000-0000-8000-8000-000000000001';
const title = () => screen.getByLabelText<HTMLInputElement>(/Título/u);
const sent = (call: number) =>
  Object.fromEntries(submitFeedbackAction.mock.calls[call]![1] as FormData) as Record<
    string,
    string
  >;

async function fillAndSend() {
  fireEvent.change(title(), { target: { value: 'Filtro por médico' } });
  fireEvent.change(screen.getByLabelText(/Descrição/u), {
    target: { value: 'Quero filtrar a agenda por médico.' },
  });
  fireEvent.change(screen.getByLabelText(/Categoria/u), { target: { value: 'bug' } });
  fireEvent.submit(title().form!);
  return screen.findByRole('alert');
}

beforeEach(() => {
  submitFeedbackAction.mockReset();
  render(<FeedbackForm />);
});
afterEach(cleanup);

describe('FeedbackForm', () => {
  it('no sucesso mostra o protocolo, limpa o texto e prepara outra chave', async () => {
    submitFeedbackAction.mockResolvedValue({ error: null, success: true, protocol: PROTOCOL });

    const alert = await fillAndSend();

    expect(alert.textContent).toContain('Sugestão recebida');
    expect(screen.getByRole('link', { name: `Protocolo ${PROTOCOL}` }).getAttribute('href')).toBe(
      `/configuracoes/sugestoes?protocolo=${PROTOCOL}`,
    );
    // O aviso aparece antes do efeito que limpa o texto e depois move o foco.
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(title().value).toBe('');

    await fillAndSend();
    await waitFor(() => expect(submitFeedbackAction).toHaveBeenCalledTimes(2));
    expect(sent(1).idempotencyKey).not.toBe(sent(0).idempotencyKey);
  });

  it.each([
    ['erro do servidor', () => submitFeedbackAction.mockResolvedValue({ error: 'Falhou.' })],
    ['queda da rede', () => submitFeedbackAction.mockRejectedValue(new TypeError('fetch'))],
  ])('%s: mantém o rascunho e repete com a mesma chave', async (_name, prepare) => {
    prepare();

    await fillAndSend();
    expect(title().value).toBe('Filtro por médico');
    expect(screen.getByLabelText<HTMLSelectElement>(/Categoria/u).value).toBe('bug');

    await waitFor(() => expect(title().disabled).toBe(false));
    fireEvent.submit(title().form!);
    await waitFor(() => expect(submitFeedbackAction).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual(sent(0));
  });

  it('versão anterior já recebida: só a escolha da pessoa cria outro relato', async () => {
    submitFeedbackAction.mockResolvedValue({
      error: 'A versão anterior deste relato já foi recebida e não foi alterada.',
      protocol: PROTOCOL,
      needsNewReport: true,
    });

    await fillAndSend();
    expect(screen.getByRole('link', { name: `Protocolo ${PROTOCOL}` })).toBeTruthy();
    const button = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Enviar como novo relato',
    });
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);

    await waitFor(() => expect(submitFeedbackAction).toHaveBeenCalledTimes(2));
    expect(sent(1).idempotencyKey).not.toBe(sent(0).idempotencyKey);
    expect(sent(1).title).toBe('Filtro por médico');
  });
});
