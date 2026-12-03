// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DEPOSIT_POLICY_OFF } from '@/contexts/payments/policy';
import { EMPTY_PAYMENT_ACCOUNT } from '@/contexts/payments/types';
import { PERMISSIONS, type Permission } from '@/lib/auth/permissions';
import PagamentosSettingsPage from '@/app/(app)/(shell)/configuracoes/pagamentos/page';
import type { PagamentosPageData } from '@/app/(app)/(shell)/configuracoes/pagamentos/data';

const state = vi.hoisted(() => ({
  allowed: true,
  permissions: [] as Permission[],
  restricted: false,
  clinicId: '11111111-1111-4111-8111-111111111111',
  load: vi.fn<() => Promise<PagamentosPageData>>(),
  trialReads: vi.fn(),
  forbidden: vi.fn(() => {
    throw new Error('Operação proibida na prova de QA');
  }),
}));

vi.mock('@/lib/auth/page-guard', () => ({
  pageGate: async () => ({
    allowed: state.allowed,
    user: { permissions: state.permissions },
  }),
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireClinicId: async () => state.clinicId,
}));
vi.mock('@/app/(app)/(shell)/_painel/trial-access-request', () => ({
  loadTrialAccessForRequest: async (clinicId: string) => {
    state.trialReads(clinicId);
    return { restricted: state.restricted };
  },
}));
vi.mock('@/app/(app)/(shell)/configuracoes/pagamentos/data', () => ({
  loadPagamentosPage: state.load,
}));
vi.mock('@/app/(app)/(shell)/configuracoes/pagamentos/actions', () => ({
  saveDepositPolicyAction: state.forbidden,
  getPaymentAccountFeesAction: state.forbidden,
  closePaymentAccountAction: state.forbidden,
  connectPaymentAccountAction: state.forbidden,
  disconnectPaymentAccountAction: state.forbidden,
  removeProfessionalPayoutRuleAction: state.forbidden,
  saveProfessionalPayoutPolicyAction: state.forbidden,
  saveProfessionalPayoutRuleAction: state.forbidden,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: state.forbidden }) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', state.forbidden);
  state.allowed = true;
  state.permissions = [PERMISSIONS.MANAGE_FINANCIAL, PERMISSIONS.MANAGE_SETTINGS];
  state.restricted = false;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Leitura de /configuracoes/pagamentos com sessão e dados sintéticos', () => {
  it('sem permissão, mostra a negativa sem ler trial ou dados de recebimento', async () => {
    state.allowed = false;
    render(await PagamentosSettingsPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Pagamentos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configurações' }).getAttribute('href')).toBe(
      '/configuracoes',
    );
    expect(
      screen.getByText(/Seu perfil não tem permissão para configurar o recebimento/),
    ).toBeTruthy();
    expect(state.trialReads).not.toHaveBeenCalled();
    expect(state.load).not.toHaveBeenCalled();
    expect(state.forbidden).not.toHaveBeenCalled();
  });

  it('trial restrito direciona para Assinatura sem consultar a conta Asaas', async () => {
    state.restricted = true;
    render(await PagamentosSettingsPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Pagamentos' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Configurações' }).getAttribute('href')).toBe(
      '/configuracoes',
    );
    expect(screen.getByText('Asaas disponível após o pagamento')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver assinatura' }).getAttribute('href')).toBe(
      '/configuracoes/assinatura',
    );
    expect(state.trialReads).toHaveBeenCalledWith(state.clinicId);
    expect(state.load).not.toHaveBeenCalled();
    expect(state.forbidden).not.toHaveBeenCalled();
  });

  it('trial restrito sem gestão de configurações mantém aviso e retorno, sem o link', async () => {
    state.restricted = true;
    state.permissions = [PERMISSIONS.MANAGE_FINANCIAL];
    render(await PagamentosSettingsPage());
    expect(screen.getByRole('link', { name: 'Configurações' }).getAttribute('href')).toBe(
      '/configuracoes',
    );
    expect(screen.getByText('Asaas disponível após o pagamento')).toBeTruthy();
    expect(screen.getByText(/você pode testar os registros financeiros manuais/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ver assinatura' })).toBeNull();
    expect(state.load).not.toHaveBeenCalled();
    expect(state.forbidden).not.toHaveBeenCalled();
  });

  it.each([
    { plano: 'Solo', advanced: false },
    { plano: 'Clínica', advanced: true },
    { plano: 'Pro', advanced: true },
  ])(
    'sem restrição de trial, $plano mostra o painel correspondente à política recebida',
    async ({ advanced }) => {
      state.load.mockResolvedValue({
        account: EMPTY_PAYMENT_ACCOUNT,
        policy: { ...DEPOSIT_POLICY_OFF, updatedAt: null },
        advancedPoliciesEnabled: advanced,
        payoutPolicy: { basis: 'gross', updatedAt: null },
        payoutRules: [],
        professionals: [],
        procedures: [],
      });
      render(await PagamentosSettingsPage());
      expect(screen.getByRole('heading', { level: 1, name: 'Pagamentos' })).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Configurações' }).getAttribute('href')).toBe(
        '/configuracoes',
      );
      expect(state.trialReads).toHaveBeenCalledWith(state.clinicId);
      expect(state.load).toHaveBeenCalledOnce();
      expect(Boolean(screen.queryByRole('button', { name: 'Salvar base de repasse' }))).toBe(
        advanced,
      );
      expect(Boolean(screen.queryByText(/Regras de repasse estão disponíveis nos planos/))).toBe(
        !advanced,
      );
      expect(state.forbidden).not.toHaveBeenCalled();
    },
  );
});
