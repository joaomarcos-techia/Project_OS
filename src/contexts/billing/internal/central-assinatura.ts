import 'server-only';

import { PERMISSIONS } from '@/lib/auth/permissions';
import { requireClinicId, requireUser } from '@/lib/auth/tenant-context';
import { getAbacatePayReceiptsForInvoices } from '@/lib/payments/abacatepay/receipt-history';
import { opaqueBillingId } from '@/lib/payments/saas/contracts';
import { isWriteBlocked } from '@/lib/tenant-access';
import { readCentralTenant } from './central-assinatura-store';
import { getDeferredSubscriptionOverview, readCentralBinding } from './deferred-checkout';
import { toCents } from './money';

type TenantFacts = NonNullable<Awaited<ReturnType<typeof readCentralTenant>>>;
type Contract = TenantFacts['contract'];
type Binding = NonNullable<Awaited<ReturnType<typeof readCentralBinding>>>;
type Deferred = Awaited<ReturnType<typeof getDeferredSubscriptionOverview>>;

type Reason =
  | 'vinculo_incompleto'
  | 'origem_divergente'
  | 'preco_indisponivel'
  | 'gestao_indisponivel'
  | 'revisao_financeira'
  | 'operacao_pendente'
  | 'capacidade_nao_comprovada'
  | 'obrigacao_nao_identificada';

export const rotulosAcoesCentral = {
  consultar_gestao: 'Consultar gestão da assinatura',
  consultar_planos_asaas: 'Consultar planos e ciclos no Asaas',
  consultar_cancelamento_asaas: 'Consultar cancelamento agendado no Asaas',
  consultar_reativacao_asaas: 'Consultar reativação no Asaas',
  consultar_checkout: 'Consultar contratação pelo AbacatePay',
  consultar_recontratacao: 'Consultar recontratação pelo AbacatePay',
  consultar_termino: 'Consultar término do período pago',
  consultar_plano_cartao: 'Consultar mudança de plano no próximo ciclo do cartão',
  consultar_troca_pix: 'Consultar substituição do plano com Pix Automático',
  trocar_cartao: 'Trocar cartão',
  regularizar_fatura: 'Pagar a fatura em aberto',
} as const;

export const motivosCentral = {
  vinculo_incompleto: 'Faltam dados para identificar a conta ou a assinatura de origem.',
  origem_divergente: 'Os registros da assinatura divergem. O suporte precisa conferir o vínculo.',
  preco_indisponivel: 'O preço histórico do contrato precisa de conferência.',
  gestao_indisponivel: 'A gestão desta conta está indisponível.',
  revisao_financeira: 'Há um registro financeiro em revisão.',
  operacao_pendente: 'Aguarde a confirmação da solicitação existente.',
  capacidade_nao_comprovada: 'Esta operação ainda não está disponível na Central.',
  obrigacao_nao_identificada: 'Nenhuma fatura foi identificada com segurança para esta operação.',
} satisfies Record<Reason, string>;

type ActionCode = keyof typeof rotulosAcoesCentral;
type QueryCode = Extract<ActionCode, `consultar_${string}`>;
type Action =
  | {
      codigo: QueryCode;
      elegivel: true;
      motivo: null;
      destino: '/configuracoes/assinatura';
      custo: { centavos: 0; moeda: 'BRL' };
      efeito: 'consulta';
      confirmacao: 'nenhuma';
    }
  | {
      codigo: ActionCode;
      elegivel: false;
      motivo: Reason;
      destino: null;
      custo: null;
      efeito: null;
      confirmacao: null;
    };

function consulta(codigo: QueryCode): Action {
  return {
    codigo,
    elegivel: true,
    motivo: null,
    destino: '/configuracoes/assinatura',
    custo: { centavos: 0, moeda: 'BRL' },
    efeito: 'consulta',
    confirmacao: 'nenhuma',
  };
}
function indisponivel(codigo: ActionCode, motivo: Reason): Action {
  return {
    codigo,
    elegivel: false,
    motivo,
    destino: null,
    custo: null,
    efeito: null,
    confirmacao: null,
  };
}

function motivoDoVinculo(s: Contract, b: Binding | null | undefined): Reason | null {
  if (!b) return 'vinculo_incompleto';
  if (s.provider !== b.provider) return 'origem_divergente';
  if (s.provider === 'asaas') {
    if (!s.localSubscription || !s.localCustomer || !b.remoteSubscription || !b.customer)
      return 'vinculo_incompleto';
    if (
      s.localSubscription !== b.remoteSubscription ||
      s.localCustomer !== b.customer ||
      b.generation !== s.id
    )
      return 'origem_divergente';
  } else {
    if (s.localSubscription) return 'origem_divergente';
    // Initial deferred trial is a bound local generation before a remote recurrence exists.
    if (
      !(s.status === 'trial' && s.enforceTrial && b.generation === s.id && !b.remoteSubscription) &&
      (!b.customer || !b.remoteSubscription)
    )
      return 'vinculo_incompleto';
  }
  return null;
}

