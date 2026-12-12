import type { Metadata } from 'next';
import Link from 'next/link';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';

import { accessLabel, requirePartnerAccess } from './_lib/access';

export const metadata: Metadata = {
  title: 'Área do parceiro',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * Entrada de quem é contador ou agência (DT-24): escolhe a clínica, que vai na URL. Nenhum dado de
 * clínica é servido a parceiro antes da fronteira própria (01R-C).
 */
export default async function PartnerHomePage() {
  const links = await requirePartnerAccess();

  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro
          title="Área do parceiro"
          lead={
            links.length > 0
              ? 'Escolha a clínica. As ferramentas ainda estão em preparação.'
              : 'Você não tem acesso a nenhuma clínica no momento.'
          }
        />
        <div className={loginFrame.form}>
          {links.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {links.map((link) => (
                <li key={link.id}>
                  <Link
                    href={`/parceiro/${link.id}`}
                    className="block rounded-(--r-md) border border-border p-3"
                  >
                    <strong className="block break-words">{link.clinicName}</strong>
                    <span className="text-(length:--fs-body-sm) text-fg-muted">
                      {PARTNER_KIND_LABEL[link.kind]} · {accessLabel(link.status)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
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
