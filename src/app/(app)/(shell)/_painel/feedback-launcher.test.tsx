// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type * as Navigation from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ submitFeedbackAction: vi.fn(), pathname: '/dashboard' }));
vi.mock('../configuracoes/sugestoes/actions', () => ({
  submitFeedbackAction: m.submitFeedbackAction,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof Navigation>()),
  usePathname: () => m.pathname,
}));

import { FeedbackHeaderButton } from './feedback-header-button';
import { FeedbackLauncher } from './feedback-launcher';

const PROTOCOL = '50000000-0000-8000-8000-000000000001';
const trigger = () => screen.getByRole('button', { name: 'Enviar feedback' });
const title = () => screen.getByLabelText<HTMLInputElement>(/Título/u);
const description = () => screen.getByLabelText<HTMLTextAreaElement>(/Descrição/u);
const sent = (call: number) =>
  Object.fromEntries(m.submitFeedbackAction.mock.calls[call]![1] as FormData) as Record<
    string,
    string
  >;
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
const fill = () => {
  fireEvent.change(title(), { target: { value: 'Filtro por médico' } });
  fireEvent.change(description(), { target: { value: 'Quero filtrar a agenda por médico.' } });
  fireEvent.change(screen.getByLabelText(/Categoria/u), { target: { value: 'bug' } });
};

beforeEach(() => {
  m.submitFeedbackAction.mockReset();
  m.pathname = '/dashboard';
});
afterEach(cleanup);