function gestaoAbacate(s: Contract, b: Binding, d: Deferred, now: Date): Action {
  if (
    !d ||
    d.billingStatus !== s.status ||
    s.amount === null ||
    d.amountMinor !== toCents(s.amount)
  )
    return indisponivel('consultar_gestao', 'gestao_indisponivel');
  if (!d.paid && s.status === 'trial' && !b.remoteSubscription && !s.cancelAtEnd) {
    if (!s.trialEnd || d.trialEndsAt !== s.trialEnd.toISOString())
      return indisponivel('consultar_checkout', 'gestao_indisponivel');
    if (d.activationPending) return indisponivel('consultar_checkout', 'operacao_pendente');
    return d.checkoutAvailable
      ? consulta('consultar_checkout')
      : indisponivel('consultar_checkout', 'gestao_indisponivel');
  }
  if (!d.paid || !d.managementAvailable || d.contractId !== b.generation)
    return indisponivel('consultar_gestao', 'gestao_indisponivel');
  if (
    d.accessUntil !== (s.end?.toISOString() ?? null) ||
    (d.cancellationState === 'confirmed') !== b.cancellationConfirmed
  )
    return indisponivel('consultar_gestao', 'gestao_indisponivel');
  if (b.cancellationConfirmed && s.cancelAtEnd && s.end) {
    if (s.end > now) return consulta('consultar_termino');
    if (d.recontractPendingPlanId)
      return indisponivel('consultar_recontratacao', 'operacao_pendente');
    return d.canRecontract && d.checkoutAvailable && d.recontractOptions.length > 0
      ? consulta('consultar_recontratacao')
      : indisponivel('consultar_recontratacao', 'gestao_indisponivel');
  }
  if (b.cancellationRequested || d.planChanges?.pending || d.pixReplacement?.pending)
    return indisponivel('consultar_gestao', 'operacao_pendente');
  if (
    s.status === 'active' &&
    s.end &&
    s.end > now &&
    !s.cancelAtEnd &&
    d.planChanges?.options.length
  ) {
    if (b.method === 'CARD' && !d.planChanges.amountChangeBlocked)
      return consulta('consultar_plano_cartao');
    if (
      b.method === 'PIX' &&
      d.planChanges.amountChangeBlocked &&
      d.pixReplacement?.available &&
      d.checkoutAvailable
    )
      return consulta('consultar_troca_pix');
  }
  return consulta('consultar_gestao');
}

function gestaoAsaas(s: Contract, open: TenantFacts['open'], now: Date): Action {
  if (s.status === 'cancelled')
    return open.length
      ? indisponivel('consultar_reativacao_asaas', 'revisao_financeira')
      : consulta('consultar_reativacao_asaas');
  if (s.pendingKind === 'cancellation' && s.pendingAt && s.pendingAt > now)
    return consulta('consultar_cancelamento_asaas');
  if (s.pendingKind) return indisponivel('consultar_gestao', 'operacao_pendente');
  if (s.status === 'active' && s.end && s.end > now) return consulta('consultar_planos_asaas');
  return consulta('consultar_gestao');
}

function direitos(s: Contract, now: Date) {
  const trialEncerrado =
    s.enforceTrial && s.status === 'trial' && s.trialEnd !== null && s.trialEnd <= now;
  const periodoEncerrado =
    s.provider === 'abacatepay' &&
    (s.status === 'active' || s.status === 'past_due') &&
    s.end !== null &&
    s.end <= now &&
    (s.cancelAtEnd || (s.graceEnd ?? s.end) <= now);
  return {
    leitura: true,
    escritaClinica: !isWriteBlocked(s.clinicStatus) && !trialEncerrado && !periodoEncerrado,
  };
}

