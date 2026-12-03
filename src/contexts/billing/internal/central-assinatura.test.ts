import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as Store from './central-assinatura-store';
import type { getDeferredSubscriptionOverview, readCentralBinding } from './deferred-checkout';
import { lerCentral } from './central-assinatura';

const { user, clinic, tenant, binding, overview, receipts } = vi.hoisted(() => ({
  user: vi.fn(),
  clinic: vi.fn(),
  tenant: vi.fn<typeof Store.readCentralTenant>(),
  binding: vi.fn<typeof readCentralBinding>(),
  overview: vi.fn<typeof getDeferredSubscriptionOverview>(),
  receipts: vi.fn(),
}));
vi.mock('@/lib/auth/tenant-context', () => ({ requireUser: user, requireClinicId: clinic }));
vi.mock('./central-assinatura-store', () => ({ readCentralTenant: tenant }));
vi.mock('./deferred-checkout', () => ({
  getDeferredSubscriptionOverview: overview,
  readCentralBinding: binding,
}));
vi.mock('@/lib/payments/abacatepay/receipt-history', () => ({
  getAbacatePayReceiptsForInvoices: receipts,
}));

const alfa = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const beta = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id = '11111111-1111-4111-8111-111111111111';
const generation = '22222222-2222-4222-8222-222222222222';
const fim = new Date('2026-03-01T03:00:00.000Z');
const agora = () => new Date('2026-02-28T12:00:00.000Z');
type Facts = NonNullable<Awaited<ReturnType<typeof Store.readCentralTenant>>>;
type Binding = NonNullable<Awaited<ReturnType<typeof readCentralBinding>>>;
type Deferred = NonNullable<Awaited<ReturnType<typeof getDeferredSubscriptionOverview>>>;
const contrato: Facts['contract'] = {
  id,
  provider: 'asaas',
  localCustomer: 'cus_sintetico',
  localSubscription: 'sub_sintetica',
  status: 'active',
  clinicStatus: 'active',
  plan: 'Plano histórico sintético',
  priceId: id,
  amount: '129.17',
  currency: 'BRL',
  cycle: 'annual',
  campaign: 'fundador_sintetico',
  start: new Date('2025-03-01T03:00:00Z'),
  end: fim,
  trialEnd: null,
  enforceTrial: false,
  graceEnd: null,
  cancelAtEnd: false,
  pendingKind: null,
  pendingAt: null,
};
const asaas: Binding = {
  provider: 'asaas',
  environment: 'sandbox',
  account: 'loja_sintetica',
  customer: 'cus_sintetico',
  remoteSubscription: 'sub_sintetica',
  generation: id,
  method: null,
  cancellationRequested: false,
  cancellationConfirmed: false,
  underReview: false,
  checkedNotice: false,
  notices: [],
};
const abacate: Binding = {
  ...asaas,
  provider: 'abacatepay',
  customer: 'cust_sintetico',
  remoteSubscription: 'subs_sintetica',
  method: 'CARD',
};
const mensalidade: Facts['history'][number] = {
  id,
  total: '129.17',
  status: 'paid',
  due: '2026-02-28',
  start: '2026-02-01',
  end: '2026-02-28',
  paidAt: agora(),
};
const plano = {
  id: generation,
  name: 'Plano fictício',
  code: 'clinica_2026_2',
  amountMinor: 19700,
} satisfies Deferred['recontractOptions'][number];
const gestao: Deferred = {
  planName: 'Plano histórico sintético',
  amountMinor: 12917,
  trialEndsAt: fim.toISOString(),
  trialActive: false,
  paid: true,
  billingStatus: 'active',
  paidPeriodActive: true,
  activationPending: false,
  checkoutAvailable: true,
  planChanges: { options: [plano], amountChangeBlocked: false, pending: null },
  pixReplacement: null,
  recontractOptions: [],
  recontractPendingPlanId: null,
  managementAvailable: true,
  contractId: id,
  accessUntil: fim.toISOString(),
  cancellationState: 'none',
  canRecontract: false,
};
function fatos(
  changes: Partial<Facts['contract']> = {},
  open: Facts['open'] = [],
  history: Facts['history'] = [],
) {
  tenant.mockResolvedValue({ contract: { ...contrato, ...changes }, history, open });
}
function abacatePago(changes: Partial<Binding> = {}, d: Partial<Deferred> = {}) {
  fatos({ provider: 'abacatepay', localSubscription: null, localCustomer: null, cycle: 'monthly' });
  binding.mockResolvedValue({ ...abacate, ...changes });
  overview.mockResolvedValue({ ...gestao, ...d });
}
async function ler(relogio = agora) {
  const leitura = await lerCentral(relogio);
  if (leitura.estado !== 'contrato') throw new Error('A fixture deveria conter um contrato.');
  return leitura;
}
beforeEach(() => {
  vi.resetAllMocks();
  user.mockResolvedValue({ permissions: ['manage:settings'] });
  clinic.mockResolvedValue(alfa);
  fatos();
  binding.mockResolvedValue(asaas);
  receipts.mockResolvedValue(new Map());
});

