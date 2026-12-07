import Link from 'next/link';

import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { requireClinicId, requireUser } from '@/lib/auth/tenant-context';
import { getPlanChangeOverview, PlanChangeError } from '@/contexts/billing/internal/plan-changes';
import { getDeferredSubscriptionOverview } from '@/contexts/billing/internal/deferred-checkout';
import { getSubscriptionInvoiceHistory } from '@/contexts/billing/internal/subscription-invoice-history';

import { PlanChangeForm } from './plan-change-form';
import { DeferredSubscription } from './deferred-subscription';
import { DetalhesAssinatura } from './detalhes-assinatura';

export const dynamic = 'force-dynamic';

const crumbs = [{ label: 'Configurações', href: '/configuracoes' }, { label: 'Assinatura' }];
const verDetalhes = (
  <Link
    prefetch={false}
    className="text-sm text-primary underline underline-offset-2"
    href="/configuracoes/assinatura?visao=detalhes"
  >
    Ver detalhes da assinatura
  </Link>
);

export default async function AssinaturaPage({
  searchParams,
}: {
  searchParams?: Promise<{ visao?: string | string[] }>;
} = {}) {
  if ((await searchParams)?.visao === 'detalhes') return DetalhesAssinatura();
  const user = await requireUser();
  // O menu de configurações pode ser alcançado por perfis sem esta permissão.
  // Negativa de RBAC é estado esperado de UI, não exceção de servidor/Sentry.
  if (!user.permissions.includes(PERMISSIONS.MANAGE_SETTINGS)) {
    return (
      <>
        <PageHeader
          crumbs={crumbs}
          title="Assinatura"
          description="Compare planos, acompanhe limites e altere sua assinatura com segurança."
        />
        <Alert variant="warning" title="Sem acesso">
          Seu perfil não tem permissão para gerenciar a assinatura da clínica.
        </Alert>
      </>
    );
  }
  const clinicId = await requireClinicId();
  const deferred = await getDeferredSubscriptionOverview(clinicId);
  if (deferred) {
    const invoiceHistory = deferred.paid ? await getSubscriptionInvoiceHistory(clinicId) : [];
    return (
      <>
        <PageHeader
          crumbs={crumbs}
          title="Assinatura"
          description="Acompanhe sua avaliação e a contratação do plano."
          actions={verDetalhes}
        />
        <DeferredSubscription {...deferred} />
        {deferred.paid ? (
          <section className="mt-8 space-y-3" aria-labelledby="subscription-invoices-title">
            <h2 id="subscription-invoices-title" className="text-lg font-semibold">
              Histórico de mensalidades
            </h2>
            {invoiceHistory.length === 0 ? (
              <p className="text-sm text-fg-muted">
                Nenhuma mensalidade registrada nesta assinatura.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {invoiceHistory.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <span>
                      Vencimento{' '}
                      {new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(
                        new Date(`${invoice.dueDate}T12:00:00Z`),
                      )}
                    </span>
                    <span>
                      {new Intl.NumberFormat('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      }).format(Number(invoice.totalAmount))}
                    </span>
                    <span>
                      {invoice.status === 'paid'
                        ? 'Pago'
                        : invoice.status === 'open'
                          ? 'Em aberto'
                          : invoice.status === 'overdue'
                            ? 'Vencido'
                            : invoice.status === 'cancelled'
                              ? 'Cancelado'
                              : 'Parcial'}
                    </span>
                    {invoice.status === 'paid' ? (
                      invoice.receiptUrl ? (
                        <a
                          href={invoice.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline underline-offset-2"
                        >
                          Ver comprovante
                        </a>
                      ) : (
                        <span className="text-fg-muted">
                          Comprovante não disponível para este pagamento.
                        </span>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-fg-muted">
              Esta lista mostra os registros financeiros do Qoro. Os comprovantes são fornecidos
              pela AbacatePay quando vinculados ao pagamento confirmado.
            </p>
          </section>
        ) : null}
      </>
    );
  }
  let overview;
  try {
    overview = await getPlanChangeOverview(clinicId);
  } catch (error) {
    if (error instanceof PlanChangeError && error.code === 'provider_operation_unavailable') {
      return (
        <>
          <PageHeader
            crumbs={crumbs}
            title="Assinatura"
            description="Acompanhe o plano da sua clínica."
            actions={verDetalhes}
          />
          <Alert variant="warning" title="Gestão da assinatura temporariamente indisponível">
            Não foi possível carregar a integração desta assinatura. Tente novamente em instantes ou
            entre em contato com o suporte. Nenhuma alteração de plano foi realizada.
          </Alert>
        </>
      );
    }
    if (!(error instanceof PlanChangeError) || error.code !== 'subscription_not_found') throw error;
    return (
      <>
        <PageHeader
          crumbs={crumbs}
          title="Assinatura"
          description="Compare planos, acompanhe limites e altere sua assinatura com segurança."
        />
        <EmptyState
          title="Assinatura em configuração"
          description="Esta clínica ainda não possui uma assinatura provisionada. Alterações de plano ficam indisponíveis até a conclusão do provisionamento."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title="Assinatura"
        description="Compare planos, acompanhe limites e altere sua assinatura com segurança."
        actions={verDetalhes}
      />
      <PlanChangeForm {...overview} />
    </>
  );
}
