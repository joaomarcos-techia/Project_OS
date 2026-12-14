/**
 * Eventos do contexto Identity no catálogo do outbox (carregados pelo barrel do schema).
 *
 * `identity.partner_invite.requested` (X-03): o e-mail do convite de parceiro sai pela fila depois do
 * commit. O payload leva só o `requestKey`: o token é recalculado a partir dele e da clínica da
 * linha, então nem e-mail nem link ficam gravados na fila.
 */
import { z } from 'zod';

import { registerEventSchema } from '@/lib/outbox/catalog';
import { PARTNER_MFA_RECOVERED, PartnerMfaRecoveredSchema } from '@/lib/outbox/partner-mfa';

export const IDENTITY_EVENTS = {
  PARTNER_INVITE_REQUESTED: 'identity.partner_invite.requested',
  PARTNER_MFA_RECOVERED,
} as const;

export const PartnerInviteRequestedSchema = z.object({ requestKey: z.string().uuid() }).strict();
export type PartnerInviteRequestedPayload = z.infer<typeof PartnerInviteRequestedSchema>;

registerEventSchema(IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED, PartnerInviteRequestedSchema);

export { PartnerMfaRecoveredSchema };
export type PartnerMfaRecoveredPayload = z.infer<typeof PartnerMfaRecoveredSchema>;
registerEventSchema(IDENTITY_EVENTS.PARTNER_MFA_RECOVERED, PartnerMfaRecoveredSchema);
