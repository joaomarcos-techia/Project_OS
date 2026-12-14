import { registerDetachedHandler } from '@/lib/outbox/registry';

import { IDENTITY_EVENTS, type PartnerMfaRecoveredPayload } from '../../events';
import { deliverPartnerRecoveryNotice } from '../partner-seats';

registerDetachedHandler<PartnerMfaRecoveredPayload>(
  IDENTITY_EVENTS.PARTNER_MFA_RECOVERED,
  ({ clinicId, payload }) => deliverPartnerRecoveryNotice(clinicId, payload),
);