/** Server entry point. The caller can inject a clock but cannot supply a clinic or identity. */
export async function lerCentral(relogio: () => Date = () => new Date()) {
  const user = await requireUser();
  if (!user.permissions.includes(PERMISSIONS.MANAGE_SETTINGS))
    return { estado: 'sem_permissao' } as const;
  const clinicId = await requireClinicId();
  const facts = await readCentralTenant(clinicId);
  if (!facts) return { estado: 'sem_contrato' } as const;
  const { contract: s, open } = facts;
  const now = relogio();
  const binding = await readCentralBinding(clinicId, s.id);
  // Legacy provisioning recorded both Asaas references under tenant RLS, before private accounts existed.
  const legado =
    binding === null &&
    s.provider === 'asaas' &&
    opaqueBillingId.safeParse(s.localCustomer).success &&
    opaqueBillingId.safeParse(s.localSubscription).success;
  const motivo = legado ? null : motivoDoVinculo(s, binding);
  const origem = motivo === null ? binding : null;
  const asaas = legado || origem?.provider === 'asaas';
  const preco =
    s.currency === 'BRL' && s.amount !== null
      ? { centavos: toCents(s.amount), moeda: 'BRL' as const }
      : null;
  const overview =
    origem?.provider === 'abacatepay' ? await getDeferredSubscriptionOverview(clinicId) : null;
  const deferred =
    overview &&
    origem &&
    (overview.paid
      ? overview.contractId === origem.generation
      : s.status === 'trial' && origem.generation === s.id && !origem.remoteSubscription)
      ? overview
      : null;
  const paidIds = facts.history.filter((i) => i.status === 'paid').map((i) => i.id);
  const receipts =
    origem?.provider === 'abacatepay' && paidIds.length
      ? await getAbacatePayReceiptsForInvoices(clinicId, paidIds)
      : new Map<string, string>();
  const fatura = (i: TenantFacts['history'][number]) => ({
    // C13 persists invoice amounts in reais, independently of the current contract price.
    id: i.id,
    fato: i.status,
    valorCentavos: toCents(i.total),
    moeda: 'BRL' as const,
    vencimento: i.due,
    competencia: { inicio: i.start, fim: i.end },
    pagoEm: i.paidAt?.toISOString() ?? null,
    recibo: i.status === 'paid' ? (receipts.get(i.id) ?? null) : null,
  });
  const historico = facts.history.map(fatura);
  // AbacatePay can reuse a local subscription across generations. A public open invoice alone cannot select one.
  const obrigacao =
    asaas && s.status !== 'cancelled' && open.length === 1 && open[0] ? fatura(open[0]) : null;
  let gestao: Action;
  if (!origem && !legado) gestao = indisponivel('consultar_gestao', motivo ?? 'vinculo_incompleto');
  else if (!preco || preco.centavos === 0)
    gestao = indisponivel('consultar_gestao', 'preco_indisponivel');
  else if (origem?.underReview) gestao = indisponivel('consultar_gestao', 'revisao_financeira');
  else if (origem?.provider === 'abacatepay') gestao = gestaoAbacate(s, origem, deferred, now);
  else gestao = gestaoAsaas(s, open, now);
  return {
    estado: 'contrato' as const,
    origem: origem
      ? { provedor: origem.provider, ambiente: origem.environment, geracao: origem.generation }
      : legado
        ? { provedor: 'asaas' as const, ambiente: null, geracao: null }
        : null,
    motivoOrigem: motivo,
    contrato: {
      plano: s.plan,
      precoId: s.priceId,
      preco,
      ciclo: s.cycle,
      campanha: s.campaign,
      // The locked price contains the campaign amount. No contracted percentage or quota snapshot is stored here.
      descontoPercentual: null,
      cotasHistoricas: null,
      status: s.status,
    },
    periodo: {
      inicio: s.start?.toISOString() ?? null,
      fim: s.end?.toISOString() ?? null,
      fimAvaliacao: s.trialEnd?.toISOString() ?? null,
    },
    renovacao: {
      cancelamentoConfirmado:
        origem?.provider === 'abacatepay' ? origem.cancellationConfirmed : null,
      proximaCobranca: null,
    },
    direitos: direitos(s, now),
    obrigacao,
    notificacaoFinanceiraConferida: origem?.checkedNotice === true,
    ocorrenciasFinanceiras:
      origem?.provider === 'abacatepay'
        ? origem.notices.map((n) => ({
            id: n.id,
            fato: n.fato,
            registradoEm: n.registradoEm,
            geracao:
              n.generation === origem.generation ? ('atual' as const) : ('anterior' as const),
            debitoCentavos: n.debitoCentavos,
          }))
        : [],
    meio: origem?.method === 'CARD' || origem?.method === 'PIX' ? origem.method : null,
    operacaoPendente: origem?.underReview
      ? 'revisao_financeira'
      : asaas
        ? s.pendingKind
        : origem?.cancellationRequested && !origem.cancellationConfirmed
          ? 'cancellation'
          : deferred?.activationPending
            ? 'ativacao'
            : deferred?.planChanges?.pending
              ? 'change_plan'
              : deferred?.pixReplacement?.pending
                ? 'troca_pix'
                : deferred?.recontractPendingPlanId
                  ? 'recontratacao'
                  : null,
    acoes: [
      gestao,
      indisponivel('trocar_cartao', 'capacidade_nao_comprovada'),
      indisponivel(
        'regularizar_fatura',
        obrigacao ? 'capacidade_nao_comprovada' : 'obrigacao_nao_identificada',
      ),
    ],
    historico,
  };
}
