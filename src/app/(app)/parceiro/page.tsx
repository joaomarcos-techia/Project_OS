import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { listPartnerAccess } from '@/contexts/identity/internal/partner-accept';
import { getAal } from '@/lib/auth/mfa';
import { PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';
import { createServerClient } from '@/lib/auth/supabase-server';
import { readAuthoritativeProfile } from '@/lib/auth/tenant-context';

export const metadata: Metadata = {
  title: 'Área do parceiro',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/**
 * Entrada de quem é contador ou agência (DT-24). Por enquanto só diz em quais clínicas o acesso
 * existe: nenhum dado de clínica é servido a parceiro antes da fronteira própria (01R-C).
 */
export default async function PartnerHomePage() {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  if (await readAuthoritativeProfile(data.user.id)) redirect('/dashboard');

  let links: Awaited<ReturnType<typeof listPartnerAccess>> = [];
  if ((await getAal(supabase)) === 'aal2') {
    links = await listPartnerAccess(data.user.id);
  } else {
    const factors = await supabase.auth.mfa.listFactors();
    if (factors.data?.totp.some((factor) => factor.status === 'verified')) redirect('/login/mfa');
  }

  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro
          title="Área do parceiro"
          lead={
            links.length > 0
              ? 'Seus acessos. As ferramentas de cada clínica ainda estão em preparação.'
              : 'Você não tem acesso a nenhuma clínica no momento.'
          }
        />
        <div className={loginFrame.form}>
          {links.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {links.map((link) => (
                <li
                  key={`${link.clinicName}-${link.kind}`}
                  className="rounded-(--r-md) border border-border p-3"
                >
                  <strong className="block break-words">{link.clinicName}</strong>
                  <span className="text-(length:--fs-body-sm) text-fg-muted">
                    {PARTNER_KIND_LABEL[link.kind]} ·{' '}
                    {link.status === 'ativo' ? 'acesso ativo' : 'acesso suspenso'}
                  </span>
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
