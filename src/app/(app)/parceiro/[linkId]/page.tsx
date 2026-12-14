import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { readMonthFinance } from '@/contexts/identity/internal/partner-portal';
import { PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';
import { runInPartnerScope } from '@/lib/db/partner-scope';

import { accessLabel, requirePartnerPortal } from '../_lib/access';

export const metadata: Metadata = {
  title: 'Área do parceiro',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * A clínica escolhida vem da URL e é conferida contra os vínculos da sessão a cada pedido: id de
 * outra pessoa, revogado ou inventado responde como página inexistente.
 */
export default async function PartnerClinicPage({
  params,
}: {
  params: Promise<{ linkId: string }>;
}) {
  return runInPartnerScope(() => renderPartnerClinic(params));
}

async function renderPartnerClinic(params: Promise<{ linkId: string }>) {
  const [{ linkId }, portal] = await Promise.all([params, requirePartnerPortal()]);
  const { links, session } = portal;
  const current = links.find((link) => link.id === linkId);
  if (!current) notFound();
  // C10: resumo financeiro do mês só para o contador com acesso ativo, pela conexão da própria conta.
  // O banco reconfere vínculo, capacidade, segundo fator e flag; recusa ou falta de conexão = sem painel.
  const finance =
    session && current.kind === 'contabil' && current.status === 'ativo'
      ? await readMonthFinance(session, current.id)
      : null;
  const others = links.filter((link) => link.id !== current.id);

  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro
          title={current.clinicName}
          lead={`${PARTNER_KIND_LABEL[current.kind]} · ${accessLabel(current.status)}. ${finance ? 'Resumo do mês corrente.' : 'As ferramentas desta clínica ainda estão em preparação.'}`}
        />
        <div className={loginFrame.form}>
          {finance ? (
            <section aria-label="Resumo financeiro do mês">
              <dl className="grid grid-cols-2 gap-2">
                <div>
                  <dt className="text-(length:--fs-body-sm) text-fg-muted">Lançamentos do mês</dt>
                  <dd>{finance.lancamentos}</dd>
                </div>
                <div>
                  <dt className="text-(length:--fs-body-sm) text-fg-muted">Pagamentos</dt>
                  <dd>{finance.pagamentos}</dd>
                </div>
                <div>
                  <dt className="text-(length:--fs-body-sm) text-fg-muted">Vinculados</dt>
                  <dd>{finance.vinculados}</dd>
                </div>
                <div>
                  <dt className="text-(length:--fs-body-sm) text-fg-muted">Total recebido</dt>
                  <dd>
                    {Number(finance.total).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </dd>
                </div>
              </dl>
            </section>
          ) : null}
          {others.length > 0 ? (
            <nav aria-label="Trocar de clínica">
              <ul className="flex flex-col gap-2">
                {others.map((link) => (
                  <li key={link.id}>
                    <Link
                      href={`/parceiro/${link.id}`}
                      className="block rounded-(--r-md) border border-border p-3 break-words"
                    >
                      Trocar para {link.clinicName} ({PARTNER_KIND_LABEL[link.kind]})
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <form action="/logout" method="post">
            <Button type="submit" variant="secondary" className="w-full">
              Sair
            </Button>
          </form>
        </div>
      </div>
    </LoginFrame>
  );
}
