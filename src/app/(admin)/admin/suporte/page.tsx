import type { Metadata } from 'next';

import { PageHeader } from '@/components/ui/page-header';

import { guardAdminAccess } from '../_lib/guard';
import { getPartnerMfaRecovery, partnerMfaRecoveryAction } from '../actions/partner-mfa-recovery';
import { partnerBlockAction } from '../actions/partner-block';
import { PartnerBlockForm } from './partner-block-form';
import { PartnerRecoveryForm } from './recovery-form';

export const metadata: Metadata = { title: 'Recuperação de acesso de parceiros' };
export const dynamic = 'force-dynamic';

export default async function PartnerSupportPage() {
  await guardAdminAccess();
  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Plataforma' }, { label: 'Suporte' }]}
        title="Recuperação de acesso de parceiros"
        description="Use este procedimento quando o parceiro perder o único autenticador. Se houver outro fator disponível, oriente o parceiro a usá-lo. Não solicite nem registre cópias de documentos."
      />
      <PartnerRecoveryForm
        readAction={getPartnerMfaRecovery}
        updateAction={partnerMfaRecoveryAction}
      />
      <PartnerBlockForm action={partnerBlockAction} />
    </>
  );
}
