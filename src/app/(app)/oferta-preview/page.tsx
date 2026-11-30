import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PROPOSED_OFFER } from '@/contexts/billing/proposed-offer';

import { ProposalCalculator } from './proposal-calculator';

export const metadata: Metadata = {
  title: 'Prévia da proposta de preços',
  robots: { index: false, follow: false },
};

export default function OfertaPreviewPage() {
  if (process.env.VERCEL_ENV === 'production') notFound();

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-12 text-fg">
      <p className="text-sm font-semibold uppercase tracking-wide text-primary">Prévia comercial</p>
      <h1 className="font-display text-3xl font-semibold">Proposta de planos em validação</h1>
      <p className="text-fg-muted">
        Esta página permite revisar a tabela mensal. O cadastro permite escolher de um a cinco
        médicos, com até três acessos administrativos. O pagamento é feito após a avaliação
        gratuita, ou antes se a clínica optar por contratar. Os valores abaixo são simulações; a
        disponibilidade de novos checkouts depende da configuração da clínica.
      </p>
      <ProposalCalculator />
      <p className="text-fg-muted">
        Na proposta, o papel médico ocupa vaga médica mesmo antes de cadastrar CRM; titular ou
        gestor com CRM também ocupa vaga médica e, sem CRM, ocupa vaga de equipe. Recepção e
        financeiro são logins de equipe. Consultório inclui um médico e até{' '}
        {PROPOSED_OFFER.consultorioIncludedStaffLogins} logins de equipe. Clínica começa com dois
        médicos, inclui até {PROPOSED_OFFER.clinicaIncludedStaffLogins} logins de equipe e propõe R${' '}
        {PROPOSED_OFFER.additionalProfessionalMonthly}
        {'/mês por médico adicional, até cinco médicos no total.'} A quantidade inicial é escolhida
        no cadastro. Alterações posteriores seguem as condições da assinatura e do meio de
        pagamento.
      </p>
      <p className="text-fg-muted">
        A avaliação dura {PROPOSED_OFFER.proposedTrialDays} dias desde a criação da conta, sem
        reiniciar após a contratação. O pagamento confirmado remove as cotas temporárias da
        avaliação; os limites do plano e as permissões dos módulos continuam valendo.
      </p>
    </main>
  );
}
