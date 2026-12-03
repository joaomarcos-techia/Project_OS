import Link from 'next/link';

import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/page-header';
import {
  lerCentral,
  motivosCentral,
  rotulosAcoesCentral,
} from '@/contexts/billing/internal/central-assinatura';

const crumbs = [
  { label: 'Configurações', href: '/configuracoes' },
  { label: 'Assinatura', href: '/configuracoes/assinatura' },
  { label: 'Detalhes' },
];
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const instante = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const data = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });
const situacao = {
  open: 'Em aberto',
  partial: 'Parcial',
  paid: 'Paga',
  overdue: 'Vencida',
  cancelled: 'Cancelada',
};
const statusContrato = {
  active: 'Ativo',
  past_due: 'Em atraso',
  cancelled: 'Cancelado',
  trial: 'Em avaliação',
};
const rotulosOcorrencia = {
  aviso_disputa: 'Notificação de disputa conferida',
  aviso_perda_disputa: 'Notificação de perda em disputa conferida',
  aviso_falha: 'Notificação de falha de pagamento conferida',
  aviso_estorno: 'Notificação de estorno conferida · identificação do lançamento em revisão',
  estorno_em_revisao:
    'Notificações de estorno em revisão · lançamentos ou valores pendentes de conciliação',
  reversao_em_revisao: 'Notificações de reversão em revisão · lançamentos pendentes de conciliação',
  reversao_observada: 'Reversão observada no extrato',
  debito_estorno_confirmado: 'Débito de estorno confirmado',
};

