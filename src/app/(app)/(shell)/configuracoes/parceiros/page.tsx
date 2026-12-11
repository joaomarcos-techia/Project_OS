/**
 * /configuracoes/parceiros — as duas vagas de parceiro da clínica (T-ORI-03). Gate `manage:partners`.
 *
 * Listar e retirar acesso não dependem de flag nem de assinatura; só abrir acesso depende.
 */
import type { Metadata } from 'next';

import { PageNoAccess } from '@/components/shared/page-no-access';
import { PageHeader } from '@/components/ui/page-header';
import {
  isPartnerManagementOpen,
  listPartnerSeats,
} from '@/contexts/identity/internal/partner-seats';
import { getClinicTimezone } from '@/contexts/tenancy/queries';
import { pageGate } from '@/lib/auth/page-guard';
import { PERMISSIONS } from '@/lib/auth/permissions';

import { PartnerSeatsPanel } from './partner-seats-panel';

export const metadata: Metadata = { title: 'Contador e agência' };

export const dynamic = 'force-dynamic';

const CRUMBS = [
  { label: 'Configurações', href: '/configuracoes' },
  { label: 'Contador e agência' },
];

export default async function ParceirosPage() {
  const gate = await pageGate([PERMISSIONS.MANAGE_PARTNERS]);
  const impersonated = gate.allowed ? gate.user.session?.impersonation?.clinicId : undefined;
  const clinicId = gate.allowed ? (impersonated ?? gate.user.clinicId) : null;
  if (!gate.allowed || !clinicId) {
    return (
      <PageNoAccess
        crumbs={CRUMBS}
        title="Contador e agência"
        description="Só o titular da clínica, ou quem ele autorizar, pode gerir o contador e a agência."
      />
    );
  }
  const [seats, invitesOpen, timeZone] = await Promise.all([
    listPartnerSeats(clinicId, gate.user.userId),
    isPartnerManagementOpen(),
    getClinicTimezone(clinicId),
  ]);

  return (
    <>
      <PageHeader
        crumbs={CRUMBS}
        title="Contador e agência"
        description="Um acesso para o contador e um para a agência de marketing."
      />
      {/* Em sessão de suporte o banco recusa a escrita: a tela não oferece ação. */}
      <PartnerSeatsPanel
        seats={seats}
        canManage={!impersonated}
        invitesOpen={invitesOpen}
        timeZone={timeZone}
      />
    </>
  );
}
