// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const { read, confirm } = vi.hoisted(() => ({ read: vi.fn(), confirm: vi.fn() }));

vi.mock('./actions', () => ({
  readPartnerInviteAction: read,
  sendPartnerCodeAction: async () => ({ ok: true }),
  confirmPartnerCodeAction: confirm,
}));

import { PartnerAccept } from './partner-accept';

const path = '/parceiro/convite';
const token = 'a'.repeat(64);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

it.each(['', '?origem=teste'])(
  'mantém o convite fora da barra após confirmar e recarregar (%s)',
  async (query) => {
    window.history.replaceState(null, '', `${path}${query}#t=${token}`);
    let destino = window.location.href;
    read.mockResolvedValueOnce({ step: 'send_code' }).mockResolvedValue({ step: 'password' });
    confirm.mockImplementation(async () => {
      window.history.replaceState(null, '', destino);
      return { ok: true };
    });

    const tela = render(<PartnerAccept />);
    expect(window.location.href).toBe(window.location.origin + path);
    // O roteador passa a acompanhar a barra depois do primeiro efeito do componente.
    const replace = window.history.replaceState.bind(window.history);
    let voltou = false;
    vi.spyOn(window.history, 'replaceState').mockImplementation((state, title, url) => {
      replace(state, title, url);
      destino = window.location.href;
      if (window.location.hash || window.location.search) voltou = true;
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar código para o meu e-mail' }));
    fireEvent.change(await screen.findByLabelText('Código que chegou no e-mail'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar código' }));
    expect(await screen.findByText('Crie sua senha')).toBeTruthy();
    expect(confirm).toHaveBeenCalledWith(token, '123456');
    expect(voltou).toBe(false);
    expect(window.location.href).toBe(window.location.origin + path);
    tela.unmount();
    read.mockClear();
    render(<PartnerAccept />);
    expect(await screen.findByText('Crie sua senha')).toBeTruthy();
    expect(read).toHaveBeenLastCalledWith(token);
    expect(voltou).toBe(false);
  },
);

it.each(['/login', path + '?nova=1', path + '#outra'])(
  'respeita uma navegação posterior para %s',
  async (url) => {
    window.history.replaceState(null, '', path + '#t=' + token);
    read.mockResolvedValue({ step: 'invalid' });
    render(<PartnerAccept />);
    window.history.replaceState(null, '', url);
    expect(await screen.findByText('Convite inválido ou expirado')).toBeTruthy();
    expect(window.location.href).toBe(window.location.origin + url);
  },
);
