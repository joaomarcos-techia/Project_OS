/**
 * O login do parceiro não conseguiu entrar ou perdeu a conexão?
 *
 * Direto no Postgres a recusa chega como SQLSTATE 28000/28P01. Atrás do pooler o cliente é aceito antes
 * do backend, e a recusa do backend só aparece como queda da conexão (`CONNECTION_CLOSED` e afins), então
 * as duas formas valem o mesmo: sem conexão para esta conta. Queda do socket e os erros que o próprio
 * pooler responde (XX000 com mensagem dele) também. Erro de consulta (42501, 57014, XX000 do Postgres) não
 * entra.
 */
const REFUSAL_CODES = new Set([
  '28000',
  '28P01',
  'CONNECTION_CLOSED',
  'CONNECTION_DESTROYED',
  'CONNECTION_ENDED',
  'CONNECT_TIMEOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
]);

/** Mensagens do Supavisor 2.7.4; `XX000` sozinho é erro interno do Postgres e continua sendo defeito. */
const POOLER_REFUSAL =
  /^(Authentication error, reason:|Tenant or user not found|DbHandler exited|Unable to check out process from the pool|Max client connections reached|Max pools count reached)/;

/** O pooler não acha o papel: login sem LOGIN ou removido (Supavisor 2.7.4). */
const POOLER_NO_LOGIN = /^Authentication error, reason: "There is no user '/;

/** Percorre `cause`: o drizzle embrulha o erro do driver. */
function someCause(error: unknown, matches: (code: string, message: string) => boolean): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current && typeof current.code === 'string') {
      if (matches(current.code, 'message' in current ? String(current.message) : '')) return true;
    }
    current = 'cause' in current ? current.cause : null;
  }
  return false;
}

export function partnerConnectionRefused(error: unknown): boolean {
  return someCause(
    error,
    (code, message) =>
      REFUSAL_CODES.has(code) || (code === 'XX000' && POOLER_REFUSAL.test(message)),
  );
}

/**
 * Recusa DEFINITIVA: o banco não deixa este login entrar e repetir não muda nada; só um aceite novo (que
 * religa o login) muda. Rede, prazo, queda de conexão e os outros erros do pooler são passageiros.
 */
export function partnerLoginRefused(error: unknown): boolean {
  return someCause(
    error,
    (code, message) =>
      code === '28000' || code === '28P01' || (code === 'XX000' && POOLER_NO_LOGIN.test(message)),
  );
}
