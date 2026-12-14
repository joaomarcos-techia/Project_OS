import { z } from 'zod';

// Contrato comum ao catálogo de identidade e ao filtro de entrega sem clínica.
export const PARTNER_MFA_RECOVERED = 'identity.partner_mfa.recovered';
export const PartnerMfaRecoveredSchema = z
  .object({ requestId: z.string().uuid(), recipient: z.enum(['partner', 'clinic']) })
  .strict();
