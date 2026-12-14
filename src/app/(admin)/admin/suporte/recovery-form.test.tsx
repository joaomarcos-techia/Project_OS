// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import PartnerSupportPage from './page';
import { PartnerRecoveryForm } from './recovery-form';
import { parseRecovery } from '../_lib/partner-mfa-recovery';
import type {
  getPartnerMfaRecovery,
  partnerMfaRecoveryAction,
  RecoveryView,
} from '../actions/partner-mfa-recovery';

const page = vi.hoisted(() => ({
  guard: vi.fn<() => Promise<void>>(),
  read: vi.fn<typeof getPartnerMfaRecovery>(),
  update: vi.fn<typeof partnerMfaRecoveryAction>(),
}));
vi.mock('../_lib/guard', () => ({ guardAdminAccess: page.guard }));
vi.mock('../actions/partner-block', () => ({ partnerBlockAction: vi.fn() }));
vi.mock('../actions/partner-mfa-recovery', () => ({
  getPartnerMfaRecovery: page.read,
  partnerMfaRecoveryAction: page.update,
}));

const requestId = '00000000-0000-4000-8000-000000000123';
const testCode = '000000';
const base: RecoveryView = { requestId, status: 'verificado', allowed: [], expiresAt: null };

function setup(request: RecoveryView) {
  const readAction = vi
    .fn<typeof getPartnerMfaRecovery>()
    .mockResolvedValue({ outcome: 'registrado', request });
  const updateAction = vi.fn<typeof partnerMfaRecoveryAction>();
  render(<PartnerRecoveryForm readAction={readAction} updateAction={updateAction} />);
  return { readAction, updateAction };
}

function submittedForm(action: ReturnType<typeof setup>['updateAction'], index = 0) {
  const form = action.mock.calls[index]?.[1];
  if (!form) throw new Error('A ação esperada não recebeu os dados do formulário.');
  expect(parseRecovery(form)).not.toBeNull();
  return form;
}

