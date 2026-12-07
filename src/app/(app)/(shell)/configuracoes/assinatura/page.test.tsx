// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as PlanChanges from '@/contexts/billing/internal/plan-changes';

const {
  requireUser,
  requireClinicId,
  getPlanChangeOverview,
  getDeferredOverview,
  getInvoiceHistory,
  readCentralTenant,
  readCentralBinding,
  readReceipts,
} = vi.hoisted(() => ({
  requireUser: vi.fn(),
  requireClinicId: vi.fn(),
  getPlanChangeOverview: vi.fn(),
  getDeferredOverview: vi.fn(),
  getInvoiceHistory: vi.fn(),
  readCentralTenant: vi.fn(),
  readCentralBinding: vi.fn(),
  readReceipts: vi.fn(),
}));

vi.mock('@/lib/auth/tenant-context', () => ({ requireUser, requireClinicId }));
vi.mock('@/contexts/billing/internal/plan-changes', async (importOriginal) => {
  const actual = await importOriginal<typeof PlanChanges>();
  return { ...actual, getPlanChangeOverview };
});
vi.mock('./plan-change-form', () => ({ PlanChangeForm: () => <div>Plano carregado</div> }));
vi.mock('@/contexts/billing/internal/deferred-checkout', () => ({
  getDeferredSubscriptionOverview: getDeferredOverview,
  readCentralBinding,
}));
vi.mock('@/contexts/billing/internal/subscription-invoice-history', () => ({
  getSubscriptionInvoiceHistory: getInvoiceHistory,
}));
vi.mock('@/contexts/billing/internal/central-assinatura-store', () => ({ readCentralTenant }));
vi.mock('@/lib/payments/abacatepay/receipt-history', () => ({
  getAbacatePayReceiptsForInvoices: readReceipts,
}));

import AssinaturaPage from './page';
import { PlanChangeError } from '@/contexts/billing/internal/plan-changes';

