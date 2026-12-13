/**
 * Credenciais do login de banco POR CONTA DE PARCEIRO (C9, decisão do proprietário: um login por conta).
 *
 * Módulo puro (só `node:crypto`): vale em env.ts, no servidor e no harness de banco com o mesmo código.
 *
 *  - O NOME do papel nasce no banco (`partner_internal.login_provisiona`): `qoro_p_` + 32 hex, opaco.
 *  - A SENHA nunca é guardada: é derivada no servidor, `HMAC-SHA256(PARTNER_LOGIN_SECRET, nome)`, em base64url.
 *    Girar o segredo exige reprovisionar os logins (o banco guarda só o verificador SCRAM).
 *  - Ao banco só vai o VERIFICADOR SCRAM-SHA-256 (a senha em texto nunca passa pelo SQL).
 *  - A URL de cada login sai do MODELO `DATABASE_URL_PARTNER` (usuário `qoro_partner`, sem senha), trocando
 *    usuário e senha. No pooler do Supabase o usuário é `<papel>.<ref>`; o sufixo do modelo é mantido.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

import { PARTNER_TEMPLATE_USER, isPartnerLoginRole, isPartnerTemplateUser } from './partner-role';

export {
  PARTNER_TEMPLATE_USER,
  isPartnerLoginRole,
  isPartnerTemplateUser,
  partnerUserOf,
} from './partner-role';

const SCRAM_ITERATIONS = 4096;

/** Senha do login: HMAC do segredo do servidor com o nome do papel. */
export function derivePartnerPassword(secret: string, roleName: string): string {
  if (secret.length < 32) throw new Error('PARTNER_LOGIN_SECRET curto demais');
  if (!isPartnerLoginRole(roleName)) throw new Error('nome de login de parceiro inválido');
  return createHmac('sha256', secret).update(roleName, 'utf8').digest('base64url');
}

/** Verificador SCRAM-SHA-256 no formato do PostgreSQL (RFC 5802/7677), 4096 iterações. */
export function scramVerifier(password: string, salt: Buffer = randomBytes(16)): string {
  const salted = pbkdf2Sync(password.normalize('NFKC'), salt, SCRAM_ITERATIONS, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const serverKey = createHmac('sha256', salted).update('Server Key').digest();
  return `SCRAM-SHA-256$${SCRAM_ITERATIONS}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

/**
 * Verificador do login da conta, igual a cada provisionamento (sal fixo por segredo e papel). Com sal novo, o
 * pool já aberto no pooler, que guarda a chave derivada do sal antigo, é recusado pelo banco na conexão
 * seguinte e derruba todos os clientes da conta.
 */
export function partnerVerifier(secret: string, roleName: string): string {
  const password = derivePartnerPassword(secret, roleName);
  const salt = createHmac('sha256', secret)
    .update(`scram-salt:${roleName}`)
    .digest()
    .subarray(0, 16);
  return scramVerifier(password, salt);
}

/**
 * URL do login da conta: troca usuário e senha do modelo. Mantém o sufixo `.<ref>` do pooler.
 * Recusa modelo que não seja o do grupo e nome de papel fora do formato.
 */
export function partnerLoginUrl(template: string, roleName: string, password: string): string {
  if (!isPartnerLoginRole(roleName)) throw new Error('nome de login de parceiro inválido');
  const url = new URL(template);
  const user = decodeURIComponent(url.username);
  if (!isPartnerTemplateUser(user)) throw new Error('modelo de URL do parceiro inválido');
  const ref = user.slice(PARTNER_TEMPLATE_USER.length); // '' ou '.<ref>'
  url.username = `${roleName}${ref}`;
  url.password = password;
  return url.toString();
}
