import type { Metadata } from 'next';

import { PartnerAccept } from './partner-accept';

export const metadata: Metadata = {
  title: 'Convite de parceiro',
  robots: { index: false, follow: false },
};

export default function PartnerInvitePage() {
  return <PartnerAccept />;
}
