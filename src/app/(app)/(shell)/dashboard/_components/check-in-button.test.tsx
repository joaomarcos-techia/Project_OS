// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkInPatient, refresh, success, info } = vi.hoisted(() => ({
  checkInPatient: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/components/ui/use-toast', () => ({ toast: { success, info } }));
vi.mock('../../consultorio/actions', () => ({ checkInPatient }));

import { CheckInButton } from './check-in-button';

const botao = () => screen.getByRole('button', { name: 'Registrar chegada de Ana Lima' });

describe('CheckInButton', () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.resetAllMocks();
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

  it('chegada já registrada por outra chamada: segue como sucesso, sem alerta de erro', async () => {
    checkInPatient.mockResolvedValue({
      ok: false,
      code: 'already_checked_in',
      message: 'A chegada já foi registrada.',
    });
    fireEvent.click(botao());

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(info).toHaveBeenCalledWith('A chegada de Ana Lima já foi registrada');
    expect(success).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Agenda' }));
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

  describe('a mesma consulta no destaque e na agenda', () => {
    const controles = () =>
      screen.getAllByRole('button', { name: 'Registrar chegada de Ana Lima' }) as [
        HTMLElement,
        HTMLElement,
      ];
    const ocupados = () => controles().map((b) => b.getAttribute('aria-busy'));
    const pendente = () => {
      let responder: (resultado: object) => void = () => {};
      let falhar = () => {};
      checkInPatient.mockImplementationOnce(
        () =>
          new Promise((ok, falha) => {
            responder = ok;
            falhar = () => falha(new Error('rede'));
          }),
      );
      return { responder: (r: object) => responder(r), falhar: () => falhar() };
    };

    beforeEach(() => {
      render(
        <div role="region" aria-label="Destaque">
          <CheckInButton appointmentId="consulta-1" nome="Ana Lima" variant="primary" />
          <CheckInButton appointmentId="consulta-2" nome="Bruno Reis" />
        </div>,
      );
    });

    it('um pedido só, mesmo antes de o outro botão se redesenhar', async () => {
      const pedido = pendente();
      const [agenda, destaque] = controles();
      // Dois cliques no mesmo lote: nenhum render acontece entre eles.
      act(() => {
        destaque.click();
        agenda.click();
      });
      expect(checkInPatient).toHaveBeenCalledTimes(1);
      expect(ocupados()).toEqual(['true', 'true']);
      fireEvent.click(agenda);
      expect(checkInPatient).toHaveBeenCalledTimes(1);

      pedido.responder({ ok: true, data: undefined });
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      expect(success).toHaveBeenCalledTimes(1);
    });

    it('outra consulta não espera por esta', async () => {
      const pedido = pendente();
      fireEvent.click(controles()[1]);
      checkInPatient.mockResolvedValueOnce({ ok: true, data: undefined });
      const bruno = screen.getByRole('button', { name: 'Registrar chegada de Bruno Reis' });
      expect(bruno.getAttribute('aria-disabled')).toBeNull();
      fireEvent.click(bruno);

      const [ana, outro] = checkInPatient.mock.calls;
      expect([ana![0], outro![0]]).toEqual(['consulta-1', 'consulta-2']);
      expect(outro![1]).not.toBe(ana![1]);
      await waitFor(() => expect(success).toHaveBeenCalledWith('Chegada de Bruno Reis registrada'));
      expect(ocupados()).toEqual(['true', 'true']);
      pedido.responder({ ok: true, data: undefined });
      await waitFor(() => expect(ocupados()).toEqual([null, null]));
    });

    it('sem rede, o outro botão repete a mesma chave; depois de recusa, é outra', async () => {
      const primeiro = pendente();
      fireEvent.click(controles()[1]);
      primeiro.falhar();
      await screen.findByRole('alert');

      checkInPatient.mockResolvedValueOnce({ ok: false, code: 'conflict', message: 'Já mudou.' });
      fireEvent.click(controles()[0]);
      await screen.findByText('Já mudou.');

      checkInPatient.mockResolvedValueOnce({ ok: true, data: undefined });
      fireEvent.click(controles()[1]);
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

      const chaves = checkInPatient.mock.calls.map(([, chave]) => chave);
      expect(chaves[1]).toBe(chaves[0]);
      expect(chaves[2]).not.toBe(chaves[1]);
    });

    it('foco no outro botão da mesma consulta, que também some, fica no bloco dele', async () => {
      const pedido = pendente();
      const [agenda, destaque] = controles();
      destaque.focus();
      fireEvent.click(destaque);
      agenda.focus();
      pedido.responder({ ok: true, data: undefined });
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Agenda' }));
    });

    it('fora da tela a chave morre: chegada desfeita e refeita é outro pedido', async () => {
      checkInPatient.mockRejectedValueOnce(new Error('rede'));
      fireEvent.click(controles()[1]);
      await screen.findByRole('alert');
      cleanup();

      render(<CheckInButton appointmentId="consulta-1" nome="Ana Lima" />);
      checkInPatient.mockResolvedValueOnce({ ok: true, data: undefined });
      fireEvent.click(botao());
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      const [antes, depois] = checkInPatient.mock.calls;
      expect(depois![1]).not.toBe(antes![1]);
    });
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
