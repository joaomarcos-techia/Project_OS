import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';

import { accessLabel, requirePartnerAccess } from '../_lib/access';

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
  const [{ linkId }, links] = await Promise.all([params, requirePartnerAccess()]);
  const current = links.find((link) => link.id === linkId);
  if (!current) notFound();
  const others = links.filter((link) => link.id !== current.id);

  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro
          title={current.clinicName}
          lead={`${PARTNER_KIND_LABEL[current.kind]} · ${accessLabel(current.status)}. As ferramentas desta clínica ainda estão em preparação.`}
        />
        <div className={loginFrame.form}>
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