describe('lerCentral com fatos sintéticos e relógio fixo', () => {
  it('nega antes de resolver a clínica ou ler fatos privados e propaga uma sessão revogada', async () => {
    user.mockResolvedValue({ permissions: [] });
    expect(await lerCentral(agora)).toEqual({ estado: 'sem_permissao' });
    user.mockRejectedValue(new Error('sessão revogada'));
    await expect(lerCentral(agora)).rejects.toThrow('sessão revogada');
    expect(clinic).not.toHaveBeenCalled();
    expect(tenant).not.toHaveBeenCalled();
    expect(binding).not.toHaveBeenCalled();
  });
  it('usa somente a clínica efetiva da sessão, inclusive quando ela não tem contrato', async () => {
    clinic.mockResolvedValue(beta);
    tenant.mockResolvedValue(null);
    expect(await lerCentral(agora)).toEqual({ estado: 'sem_contrato' });
    expect(tenant).toHaveBeenCalledWith(beta);
    expect(binding).not.toHaveBeenCalled();
    expect(receipts).not.toHaveBeenCalled();
  });
  it('A1 preserva preço, ciclo e campanha fixados, e não inventa o próximo vencimento', async () => {
    const r = await ler();
    expect(r.contrato).toMatchObject({
      preco: { centavos: 12917, moeda: 'BRL' },
      ciclo: 'annual',
      campanha: 'fundador_sintetico',
    });
    expect(r.origem).toEqual({ provedor: 'asaas', ambiente: 'sandbox', geracao: id });
    expect(r.acoes[0]).toMatchObject({
      codigo: 'consultar_planos_asaas',
      elegivel: true,
      efeito: 'consulta',
    });
    expect(r.renovacao.proximaCobranca).toBeNull();
    expect(overview).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toContain('cus_sintetico');
    expect(binding).toHaveBeenCalledWith(alfa, id);
  });
  it('A2 mantém a leitura, distingue parcial de saldo e não cria pagamento para a fatura', async () => {
    const parcial = { ...mensalidade, status: 'partial' as const, paidAt: null };
    fatos({ status: 'past_due', clinicStatus: 'suspended_readonly' }, [parcial]);
    const r = await ler();
    expect(r.direitos).toEqual({ leitura: true, escritaClinica: false });
    expect(r.obrigacao).toMatchObject({
      fato: 'partial',
      valorCentavos: 12917,
      vencimento: '2026-02-28',
      pagoEm: null,
    });
    expect(r.acoes).toContainEqual(
      expect.objectContaining({ codigo: 'regularizar_fatura', elegivel: false, destino: null }),
    );
    fatos({}, [parcial, { ...parcial, id: generation }]);
    expect((await ler()).obrigacao).toBeNull();
  });
  it('A3 usa o instante agendado para consultar o cancelamento reversível', async () => {
    fatos({ pendingKind: 'cancellation', pendingAt: fim });
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_cancelamento_asaas');
    expect((await ler(() => fim)).acoes[0]?.elegivel).toBe(false);
  });
  it.each(['A4', 'A5'])(
    '%s mostra a consulta da reativação sem cobrar dívida apagada nem alterar a escrita',
    async () => {
      fatos({ status: 'cancelled', clinicStatus: 'cancelled' });
      const r = await ler();
      expect(r.acoes[0]?.codigo).toBe('consultar_reativacao_asaas');
      expect(r.obrigacao).toBeNull();
      expect(r.direitos.escritaClinica).toBe(false);
    },
  );
  it('A6 exige revisão quando uma obrigação antiga sobreviveu ao cancelamento', async () => {
    fatos({ status: 'cancelled', clinicStatus: 'cancelled' }, [
      { ...mensalidade, status: 'overdue', paidAt: null },
    ]);
    const r = await ler();
    expect(r.acoes[0]).toMatchObject({ elegivel: false, motivo: 'revisao_financeira' });
    expect(r.obrigacao).toBeNull();
  });
  it.each([
    [undefined, 'vinculo_incompleto'],
    [{ ...asaas, customer: 'outro' }, 'origem_divergente'],
    [{ ...asaas, generation }, 'origem_divergente'],
    [abacate, 'origem_divergente'],
  ] as const)(
    'A7 não usa outro provedor ou conta para reconstruir o vínculo',
    async (b, motivo) => {
      binding.mockResolvedValue(b);
      const r = await ler();
      expect(r.origem).toBeNull();
      expect(r.acoes.every((a) => !a.elegivel)).toBe(true);
      expect(r.motivoOrigem).toBe(motivo);
      expect(r.direitos.escritaClinica).toBe(true);
      expect(overview).not.toHaveBeenCalled();
    },
  );
  it('A7 não busca preço de catálogo para substituir um preço ausente', async () => {
    fatos({ amount: null });
    const r = await ler();
    expect(r.contrato.preco).toBeNull();
    expect(r.acoes[0]?.motivo).toBe('preco_indisponivel');
  });
  it.each([
    ['active', 'consultar_planos_asaas'],
    ['past_due', 'consultar_gestao'],
    ['cancelled', 'consultar_reativacao_asaas'],
  ] as const)(
    'preserva a consulta local do Asaas legado em %s e a obrigação única fora do histórico',
    async (status, codigo) => {
      const unpaid = { ...mensalidade, status: 'overdue' as const, paidAt: null, id: generation };
      fatos({ status }, status === 'past_due' ? [unpaid] : [], Array(12).fill(mensalidade));
      binding.mockResolvedValue(null);
      const r = await ler();
      expect(r.origem).toEqual({ provedor: 'asaas', ambiente: null, geracao: null });
      expect(r.acoes[0]).toMatchObject({
        codigo,
        elegivel: true,
        destino: '/configuracoes/assinatura',
      });
      expect(r.obrigacao?.id ?? null).toBe(status === 'past_due' ? generation : null);
      expect(
        r.acoes
          .filter((a) => a.codigo === 'trocar_cartao' || a.codigo === 'regularizar_fatura')
          .every((a) => !a.elegivel),
      ).toBe(true);
      expect(overview).not.toHaveBeenCalled();
    },
  );
  it('legado sem cliente válido e registro privado divergente não autorizam atalho nem obrigação', async () => {
    const unpaid = { ...mensalidade, status: 'overdue' as const, paidAt: null };
    binding.mockResolvedValue(null);
    fatos({ localCustomer: ' ' }, [unpaid]);
    expect(await ler()).toMatchObject({
      origem: null,
      motivoOrigem: 'vinculo_incompleto',
      obrigacao: null,
    });
    fatos({}, [unpaid]);
    binding.mockResolvedValue({ ...asaas, remoteSubscription: 'sub_outra' });
    const r = await ler();
    expect(r).toMatchObject({ origem: null, motivoOrigem: 'origem_divergente', obrigacao: null });
    expect(r.acoes.every((a) => !a.elegivel)).toBe(true);
  });
  it('trata cancelamento agendado, sobra e múltiplas faturas no legado sem vínculo', async () => {
    const unpaid = { ...mensalidade, status: 'overdue' as const, paidAt: null };
    binding.mockResolvedValue(null);
    fatos({ pendingKind: 'cancellation', pendingAt: fim });
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_cancelamento_asaas');
    fatos({ status: 'cancelled' }, [unpaid]);
    expect((await ler()).acoes[0]?.motivo).toBe('revisao_financeira');
    fatos({ status: 'past_due' }, [unpaid, { ...unpaid, id: generation }]);
    expect((await ler()).obrigacao).toBeNull();
  });
  it('atribui notificações anteriores à geração de origem sem afetar direito, obrigação ou fatura', async () => {
    abacatePago(
      {
        generation,
        notices: [
          {
            id: beta,
            generation: id,
            registradoEm: agora().toISOString(),
            fato: 'aviso_disputa',
            debitoCentavos: null,
          },
        ],
      },
      { contractId: generation },
    );
    fatos({ provider: 'abacatepay', localSubscription: null }, [], [mensalidade]);
    const r = await ler();
    expect(r.ocorrenciasFinanceiras[0]).toMatchObject({
      fato: 'aviso_disputa',
      geracao: 'anterior',
      debitoCentavos: null,
    });
    expect(r.historico[0]?.fato).toBe('paid');
    expect(r.direitos.escritaClinica).toBe(true);
    expect(r.obrigacao).toBeNull();
    expect(r.operacaoPendente).toBeNull();
  });
  it('B1 aceita a geração inicial sem recorrência e encerra o trial no instante exato', async () => {
    abacatePago(
      { customer: null, remoteSubscription: null },
      { paid: false, billingStatus: 'trial', contractId: null },
    );
    fatos({
      provider: 'abacatepay',
      localSubscription: null,
      status: 'trial',
      enforceTrial: true,
      trialEnd: fim,
    });
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_checkout');
    const fimTrial = await ler(() => fim);
    expect(fimTrial.direitos.escritaClinica).toBe(false);
    expect(fimTrial.acoes[0]?.elegivel).toBe(true);
    overview.mockResolvedValue({
      ...gestao,
      paid: false,
      billingStatus: 'trial',
      activationPending: true,
    });
    expect((await ler()).acoes[0]?.motivo).toBe('operacao_pendente');
  });
  it('B2 e B3 distinguem o último milissegundo pago da recontratação', async () => {
    abacatePago(
      { cancellationRequested: true, cancellationConfirmed: true },
      { cancellationState: 'confirmed', canRecontract: true, recontractOptions: [plano] },
    );
    fatos({ provider: 'abacatepay', localSubscription: null, cancelAtEnd: true });
    const antes = await ler(() => new Date(fim.getTime() - 1));
    expect(antes.acoes[0]?.codigo).toBe('consultar_termino');
    expect(antes.direitos.escritaClinica).toBe(true);
    const depois = await ler(() => fim);
    expect(depois.acoes[0]?.codigo).toBe('consultar_recontratacao');
    expect(depois.direitos.escritaClinica).toBe(false);
  });
  it('B4 distingue cartão, substituição assistida Pix e meio desconhecido', async () => {
    abacatePago();
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_plano_cartao');
    abacatePago(
      { method: 'PIX' },
      {
        planChanges: { options: [plano], pending: null, amountChangeBlocked: true },
        pixReplacement: { available: true, pending: null },
      },
    );
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_troca_pix');
    abacatePago({ method: null });
    expect((await ler()).meio).toBeNull();
    expect((await ler()).acoes[0]?.codigo).toBe('consultar_gestao');
  });
  it('B5 mantém direitos e histórico, expõe recibos apenas de faturas pagas da clínica', async () => {
    abacatePago({ underReview: true });
    const unpaid = { ...mensalidade, id: generation, status: 'open' as const, paidAt: null };
    fatos({ provider: 'abacatepay', localSubscription: null }, [unpaid], [mensalidade, unpaid]);
    const link = 'https://app.abacatepay.com/receipt/sintetico';
    receipts.mockResolvedValue(
      new Map([
        [id, link],
        [generation, link],
      ]),
    );
    const r = await ler();
    expect(r.operacaoPendente).toBe('revisao_financeira');
    expect(r.direitos.escritaClinica).toBe(true);
    expect(r.obrigacao).toBeNull();
    expect(receipts).toHaveBeenCalledWith(alfa, [id]);
    expect(r.historico.map((i) => i.recibo)).toEqual([link, null]);
  });
  it('conserva conta histórica desarmada e recusa gestão de outra geração', async () => {
    abacatePago({ generation });
    expect((await ler()).acoes[0]?.motivo).toBe('gestao_indisponivel');
    overview.mockResolvedValue(null);
    const r = await ler();
    expect(r.origem).toMatchObject({ provedor: 'abacatepay', geracao: generation });
    expect(r.acoes.every((a) => !a.elegivel)).toBe(true);
  });
  it('distingue uma notificação conferida de uma operação pendente e preserva o período pago', async () => {
    abacatePago({ checkedNotice: true });
    const r = await ler();
    expect(r.notificacaoFinanceiraConferida).toBe(true);
    expect(r.operacaoPendente).toBeNull();
    expect(r.direitos.escritaClinica).toBe(true);
    expect(r.periodo.fim).toBe(fim.toISOString());
  });
  it('exige nova leitura se o período mudou e identifica uma recontratação já pendente', async () => {
    abacatePago({}, { accessUntil: '2026-04-01T03:00:00.000Z' });
    expect((await ler()).acoes[0]?.motivo).toBe('gestao_indisponivel');
    abacatePago(
      { cancellationRequested: true, cancellationConfirmed: true },
      {
        cancellationState: 'confirmed',
        canRecontract: true,
        recontractOptions: [plano],
        recontractPendingPlanId: plano.id,
      },
    );
    fatos({ provider: 'abacatepay', localSubscription: null, cancelAtEnd: true });
    expect((await ler(() => fim)).acoes[0]?.motivo).toBe('operacao_pendente');
  });
  it('propaga falha inesperada de leitura, sem tentar outra origem', async () => {
    binding.mockRejectedValue(new Error('falha de leitura'));
    await expect(ler()).rejects.toThrow('falha de leitura');
    expect(overview).not.toHaveBeenCalled();
  });
  it('recusa uma mudança de preço entre as leituras locais sem mudar o preço contratado da projeção', async () => {
    abacatePago({}, { amountMinor: 98000 });
    const r = await ler();
    expect(r.acoes[0]?.motivo).toBe('gestao_indisponivel');
    expect(r.contrato.preco?.centavos).toBe(12917);
  });
});
