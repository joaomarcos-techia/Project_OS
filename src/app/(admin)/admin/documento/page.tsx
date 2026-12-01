import type { Metadata } from 'next';

import { CpfCollectionNotice } from '@/components/shared/cpf-collection-notice';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { readOwnPlatformStaffDocument } from '@/contexts/health-insurance';

import { guardAdminAccess } from '../_lib/guard';
import { PlatformDocumentForm } from './document-form';

export const metadata: Metadata = { title: 'Documento do suporte' };

export const dynamic = 'force-dynamic';

/**
 * S6-A (requisito 41 do Componente de Segurança e Privacidade da ANS): o suporte que entra nas clínicas no alcance
 * TISS fica ligado a um documento unívoco. Só o próprio super admin (AAL2) registra o seu; o CPF é guardado cifrado
 * e aparece só mascarado. Com o perfil TISS ligado, o suporte sem documento não opera Convênios nessas clínicas.
 */
export default async function PlatformDocumentPage() {
  await guardAdminAccess();
  const { installed, masked } = await readOwnPlatformStaffDocument();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Documento do suporte"
        description="Requisito 41 do Padrão TISS: quem entra nas clínicas que tratam dados TISS fica ligado a um documento que identifica uma só pessoa."
      />
      <Card className="max-w-xl p-6">
        {installed ? (
          <div className="flex flex-col gap-4">
            {/* S6-A: aviso de coleta ANTES do campo. */}
            <CpfCollectionNotice audience="self" id="cpf-aviso-suporte" headingLevel="h2" />
            <PlatformDocumentForm masked={masked} />
          </div>
        ) : (
          <p className="text-sm text-fg-muted">
            O registro de documentos chega com o release TISS (migration 0173) e ainda não está neste ambiente.
          </p>
        )}
      </Card>
    </div>
  );
}
