/**
 * Nomes de papel do portal do parceiro (C9). Módulo puro, sem imports: vale em env.ts (que pode rodar
 * fora do Node), no servidor, nos testes e no harness de banco.
 */

/** Usuário do modelo de URL: o grupo. Ninguém conecta como ele (NOLOGIN); só serve de molde. */
export const PARTNER_TEMPLATE_USER = 'qoro_partner';

const LOGIN_ROLE_RE = /^qoro_p_[0-9a-f]{32}$/;

/** Login de uma conta de parceiro: `qoro_p_` + 32 hex, gerado no banco. */
export function isPartnerLoginRole(name: string): boolean {
  return LOGIN_ROLE_RE.test(name);
}

/** Usuário do modelo: `qoro_partner` exato ou `qoro_partner.<ref>` (pooler). Nada além disso. */
export function isPartnerTemplateUser(user: string): boolean {
  if (user === PARTNER_TEMPLATE_USER) return true;
  const prefix = `${PARTNER_TEMPLATE_USER}.`;
  return user.startsWith(prefix) && /^[a-z0-9]+$/.test(user.slice(prefix.length));
}

/** Usuário da URL de conexão, decodificado; vazio se a URL não parseia. */
export function partnerUserOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url).username);
  } catch {
    return '';
  }
}
