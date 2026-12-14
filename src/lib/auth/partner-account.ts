/**
 * Conta de parceiro (contador ou agência): o que o servidor e a tela do aceite compartilham.
 *
 * Parceiro não tem `profile` (DJ-06). A marca em `app_metadata` é escrita só pelo servidor, no
 * aceite, e serve para o login não mandar essa conta criar uma clínica (DT-24).
 */
import type { PartnerKind } from './partner-capabilities';

export const PARTNER_FLAG = 'parceiros';
export const PARTNER_METADATA_KEY = 'qoro_partner';

export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = {
  contabil: 'contador',
  marketing: 'agência de marketing',
};

/** 256 bits em hexadecimal. Viaja só no fragmento do link, que o navegador não envia. */
export function isPartnerInviteToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
}

/**
 * Login de banco da conta (C9), gravado em `app_metadata` pelo servidor depois do provisionamento
 * (`qoro_p_` + 32 hex). A rota do portal o lê daqui: nenhuma consulta ao banco descobre o login.
 * Valor fora do formato vale como ausente.
 */
export function partnerLoginOf(
  user: { app_metadata?: Record<string, unknown> | null } | null | undefined,
): string | null {
  const marker = user?.app_metadata?.[PARTNER_METADATA_KEY];
  if (typeof marker !== 'object' || marker === null) return null;
  const login: unknown = Reflect.get(marker, 'login');
  return typeof login === 'string' && /^qoro_p_[0-9a-f]{32}$/.test(login) ? login : null;
}

/**
 * Concessão do login: marca trocada pelo servidor a cada aceite que (re)liga o login. O portal só volta a
 * tentar um login recusado em definitivo quando ela muda. Conta anterior a ela vale como concessão vazia.
 */
export function partnerGrantOf(
  user: { app_metadata?: Record<string, unknown> | null } | null | undefined,
): string {
  const marker = user?.app_metadata?.[PARTNER_METADATA_KEY];
  if (typeof marker !== 'object' || marker === null) return '';
  const grant: unknown = Reflect.get(marker, 'grant');
  return typeof grant === 'string' ? grant : '';
}

export function isPartnerAccount(
  user: { app_metadata?: Record<string, unknown> | null } | null | undefined,
): boolean {
  const marker = user?.app_metadata?.[PARTNER_METADATA_KEY];
  return typeof marker === 'object' && marker !== null;
}

/** A recuperação não instala a primeira senha do convite nem confirma o e-mail pelo parceiro. */
export function canRecoverPartnerPassword(
  user:
    | {
        app_metadata?: Record<string, unknown> | null;
        email?: string | null;
        email_confirmed_at?: string | null;
        banned_until?: string | null;
      }
    | null
    | undefined,
  email: string,
): boolean {
  const marker = user?.app_metadata?.[PARTNER_METADATA_KEY];
  return Boolean(
    marker &&
    typeof marker === 'object' &&
    !Array.isArray(marker) &&
    Reflect.get(marker, 'password') === 'set' &&
    user?.email &&
    user.email.trim().toLowerCase() === email.trim().toLowerCase() &&
    Number.isFinite(Date.parse(user.email_confirmed_at ?? '')) &&
    (!user.banned_until || Date.parse(user.banned_until) <= Date.now()),
  );
}