describe('AssinaturaPage', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    requireUser.mockResolvedValue({ permissions: ['manage:settings'] });
    requireClinicId.mockResolvedValue('11111111-1111-4111-8111-111111111111');
    getPlanChangeOverview.mockReset();
    getDeferredOverview.mockReset();
    getDeferredOverview.mockResolvedValue(null);
    getInvoiceHistory.mockReset();
    getInvoiceHistory.mockResolvedValue([]);
    readCentralTenant.mockReset();
    readCentralBinding.mockReset();
    readReceipts.mockReset().mockResolvedValue(new Map());
  });

  it('renderiza a negativa de RBAC sem lançar erro de rota', async () => {
    requireUser.mockResolvedValue({ permissions: [] });

    render(await AssinaturaPage());

    expect(screen.getByText('Sem acesso')).toBeTruthy();
    expect(screen.getByText(/não tem permissão para gerenciar a assinatura/u)).toBeTruthy();
    expect(requireClinicId).not.toHaveBeenCalled();
    expect(getPlanChangeOverview).not.toHaveBeenCalled();
    expect(getDeferredOverview).not.toHaveBeenCalled();
    expect(getInvoiceHistory).not.toHaveBeenCalled();
  });

  it('mostra estado seguro quando o provisionamento ainda não criou a assinatura', async () => {
    getPlanChangeOverview.mockRejectedValue(
      new PlanChangeError('Assinatura não encontrada.', 'subscription_not_found'),
    );

    render(await AssinaturaPage());

    expect(screen.getByText(/Assinatura em configura/u)).toBeTruthy();
    expect(screen.getByText(/assinatura provisionada/u)).toBeTruthy();
    expect(screen.queryByText('Plano carregado')).toBeNull();
  });

  it('não oculta falhas diferentes de assinatura ausente', async () => {
    getPlanChangeOverview.mockRejectedValue(new Error('database unavailable'));

    await expect(AssinaturaPage()).rejects.toThrow('database unavailable');
  });
  it('shows a safe unavailable state instead of exposing Asaas controls for an AbacatePay contract', async () => {
    getPlanChangeOverview.mockRejectedValue(
      new PlanChangeError('Provider management unavailable.', 'provider_operation_unavailable'),
    );
    render(await AssinaturaPage());
    expect(screen.getByText('Gestão da assinatura temporariamente indisponível')).toBeTruthy();
    expect(screen.getByText(/Nenhuma alteração de plano foi realizada/u)).toBeTruthy();
    expect(screen.queryByText('Plano carregado')).toBeNull();
    expect(screen.queryByText(/assinatura provisionada/u)).toBeNull();
    expect(screen.queryByRole('button', { name: /Contratar|Alterar|Cancelar/ })).toBeNull();
  });
  it('uses the persisted deferred origin without rendering Asaas management', async () => {
    getDeferredOverview.mockResolvedValue({
      planName: 'Clínica',
      amountMinor: 39700,
      trialEndsAt: '2026-11-20T12:00:00Z',
      trialActive: true,
      paid: false,
      billingStatus: 'trial',
      paidPeriodActive: false,
    });
    render(await AssinaturaPage());
    expect(screen.getByText('Avaliação sem cartão')).toBeTruthy();
    expect(getPlanChangeOverview).not.toHaveBeenCalled();
    expect(getInvoiceHistory).not.toHaveBeenCalled();
  });
  it('shows only recorded AbacatePay invoices after payment', async () => {
    getDeferredOverview.mockResolvedValue({
      planName: 'Consultório',
      amountMinor: 19700,
      trialEndsAt: '2026-11-20T12:00:00Z',
      trialActive: false,
      paid: true,
      billingStatus: 'active',
      paidPeriodActive: true,
    });
    getInvoiceHistory.mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        totalAmount: '197.00',
        status: 'paid',
        dueDate: '2026-11-19',
        receiptUrl: null,
      },
    ]);
    render(await AssinaturaPage());
    expect(getInvoiceHistory).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
    expect(screen.getByText('Histórico de mensalidades')).toBeTruthy();
    expect(
      within(
        within(screen.getByRole('region', { name: 'Histórico de mensalidades' })).getByRole('list'),
      ).getByText(/R\$\s*197,00/),
    ).toBeTruthy();
    expect(screen.getByText('Pago')).toBeTruthy();
    expect(screen.getByText('Comprovante não disponível para este pagamento.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Ver comprovante' })).toBeNull();
  });
  it('shows the provider receipt only for its confirmed invoice', async () => {
    getDeferredOverview.mockResolvedValue({
      planName: 'Consultório',
      amountMinor: 19700,
      trialEndsAt: '2026-11-20T12:00:00Z',
      trialActive: false,
      paid: true,
      billingStatus: 'active',
      paidPeriodActive: true,
    });
    getInvoiceHistory.mockResolvedValue([
      {
        id: '11111111-1111-4111-8111-111111111111',
        totalAmount: '197.00',
        status: 'paid',
        dueDate: '2026-11-19',
        receiptUrl: 'https://app.abacatepay.com/receipt/card_test',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        totalAmount: '197.00',
        status: 'open',
        dueDate: '2026-12-19',
        receiptUrl: null,
      },
    ]);
    render(await AssinaturaPage());
    const receipt = screen.getByRole('link', { name: 'Ver comprovante' });
    expect(receipt.getAttribute('href')).toBe('https://app.abacatepay.com/receipt/card_test');
    expect(receipt.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getAllByRole('link', { name: 'Ver comprovante' })).toHaveLength(1);
  });
  it('does not fall back to Asaas when the deferred origin read fails', async () => {
    getDeferredOverview.mockRejectedValue(new Error('gateway unavailable'));
    await expect(AssinaturaPage()).rejects.toThrow('gateway unavailable');
    expect(getPlanChangeOverview).not.toHaveBeenCalled();
  });
  it('abre os detalhes pela página de gestão sem antecipar a consulta', async () => {
    getPlanChangeOverview.mockResolvedValue({});
    render(await AssinaturaPage());
    expect(
      screen.getByRole('link', { name: 'Ver detalhes da assinatura' }).getAttribute('href'),
    ).toBe('/configuracoes/assinatura?visao=detalhes');
    expect(readCentralTenant).not.toHaveBeenCalled();
  });
  it('recusa o link direto aos detalhes antes da leitura do extrato', async () => {
    requireUser.mockResolvedValue({ permissions: [] });
    render(await AssinaturaPage({ searchParams: Promise.resolve({ visao: 'detalhes' }) }));
    expect(screen.getByText('Sem acesso')).toBeTruthy();
    expect(requireClinicId).not.toHaveBeenCalled();
    expect(readCentralBinding).not.toHaveBeenCalled();
    expect(readCentralTenant).not.toHaveBeenCalled();
  });
  it('exibe o contrato histórico e o motivo de revisão sem disponibilizar um comando financeiro', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    readCentralTenant.mockResolvedValue({
      history: [],
      open: [],
      contract: {
        id,
        provider: 'asaas',
        status: 'past_due',
        clinicStatus: 'suspended_readonly',
        priceId: id,
        plan: 'Plano anterior sintético',
        amount: '129.17',
        currency: 'BRL',
        cycle: 'annual',
        campaign: 'antiga',
        end: null,
        start: null,
        trialEnd: null,
        enforceTrial: false,
        graceEnd: null,
        cancelAtEnd: false,
        pendingKind: null,
        pendingAt: null,
        localSubscription: 'sub_teste',
        localCustomer: null,
      },
    });
    readCentralBinding.mockResolvedValue(null);
    render(await AssinaturaPage({ searchParams: Promise.resolve({ visao: 'detalhes' }) }));
    expect(screen.getByRole('heading', { name: 'Plano anterior sintético' })).toBeTruthy();
    expect(screen.getByText(/129,17.*por ano/)).toBeTruthy();
    expect(screen.getAllByText(/faltam dados para identificar/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/somente leitura clínica/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /cartão|pagar|reativar/i })).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(getDeferredOverview).not.toHaveBeenCalled();
    expect(getPlanChangeOverview).not.toHaveBeenCalled();
  });
  it('alterna as clínicas sem misturar a obrigação Asaas e o estorno da contratação anterior no AbacatePay', async () => {
    const alfa = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const beta = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const current = '33333333-3333-4333-8333-333333333333';
    const contract = {
      id: alfa,
      provider: 'asaas',
      status: 'past_due',
      clinicStatus: 'suspended_readonly',
      priceId: alfa,
      plan: 'Plano sintético Alfa',
      amount: '129.17',
      currency: 'BRL',
      cycle: 'monthly',
      campaign: null,
      start: null,
      end: null,
      trialEnd: null,
      enforceTrial: false,
      graceEnd: null,
      cancelAtEnd: false,
      pendingKind: null,
      pendingAt: null,
      localSubscription: 'sub_alfa',
      localCustomer: 'cus_alfa',
    };
    const invoice = {
      id: alfa,
      total: '139.72',
      due: '2026-12-02',
      status: 'overdue',
      start: null,
      end: null,
      paidAt: null,
    };
    readCentralTenant.mockImplementation(async (clinic) =>
      clinic === alfa
        ? { contract, history: [], open: [invoice] }
        : {
            contract: {
              ...contract,
              id: beta,
              plan: 'Plano sintético Beta',
              provider: 'abacatepay',
              status: 'active',
              clinicStatus: 'active',
              localSubscription: null,
              localCustomer: null,
              end: new Date('2100-04-01T00:00:00Z'),
            },
            history: [
              { ...invoice, id: beta, status: 'paid', paidAt: new Date('2026-12-02T12:00:00Z') },
            ],
            open: [],
          },
    );
    readCentralBinding.mockImplementation(async (clinic) =>
      clinic === alfa
        ? null
        : {
            provider: 'abacatepay',
            account: 'conta_beta',
            environment: 'sandbox',
            customer: 'cust_beta',
            remoteSubscription: 'subs_beta_2',
            generation: current,
            notices: [
              {
                id: beta,
                generation: beta,
                fato: 'debito_estorno_confirmado',
                registradoEm: '2026-11-20T12:00:00Z',
                debitoCentavos: 6000,
              },
              {
                id: current,
                generation: current,
                fato: 'estorno_em_revisao',
                registradoEm: '2026-12-02T12:00:00Z',
                debitoCentavos: null,
              },
            ],
          },
    );
    readReceipts.mockResolvedValue(
      new Map([[beta, 'https://app.abacatepay.com/receipt/sintetico']]),
    );
    const detalhes = () => AssinaturaPage({ searchParams: Promise.resolve({ visao: 'detalhes' }) });
    requireClinicId.mockResolvedValue(alfa);
    render(await detalhes());
    expect(screen.getByText(/contrato asaas legado/i)).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Fatura em aberto' })).getByText(/139,72/),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Consultar gestão da assinatura' }).getAttribute('href'),
    ).toBe('/configuracoes/assinatura');
    expect(
      screen.queryByRole('region', { name: 'Histórico de ocorrências financeiras' }),
    ).toBeNull();
    expect(readReceipts).not.toHaveBeenCalled();
    cleanup();
    requireClinicId.mockResolvedValue(beta);
    render(await detalhes());
    const section = screen.getByRole('region', { name: 'Histórico de ocorrências financeiras' });
    expect(
      within(section).getByText(/débito de estorno confirmado.*60,00.*contratação anterior/i),
    ).toBeTruthy();
    const pending = within(section).getByText(/estorno em revisão.*contratação atual/i);
    expect(pending.textContent).not.toMatch(/R\$|60,00/);
    expect(within(section).getAllByText(/60,00/)).toHaveLength(1);
    expect(screen.getByText(/permite escrita clínica/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver comprovante' }).getAttribute('href')).toBe(
      'https://app.abacatepay.com/receipt/sintetico',
    );
    expect(readReceipts).toHaveBeenCalledWith(beta, [beta]);
    expect(screen.queryByRole('region', { name: 'Fatura em aberto' })).toBeNull();
    expect(screen.queryByText('Plano sintético Alfa')).toBeNull();
  });
  it.each([false, true])(
    'exibe a opção local ou o motivo conforme a confirmação do trial, pendente=%s',
    async (pendente) => {
      const id = '11111111-1111-4111-8111-111111111111';
      readCentralTenant.mockResolvedValue({
        history: [],
        open: [],
        contract: {
          id,
          provider: 'abacatepay',
          status: 'trial',
          clinicStatus: 'trial',
          priceId: id,
          plan: 'Avaliação sintética',
          amount: '197.00',
          currency: 'BRL',
          cycle: 'monthly',
          campaign: null,
          start: null,
          end: null,
          trialEnd: new Date('2026-03-01T03:00:00Z'),
          enforceTrial: true,
          graceEnd: null,
          cancelAtEnd: false,
          pendingKind: null,
          pendingAt: null,
          localSubscription: null,
          localCustomer: null,
        },
      });
      readCentralBinding.mockResolvedValue({
        provider: 'abacatepay',
        environment: 'sandbox',
        account: 'conta_sintetica',
        generation: id,
        customer: null,
        remoteSubscription: null,
        method: null,
        cancellationRequested: false,
        cancellationConfirmed: false,
        underReview: false,
        checkedNotice: false,
        notices: [],
      });
      getDeferredOverview.mockResolvedValue({
        paid: false,
        billingStatus: 'trial',
        amountMinor: 19700,
        checkoutAvailable: true,
        activationPending: pendente,
        trialEndsAt: '2026-03-01T03:00:00.000Z',
      });
      render(await AssinaturaPage({ searchParams: Promise.resolve({ visao: 'detalhes' }) }));
      const link = screen.queryByRole('link', { name: 'Consultar contratação pelo AbacatePay' });
      if (pendente) {
        expect(link).toBeNull();
        expect(screen.getByText(/aguarde a confirmação/i)).toBeTruthy();
      } else {
        expect(link?.getAttribute('href')).toBe('/configuracoes/assinatura');
      }
      expect(screen.queryAllByRole('button')).toHaveLength(0);
      expect(getPlanChangeOverview).not.toHaveBeenCalled();
    },
  );
});
