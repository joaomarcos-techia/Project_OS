/**
 * X-03: envia o e-mail do convite de parceiro. DETACHED porque fala com o provedor de e-mail e não
 * deve segurar conexão de transação; é repetível (mesmo token e mesma chave no provedor).
 */
import { registerDetachedHandler } from '@/lib/outbox/registry';

import { IDENTITY_EVENTS, type PartnerInviteRequestedPayload } from '../../events';
import { deliverPartnerInvite } from '../partner-seats';

registerDetachedHandler<PartnerInviteRequestedPayload>(
  IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED,
  ({ clinicId, payload }) => deliverPartnerInvite({ clinicId, requestKey: payload.requestKey }),
);
