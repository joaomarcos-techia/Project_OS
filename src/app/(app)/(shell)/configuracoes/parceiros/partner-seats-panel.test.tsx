// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const actions = vi.hoisted(() => ({
  invitePartnerAction: vi.fn(),
  replacePartnerAction: vi.fn(),
  resendPartnerInviteAction: vi.fn(),
  changePartnerSeatAction: vi.fn(),
}));
vi.mock('./actions', () => actions);

import { type PartnerSeat } from './partner-seats';
import { PartnerSeatsPanel } from './partner-seats-panel';

const active: PartnerSeat = {
  kind: 'contabil',
  estado: 'ativo',
  link_id: 'vinculo-1',
  convidado_email: 'atual@exemplo.test',
  convite_expira_em: null,
  elegivel: true,
  acesso_desde: '2025-12-01',
  versao: 3,
};
const free: PartnerSeat = {
  ...active,
  kind: 'marketing',
  estado: 'disponivel',
  link_id: null,
  convidado_email: null,
  acesso_desde: null,
  versao: null,
};

const show = () =>
  render(
    <PartnerSeatsPanel seats={[active, free]} canManage invitesOpen timeZone="America/Sao_Paulo" />,
  );
const type = (value: string) =>
  fireEvent.change(screen.getByLabelText(/E-mail/u), { target: { value } });
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;

beforeEach(() => {
  for (const action of Object.values(actions)) action.mockReset().mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe('PartnerSeatsPanel', () => {
  it('convite começa nos 12 meses e envia a escolha', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Convidar: Agência/u }));
    expect(radio('Mês atual e os 12 meses anteriores').checked).toBe(true);
    fireEvent.click(radio('Só a partir do mês atual'));
    type('agencia@exemplo.test');
    fireEvent.click(screen.getByRole('button', { name: 'Convidar' }));
    await waitFor(() => expect(actions.invitePartnerAction).toHaveBeenCalledTimes(1));
    expect(actions.invitePartnerAction.mock.calls[0]![0]).toMatchObject({
      kind: 'marketing',
      email: 'agencia@exemplo.test',
      history: 'mes_atual',
    });
  });

  it('substituição mostra o que muda antes de confirmar e envia a versão vista', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Substituir: Contador/u }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('atual@exemplo.test perde o acesso agora');
    expect(dialog.textContent).toContain('Não há solicitações nem tarefas em aberto');
    expect(actions.replacePartnerAction).not.toHaveBeenCalled();
    type('novo@exemplo.test');
    fireEvent.click(screen.getByRole('button', { name: 'Substituir' }));
    await waitFor(() => expect(actions.replacePartnerAction).toHaveBeenCalledTimes(1));
    expect(actions.replacePartnerAction.mock.calls[0]![0]).toMatchObject({
      linkId: 'vinculo-1',
      email: 'novo@exemplo.test',
      history: 'doze_meses',
      version: 3,
    });
  });

  it('acesso que mudou nesse meio tempo: o aviso fica no diálogo', async () => {
    actions.replacePartnerAction.mockResolvedValue({ error: 'O acesso mudou.' });
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Substituir: Contador/u }));
    type('novo@exemplo.test');
    fireEvent.click(screen.getByRole('button', { name: 'Substituir' }));
    expect(await screen.findByText('O acesso mudou.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