describe('FeedbackLauncher', () => {
  it('abre o formulário sobre a tela atual, com o caminho para os envios', () => {
    render(<FeedbackLauncher />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(trigger());

    expect(screen.getByRole('dialog', { name: 'Enviar feedback' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Meus envios e protocolos' }).getAttribute('href'),
    ).toBe('/configuracoes/sugestoes');
  });

  it('não aparece em Sugestões, onde o formulário já está na tela', () => {
    m.pathname = '/configuracoes/sugestoes';
    render(<FeedbackLauncher />);
    expect(screen.queryByRole('button', { name: 'Enviar feedback' })).toBeNull();
  });

  it.each(['/conversas', '/conversas/abc'])(
    'em %s não flutua: abre pelo cabeçalho e devolve o foco',
    async (pathname) => {
      m.pathname = pathname;
      render(
        <>
          <FeedbackHeaderButton />
          <FeedbackLauncher />
        </>,
      );
      expect(document.querySelector('[data-feedback-launcher]')).toBeNull();

      trigger().focus();
      fireEvent.click(trigger());
      expect(screen.getByRole('dialog', { name: 'Enviar feedback' })).toBeTruthy();

      close();
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(trigger());
    },
  );

  it('o cabeçalho abre o mesmo rascunho começado no botão flutuante', () => {
    const tela = () => (
      <>
        {m.pathname === '/conversas' ? <FeedbackHeaderButton /> : null}
        <FeedbackLauncher />
      </>
    );
    const view = render(tela());
    fireEvent.click(trigger());
    fill();
    close();

    m.pathname = '/conversas';
    view.rerender(tela());
    fireEvent.click(trigger());

    expect(title().value).toBe('Filtro por médico');
  });

  it('sem lançador o cabeçalho não oferece o feedback', () => {
    render(<FeedbackHeaderButton />);
    expect(screen.queryByRole('button', { name: 'Enviar feedback' })).toBeNull();
  });

  it('fecha o painel quando a pessoa muda de tela', () => {
    const view = render(<FeedbackLauncher />);
    fireEvent.click(trigger());

    m.pathname = '/agenda';
    view.rerender(<FeedbackLauncher />);

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('devolve o texto e a mesma chave a quem fechou depois de um envio sem confirmação', async () => {
    m.submitFeedbackAction.mockRejectedValueOnce(new Error('rede'));
    m.submitFeedbackAction.mockResolvedValue({ error: null, success: true, protocol: PROTOCOL });
    render(<FeedbackLauncher />);
    fireEvent.click(trigger());
    fill();
    fireEvent.submit(title().form!);
    await screen.findByRole('alert');
    close();

    fireEvent.click(trigger());
    expect(title().value).toBe('Filtro por médico');
    expect(description().value).toBe('Quero filtrar a agenda por médico.');
    fireEvent.submit(title().form!);
    await screen.findByRole('link', { name: `Protocolo ${PROTOCOL}` });

    expect(sent(1).idempotencyKey).toBe(sent(0).idempotencyKey);
    expect(sent(1).category).toBe('bug');
  });

  it('depois do sucesso o formulário volta vazio, também ao reabrir um rascunho', async () => {
    m.submitFeedbackAction.mockResolvedValue({ error: null, success: true, protocol: PROTOCOL });
    render(<FeedbackLauncher />);
    fireEvent.click(trigger());
    fill();
    close();
    fireEvent.click(trigger());

    fireEvent.submit(title().form!);
    await screen.findByRole('link', { name: `Protocolo ${PROTOCOL}` });
    await vi.waitFor(() => expect(title().value).toBe(''));
    close();
    fireEvent.click(trigger());

    expect(title().value).toBe('');
    expect(description().value).toBe('');
  });

  const pendingSend = () => {
    let answer!: (state: unknown) => void;
    m.submitFeedbackAction.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(<FeedbackLauncher />);
    fireEvent.click(trigger());
    fill();
    fireEvent.submit(title().form!);
    return () => answer({ error: null, success: true, protocol: PROTOCOL });
  };

  it('resposta que chega com o painel fechado: reabre vazio e com o protocolo', async () => {
    const confirm = pendingSend();
    await vi.waitFor(() => expect(m.submitFeedbackAction).toHaveBeenCalledTimes(1));
    close();

    await act(async () => confirm());
    fireEvent.click(trigger());

    expect(await screen.findByRole('link', { name: `Protocolo ${PROTOCOL}` })).toBeTruthy();
    expect(title().value).toBe('');
    expect(description().value).toBe('');
  });

  it('reaberto durante o envio continua enviando e não chama de novo', async () => {
    const confirm = pendingSend();
    await vi.waitFor(() => expect(m.submitFeedbackAction).toHaveBeenCalledTimes(1));
    close();
    fireEvent.click(trigger());

    expect(title().disabled).toBe(true);
    expect(title().value).toBe('Filtro por médico');
    fireEvent.submit(title().form!);
    await act(async () => confirm());

    await screen.findByRole('link', { name: `Protocolo ${PROTOCOL}` });
    expect(m.submitFeedbackAction).toHaveBeenCalledTimes(1);
    expect(title().value).toBe('');
  });

  it('quem escreve no instante em que o protocolo aparece já está em outro relato', async () => {
    const confirm = pendingSend();
    await vi.waitFor(() => expect(m.submitFeedbackAction).toHaveBeenCalledTimes(1));
    // O observador dispara logo após a tela mudar, antes dos efeitos adiados do React.
    const typed = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (title().disabled || !screen.queryByRole('link', { name: `Protocolo ${PROTOCOL}` })) {
          return;
        }
        observer.disconnect();
        fireEvent.change(title(), { target: { value: 'Outra ideia' } });
        resolve();
      });
      observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    // Sem `act`, que aplicaria os efeitos de uma vez e esconderia o intervalo.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    try {
      confirm();
      await typed;
    } finally {
      vi.unstubAllGlobals();
    }
    close();
    fireEvent.click(trigger());
    expect(title().value).toBe('Outra ideia');
    fireEvent.submit(title().form!);

    await vi.waitFor(() => expect(m.submitFeedbackAction).toHaveBeenCalledTimes(2));
    expect(sent(1).idempotencyKey).not.toBe(sent(0).idempotencyKey);
  });

  it('texto novo escrito depois de um sucesso sobrevive a fechar e reabrir', async () => {
    m.submitFeedbackAction.mockResolvedValue({ error: null, success: true, protocol: PROTOCOL });
    render(<FeedbackLauncher />);
    fireEvent.click(trigger());
    fill();
    fireEvent.submit(title().form!);
    await screen.findByRole('link', { name: `Protocolo ${PROTOCOL}` });
    await vi.waitFor(() => expect(title().value).toBe(''));

    fireEvent.change(title(), { target: { value: 'Outra ideia' } });
    close();
    fireEvent.click(trigger());

    expect(title().value).toBe('Outra ideia');
  });
});