export async function DetalhesAssinatura() {
  const central = await lerCentral();
  const header = <PageHeader crumbs={crumbs} title="Detalhes da assinatura" />;
  if (central.estado === 'sem_permissao')
    return (
      <>
        {header}
        <Alert variant="warning" title="Sem acesso">
          Seu perfil não tem permissão para consultar a assinatura da clínica.
        </Alert>
      </>
    );
  if (central.estado === 'sem_contrato')
    return (
      <>
        {header}
        <p>Nenhuma assinatura registrada para esta clínica.</p>
      </>
    );
  const { contrato, origem, periodo, obrigacao } = central;
  return (
    <>
      {header}
      <div className="space-y-6">
        <section aria-label="Condições do contrato" className="space-y-2">
          <h2 className="text-lg font-semibold">{contrato.plano}</h2>
          <p>
            {statusContrato[contrato.status]} ·{' '}
            {origem ? (origem.provedor === 'asaas' ? 'Asaas' : 'AbacatePay') : 'Origem em revisão'}
          </p>
          {central.motivoOrigem && (
            <Alert variant="warning">{motivosCentral[central.motivoOrigem]}</Alert>
          )}
          {origem?.provedor === 'asaas' && origem.ambiente === null && (
            <p>Contrato Asaas legado. A conta e o ambiente do provedor não estão identificados.</p>
          )}
          <p>
            {contrato.preco
              ? brl.format(contrato.preco.centavos / 100)
              : 'Preço contratado indisponível'}
            {contrato.ciclo === 'annual'
              ? ' por ano'
              : contrato.ciclo === 'monthly'
                ? ' por mês'
                : ''}
            {contrato.campanha ? ` · Campanha ${contrato.campanha}` : ''}
          </p>
          {contrato.cotasHistoricas === null && (
            <p>As cotas históricas do contrato estão indisponíveis.</p>
          )}
          {periodo.inicio && periodo.fim ? (
            <p>
              Período registrado de {instante.format(new Date(periodo.inicio))} a{' '}
              {instante.format(new Date(periodo.fim))} (Brasília).
            </p>
          ) : (
            periodo.fim && (
              <p>
                Fim do período registrado em {instante.format(new Date(periodo.fim))} (Brasília).
              </p>
            )
          )}
          {contrato.status === 'trial' && periodo.fimAvaliacao && (
            <p>Fim da avaliação em {instante.format(new Date(periodo.fimAvaliacao))} (Brasília).</p>
          )}
          {central.renovacao.cancelamentoConfirmado && (
            <p>O provedor confirmou o cancelamento da renovação.</p>
          )}
          {central.operacaoPendente && <p>Há uma solicitação da assinatura em acompanhamento.</p>}
          {central.notificacaoFinanceiraConferida &&
            !central.ocorrenciasFinanceiras.some((n) => n.geracao === 'atual') && (
              <p>
                O histórico registra uma notificação financeira conferida para esta contratação.
              </p>
            )}
          {central.meio && (
            <p>
              Meio registrado na contratação:{' '}
              {central.meio === 'CARD' ? 'Cartão' : 'Pix Automático'}.
            </p>
          )}
          <p>
            {central.direitos.escritaClinica
              ? 'A assinatura permite escrita clínica, conforme as permissões do perfil.'
              : 'A assinatura permite somente leitura clínica.'}
          </p>
        </section>
        {central.ocorrenciasFinanceiras.length > 0 && (
          <section aria-label="Histórico de ocorrências financeiras">
            <h2 className="text-lg font-semibold">Histórico de ocorrências financeiras</h2>
            <ul>
              {central.ocorrenciasFinanceiras.map((n) => (
                <li key={n.id}>
                  {rotulosOcorrencia[n.fato]}
                  {n.debitoCentavos !== null && ` · ${brl.format(n.debitoCentavos / 100)}`}
                  {' · '}
                  {n.geracao === 'atual' ? 'Contratação atual' : 'Contratação anterior'}
                  {' · Registro em '}
                  {instante.format(new Date(n.registradoEm))} (Brasília)
                </li>
              ))}
            </ul>
          </section>
        )}
        {obrigacao && (
          <section aria-label="Fatura em aberto">
            <h2 className="text-lg font-semibold">Fatura em aberto</h2>
            <p>
              {situacao[obrigacao.fato]} · Vencimento{' '}
              {data.format(new Date(obrigacao.vencimento + 'T12:00:00Z'))}
              {' · Valor faturado '}
              {brl.format(obrigacao.valorCentavos / 100)}
            </p>
          </section>
        )}
        <section aria-label="Opções da assinatura" className="space-y-2">
          <h2 className="text-lg font-semibold">Opções da assinatura</h2>
          <ul className="space-y-2">
            {central.acoes.map((acao) => (
              <li key={acao.codigo}>
                {acao.elegivel ? (
                  <Link href={acao.destino} className="text-primary underline underline-offset-2">
                    {rotulosAcoesCentral[acao.codigo]}
                  </Link>
                ) : (
                  <>
                    {rotulosAcoesCentral[acao.codigo]} · {motivosCentral[acao.motivo]}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section aria-label="Histórico de faturas" className="space-y-2">
          <h2 className="text-lg font-semibold">Histórico de faturas</h2>
          {central.historico.length ? (
            <ul className="divide-y divide-border">
              {central.historico.map((i) => (
                <li key={i.id} className="space-y-1 py-2">
                  <p>
                    {situacao[i.fato]} · Vencimento{' '}
                    {data.format(new Date(i.vencimento + 'T12:00:00Z'))}
                    {' · '}
                    {brl.format(i.valorCentavos / 100)}
                  </p>
                  {i.competencia.inicio && i.competencia.fim && (
                    <p>
                      Competência de {data.format(new Date(i.competencia.inicio + 'T12:00:00Z'))} a{' '}
                      {data.format(new Date(i.competencia.fim + 'T12:00:00Z'))}.
                    </p>
                  )}
                  {i.pagoEm && (
                    <p>Pagamento registrado em {instante.format(new Date(i.pagoEm))} (Brasília).</p>
                  )}
                  {i.recibo && (
                    <a
                      className="text-primary underline"
                      href={i.recibo}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver comprovante
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nenhuma fatura registrada.</p>
          )}
        </section>
      </div>
    </>
  );
}
