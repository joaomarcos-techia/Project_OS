/**
 * Conta de parceiro (contador ou agência): o que o servidor e a tela do aceite compartilham.
 *
 * Parceiro não tem `profile` (DJ-06). A marca em `app_metadata` é escrita só pelo servidor, no
 * aceite, e serve para o login não mandar essa conta criar uma clínica (DT-24).
 */
import type { PartnerKind } from './partner-capabilities';

export const PARTNER_METADATA_KEY = 'qoro_partner';

export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = {
  contabil: 'contador',
  marketing: 'agência de marketing',
};

/** 256 bits em hexadecimal. Viaja só no fragmento do link, que o navegador não envia. */
export function isPartnerInviteToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
}

export function isPartnerAccount(
  user: { app_metadata?: Record<string, unknown> | null } | null | undefined,
): boolean {
  const marker = user?.app_metadata?.[PARTNER_METADATA_KEY];
  return typeof marker === 'object' && marker !== null;
}
