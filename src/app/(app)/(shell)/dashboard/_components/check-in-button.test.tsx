// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkInPatient, refresh, success } = vi.hoisted(() => ({
  checkInPatient: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/components/ui/use-toast', () => ({ toast: { success } }));
vi.mock('../../consultorio/actions', () => ({ checkInPatient }));

import { CheckInButton } from './check-in-button';

const botao = () => screen.getByRole('button', { name: 'Registrar chegada de Ana Lima' });

describe('CheckInButton', () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    render(
      <div role="region" aria-label="Agenda">
        <CheckInButton appointmentId="consulta-1" nome="Ana Lima" />
        <a href="/caixa">Abrir o Caixa</a>
      </div>,
    );
  });

  it('usa a action do Consultório, atualiza a tela e mantém o foco no bloco', async () => {
    checkInPatient.mockResolvedValue({ ok: true, data: undefined });
    fireEvent.click(botao());

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(checkInPatient).toHaveBeenCalledWith('consulta-1', expect.any(String));
    expect(success).toHaveBeenCalledWith('Chegada de Ana Lima registrada');
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Agenda' }));
  });

  it('recusa do servidor aparece ao lado do botão e nada é dado como feito', async () => {
    checkInPatient.mockResolvedValue({
      ok: false,
      code: 'forbidden',
      message: 'Você não tem permissão para esta ação.',
    });
    fireEvent.click(botao());

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Você não tem permissão para esta ação.',
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
  });

  it.each([
    ['recusa', () => Promise.resolve({ ok: false, code: 'conflict', message: 'Já mudou.' })],
    ['erro de rede', () => Promise.reject(new Error('rede'))],
  ])('%s: o foco não sai do botão, que volta a aceitar a ação', async (_caso, resposta) => {
    let responder = () => {};
    checkInPatient.mockImplementationOnce(
      () => new Promise((ok, falha) => (responder = () => void resposta().then(ok, falha))),
    );
    botao().focus();
    fireEvent.click(botao());

    await waitFor(() => expect(botao().getAttribute('aria-disabled')).toBe('true'));
    // Desabilitar de verdade é o que jogava o foco para a página.
    expect((botao() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(botao());
    expect(checkInPatient).toHaveBeenCalledTimes(1);

    responder();
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(document.activeElement).toBe(botao());
    await waitFor(() => expect(botao().getAttribute('aria-disabled')).toBeNull());

    checkInPatient.mockResolvedValue({ ok: true, data: undefined });
    fireEvent.click(botao());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['sucesso', { ok: true, data: undefined }],
    ['recusa', { ok: false, code: 'conflict', message: 'Já mudou.' }],
  ])('%s: quem já navegou para outro lugar mantém o foco lá', async (_caso, resultado) => {
    let responder = () => {};
    checkInPatient.mockImplementation(() => new Promise((ok) => (responder = () => ok(resultado))));
    botao().focus();
    fireEvent.click(botao());
    await waitFor(() => expect(checkInPatient).toHaveBeenCalled());
    const outro = screen.getByRole('link', { name: 'Abrir o Caixa' });
    outro.focus();

    responder();
    await waitFor(() => expect(botao().getAttribute('aria-disabled')).toBeNull());
    expect(document.activeElement).toBe(outro);
  });

  it('sem resposta da rede, tentar de novo repete a mesma chave', async () => {
    checkInPatient.mockRejectedValueOnce(new Error('rede'));
    fireEvent.click(botao());
    await screen.findByRole('alert');

    checkInPatient.mockResolvedValue({ ok: true, data: undefined });
    fireEvent.click(botao());
    await waitFor(() => expect(refresh).toHaveBeenCalled());

    const [primeira, segunda] = checkInPatient.mock.calls;
    expect(segunda![1]).toBe(primeira![1]);
  });
});