async function consult() {
  fireEvent.change(screen.getByLabelText('Identificador do pedido'), {
    target: { value: requestId },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
  await screen.findByText(requestId);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Recuperação pelo suporte', () => {
  it('permite solicitar o bloqueio da conta de parceiro somente na tela protegida', async () => {
    page.guard.mockResolvedValueOnce(undefined);
    render(await PartnerSupportPage());
    expect(screen.getByRole('button', { name: 'Bloquear parceiro' })).toBeDefined();
    expect(screen.getByLabelText('Motivo do bloqueio')).toHaveProperty('required', true);
  });

  it('protege a página antes de carregar as ações e liga a consulta e a aprovação', async () => {
    page.guard.mockRejectedValueOnce(new Error('acesso negado'));
    await expect(PartnerSupportPage()).rejects.toThrow('acesso negado');
    expect(page.read).not.toHaveBeenCalled();
    expect(page.update).not.toHaveBeenCalled();
    page.guard.mockResolvedValueOnce(undefined);
    page.read.mockResolvedValueOnce({
      outcome: 'registrado',
      request: { ...base, allowed: ['aprovar'] },
    });
    page.update.mockResolvedValueOnce({
      outcome: 'registrado',
      request: { ...base, status: 'aprovado' },
    });
    render(await PartnerSupportPage());
    await consult();
    expect(page.guard).toHaveBeenCalledTimes(2);
    expect(page.read).toHaveBeenCalledWith(requestId);
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar recuperação' }));
    await screen.findByText(/A recuperação ainda não foi executada/);
    expect(page.update).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(submittedForm(page.update))).toEqual({
      operation: 'aprovar',
      requestId,
      stepUpCode: testCode,
    });
  });

  it('exige identificador e código na abertura, sem receber os identificadores do operador', async () => {
    const { updateAction } = setup(base);
    updateAction.mockResolvedValue({
      outcome: 'registrado',
      request: { ...base, status: 'aberto', allowed: ['verificar'] },
    });
    fireEvent.change(screen.getByLabelText('Identificador da conta do parceiro'), {
      target: { value: requestId },
    });
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir pedido' }));
    await screen.findByText('Registrar verificação');
    expect(Object.fromEntries(submittedForm(updateAction))).toEqual({
      operation: 'abrir',
      partnerUserId: requestId,
      stepUpCode: testCode,
    });
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
    expect(screen.getByLabelText(/Código do seu autenticador/)).toHaveProperty('value', '');
    expect(screen.queryByRole('button', { name: 'Aprovar recuperação' })).toBeNull();
  });

  it('após perder a resposta da abertura, reapresenta o mesmo alvo e exige outro código', async () => {
    const { readAction, updateAction } = setup(base);
    const partnerUserId = '00000000-0000-4000-8000-000000000124';
    updateAction.mockRejectedValueOnce(new Error('sem resposta')).mockResolvedValueOnce({
      outcome: 'registrado',
      request: { ...base, status: 'aberto', allowed: ['verificar'] },
    });
    fireEvent.change(screen.getByLabelText('Identificador da conta do parceiro'), {
      target: { value: partnerUserId },
    });
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir pedido' }));
    const retry = await screen.findByRole('button', { name: 'Repetir abertura' });
    await waitFor(() => expect(retry).toHaveProperty('disabled', false));
    expect(screen.getByLabelText('Identificador da conta do parceiro')).toHaveProperty(
      'value',
      partnerUserId,
    );
    expect(screen.getByLabelText('Identificador da conta do parceiro')).toHaveProperty(
      'readOnly',
      true,
    );
    const code = screen.getByLabelText(/Código do seu autenticador/);
    expect(code).toHaveProperty('value', '');
    expect(updateAction).toHaveBeenCalledTimes(1);
    const nextCode = '000001';
    fireEvent.change(code, { target: { value: nextCode } });
    expect(retry.closest('form')?.checkValidity()).toBe(true);
    fireEvent.click(retry);
    await waitFor(() => expect(updateAction).toHaveBeenCalledTimes(2));
    await screen.findByText(requestId);
    expect(Object.fromEntries(submittedForm(updateAction, 1))).toEqual({
      operation: 'abrir',
      partnerUserId,
      stepUpCode: nextCode,
    });
    expect(readAction).not.toHaveBeenCalled();
  });

  it('não oferece autoaprovação quando a leitura não concede ações', async () => {
    setup(base);
    await consult();
    expect(screen.getByText(/Aguardando aprovação/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aprovar recuperação' })).toBeNull();
    expect(screen.queryByLabelText(/Código do seu autenticador/)).toBeNull();
  });

  it('não anuncia sucesso em resposta incerta, relê o mesmo pedido sem repetir a escrita', async () => {
    const { updateAction, readAction } = setup({
      ...base,
      status: 'aprovado',
      allowed: ['executar'],
    });
    await consult();
    updateAction.mockRejectedValueOnce(new Error('resposta interrompida'));
    readAction.mockResolvedValueOnce({
      outcome: 'pendente',
      request: { ...base, status: 'executando', allowed: ['retomar'] },
    });
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remover fator e encerrar sessões' }));
    await screen.findByRole('button', { name: 'Retomar o mesmo pedido' });
    expect(readAction).toHaveBeenCalledTimes(2);
    expect(readAction).toHaveBeenLastCalledWith(requestId);
    expect(updateAction).toHaveBeenCalledTimes(1);
    expect(submittedForm(updateAction).get('operation')).toBe('executar');
    expect(screen.queryByText(/Recuperação concluída/)).toBeNull();
    expect(screen.getByLabelText(/Código do seu autenticador/)).toHaveProperty('value', '');
    updateAction.mockResolvedValueOnce({
      outcome: 'registrado',
      request: { ...base, status: 'executado' },
    });
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: '000001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retomar o mesmo pedido' }));
    await waitFor(() => expect(screen.getByText(/Recuperação concluída/)).toBeTruthy());
    expect(submittedForm(updateAction, 1).get('requestId')).toBe(requestId);
    expect(submittedForm(updateAction, 1).get('operation')).toBe('retomar');
    expect(screen.queryByLabelText(/Código do seu autenticador/)).toBeNull();
  });

  it('recusa explícita do servidor não é exibida como conclusão', async () => {
    const { updateAction } = setup({ ...base, allowed: ['aprovar', 'recusar'] });
    await consult();
    updateAction.mockResolvedValueOnce({ outcome: 'erro', code: 'NEGADO' });
    fireEvent.change(screen.getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar recuperação' }));
    await screen.findByText('Você não pode realizar esta etapa.');
    expect(screen.queryByText(/Recuperação concluída/)).toBeNull();
    expect(updateAction).toHaveBeenCalledTimes(1);
  });
  it('mantém o número do pedido se a consulta falhar, sem abrir outro pedido', async () => {
    const { readAction, updateAction } = setup(base);
    readAction.mockRejectedValueOnce(new Error('leitura indisponível'));
    fireEvent.change(screen.getByLabelText('Identificador do pedido'), {
      target: { value: requestId },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    await screen.findByText(/Não foi possível confirmar/);
    expect(screen.getByLabelText('Identificador do pedido')).toHaveProperty('value', requestId);
    expect(screen.queryByRole('button', { name: 'Abrir pedido' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }));
    await screen.findByText(requestId);
    expect(updateAction).not.toHaveBeenCalled();
  });

  it('recusa sem exigir nem transmitir os campos reservados à verificação', async () => {
    const { updateAction } = setup({
      ...base,
      status: 'aberto',
      allowed: ['verificar', 'recusar'],
    });
    await consult();
    updateAction.mockResolvedValueOnce({
      outcome: 'registrado',
      request: { ...base, status: 'recusado' },
    });
    fireEvent.click(screen.getByText('Recusar sem verificar a identidade'));
    const btn = screen.getByRole('button', { name: 'Recusar pedido' });
    const form = btn.closest('form');
    if (!form) throw new Error('Faltou o formulário de recusa');
    fireEvent.change(within(form).getByLabelText(/Código do seu autenticador/), {
      target: { value: testCode },
    });
    fireEvent.click(btn);
    await screen.findByText('Pedido recusado.');
    expect(Object.fromEntries(submittedForm(updateAction))).toEqual({
      operation: 'recusar',
      requestId,
      stepUpCode: testCode,
    });
  });
  it.each(['video', 'presencial'])(
    'não aprova identidade não confirmada por %s',
    async (method) => {
      const { updateAction } = setup({
        ...base,
        status: 'aberto',
        allowed: ['verificar', 'recusar'],
      });
      await consult();
      updateAction.mockResolvedValueOnce({
        outcome: 'registrado',
        request: { ...base, status: 'recusado' },
      });
      const btn = screen.getByRole('button', { name: 'Registrar verificação' });
      const form = btn.closest('form');
      if (!form) throw new Error('Faltou o formulário de verificação');
      fireEvent.change(within(form).getByLabelText('Método de verificação'), {
        target: { value: method },
      });
      fireEvent.change(within(form).getByLabelText('A identidade foi confirmada?'), {
        target: { value: 'nao' },
      });
      fireEvent.change(within(form).getByLabelText(/Código do seu autenticador/), {
        target: { value: testCode },
      });
      fireEvent.click(btn);
      await screen.findByText('Pedido recusado.');
      expect(Object.fromEntries(submittedForm(updateAction))).toEqual({
        operation: 'verificar',
        requestId,
        method,
        verified: 'nao',
        stepUpCode: testCode,
      });
      expect(screen.queryByRole('button', { name: 'Aprovar recuperação' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Iniciar outro pedido' }));
      await screen.findByRole('button', { name: 'Abrir pedido' });
      expect(screen.getByLabelText('Identificador do pedido')).toHaveProperty('value', '');
      expect(updateAction).toHaveBeenCalledTimes(1);
    },
  );
});
