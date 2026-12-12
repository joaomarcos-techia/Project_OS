// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PartnerSeats, seatActions, type PartnerSeat, type SeatState } from './partner-seats';

const seat = (estado: SeatState, extra: Partial<PartnerSeat> = {}): PartnerSeat => ({
  kind: 'contabil',
  estado,
  link_id: null,
  convidado_email: 'parceiro@exemplo.test',
  convite_expira_em: '2026-12-16T02:00:00Z',
  elegivel: true,
  acesso_desde: '2025-12-01',
  versao: 1,
  ...extra,
});

const show = (seats: PartnerSeat[], canManage = true, onAction = vi.fn(), invitesOpen = true) => {
  render(
    <PartnerSeats
      seats={seats}
      canManage={canManage}
      invitesOpen={invitesOpen}
      timeZone="America/Sao_Paulo"
      onAction={onAction}
    />,
  );
  return onAction;
};
const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

afterEach(cleanup);

describe('PartnerSeats', () => {
  it.each([
    ['disponivel', 'Disponível', ['Convidar']],
    ['convite_pendente', 'Convite pendente', ['Reenviar convite', 'Cancelar convite']],
    ['ativo', 'Ativa', ['Substituir', 'Suspender', 'Revogar']],
    ['suspenso', 'Suspensa', ['Reativar', 'Substituir', 'Revogar']],
    ['revogado', 'Revogada', ['Convidar']],
    ['convite_expirado', 'Convite expirado', ['Convidar']],
  ] as const)('%s: rótulo e ações do estado', (estado, label, actions) => {
    show([seat(estado)]);
    expect(screen.getByText(label)).toBeTruthy();
    expect(buttons()).toEqual(actions);
  });

  it('mostra as duas vagas gratuitas, sem oferta de vaga extra', () => {
    show([seat('ativo'), seat('disponivel', { kind: 'marketing' })]);
    expect(screen.getByRole('heading', { name: 'Contador — 1 acesso gratuito' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Agência de marketing — 1 acesso gratuito' }),
    ).toBeTruthy();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/adicion|extra|upgrade|contrat|compr/iu);
  });

  it('só mostra o e-mail e o prazo de quem ocupa a vaga, no fuso da clínica', () => {
    show([seat('convite_pendente')]);
    expect(screen.getByText('parceiro@exemplo.test')).toBeTruthy();
    // 02:00 UTC do dia 16 ainda é dia 15 em São Paulo.
    expect(screen.getByText('O convite vale até 15/12/2026.')).toBeTruthy();
    cleanup();
    show([seat('revogado')]);
    expect(screen.queryByText('parceiro@exemplo.test')).toBeNull();
  });

  it('mostra desde quando o parceiro enxerga, sem deslocar a data pelo fuso', () => {
    show([seat('ativo'), seat('suspenso', { kind: 'marketing', acesso_desde: '1900-01-01' })]);
    expect(screen.getByText('Acesso às informações desde 01/12/2025.')).toBeTruthy();
    expect(screen.getByText('Acesso a todo o histórico.')).toBeTruthy();
    cleanup();
    show([seat('revogado')]);
    expect(document.body.textContent).not.toMatch(/histórico|desde/u);
  });

  it('sem assinatura elegível só deixa retirar acesso', () => {
    expect(seatActions(seat('disponivel', { elegivel: false }), true, true)).toEqual([]);
    expect(seatActions(seat('suspenso', { elegivel: false }), true, true)).toEqual(['revogar']);
    expect(seatActions(seat('convite_pendente', { elegivel: false }), true, true)).toEqual([
      'cancelar',
    ]);
    show([seat('ativo', { elegivel: false })]);
    expect(buttons()).toEqual(['Suspender', 'Revogar']);
    expect(
      screen.getByText(
        'Sem assinatura ativa, os parceiros ficam sem acesso e não é possível convidar nem reativar.',
      ),
    ).toBeTruthy();
  });

  it('vaga ativa em clínica não elegível não aparece como "Ativa"', () => {
    show([seat('ativo', { elegivel: false })]);
    expect(screen.getByText('Acesso bloqueado')).toBeTruthy();
    expect(screen.queryByText('Ativa')).toBeNull();
  });

  it('com os convites desligados na plataforma só deixa retirar acesso', () => {
    expect(seatActions(seat('disponivel'), true, false)).toEqual([]);
    expect(seatActions(seat('suspenso'), true, false)).toEqual(['revogar']);
    show([seat('ativo')], true, vi.fn(), false);
    expect(buttons()).toEqual(['Suspender', 'Revogar']);
    expect(
      screen.getByText('Os convites de contador e agência ainda não estão disponíveis.'),
    ).toBeTruthy();
  });

  it('quem não gerencia vê o estado e nenhuma ação', () => {
    show([seat('ativo')], false);
    expect(screen.getByText('Ativa')).toBeTruthy();
    expect(buttons()).toEqual([]);
  });

  it('entrega a ação e a vaga a quem for gravar', () => {
    const linked = seat('suspenso', { link_id: 'vinculo-1' });
    const onAction = show([linked]);
    fireEvent.click(screen.getByRole('button', { name: 'Reativar: Contador — 1 acesso gratuito' }));
    expect(onAction).toHaveBeenCalledWith('reativar', linked);
  });
});
