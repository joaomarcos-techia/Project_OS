/**
 * Identidade da conexão do PORTAL DO PARCEIRO (C9): um login de banco por conta.
 *
 * Nome na URL não prova quem o banco enxerga. Na primeira conexão de cada login o banco diz quem é a
 * sessão, e a conexão só vale se TUDO bater:
 *   - `session_user` e `current_user` são o login esperado dessa conta (`qoro_p_<hex>`), não outro papel;
 *   - o papel é membro de `qoro_partner` e não é superuser, BYPASSRLS, CREATEROLE nem CREATEDB;
 *   - os limites da sessão (statement, lock, idle in transaction, transaction) estão dentro do teto;
 *   - `partner_api.identidade()` devolve a conta autenticada (o banco mapeou o login a ESTA conta).
 * Qualquer divergência recusa; o chamador falha fechado, sem cair em outro pool.
 */
import { sql, type SQL } from 'drizzle-orm';

import { isPartnerLoginRole } from './partner-role';

/** Tetos dos limites do login, em ms: os mesmos de `partner_internal.limites_ok()` (migration 0178). */
export const PARTNER_LIMIT_CEILINGS_MS = {
  statement_timeout: 5000,
  lock_timeout: 2000,
  idle_in_transaction_session_timeout: 15000,
  transaction_timeout: 10000,
} as const;

export type PartnerConnectionIdentity = {
  currentUser: string;
  sessionUser: string;
  inGroup: boolean;
  superuser: boolean;
  bypassRls: boolean;
  createRole: boolean;
  createDb: boolean;
  limits: Record<string, number>;
  accountId: string | null;
};

export class PartnerIdentityError extends Error {
  readonly identity: PartnerConnectionIdentity | null;
  constructor(message: string, identity: PartnerConnectionIdentity | null = null) {
    super(message);
    this.name = 'PartnerIdentityError';
    this.identity = identity;
  }
}

type Execute = (query: SQL) => PromiseLike<unknown>;

type IdentityRow = {
  currentUser: string;
  sessionUser: string;
  inGroup: boolean;
  superuser: boolean;
  bypassRls: boolean;
  createRole: boolean;
  createDb: boolean;
  statement: string;
  lock: string;
  idle: string;
  transaction: string;
};

/**
 * Confere a conexão contra o login esperado (`expectedRole`) e a conta autenticada (`expectedUserId`).
 * `pg_roles`/`pg_settings` são legíveis por qualquer papel: não exige conceder nada ao parceiro.
 */
export async function verifyPartnerConnectionIdentity(
  execute: Execute,
  expectedRole: string,
  expectedUserId: string,
): Promise<PartnerConnectionIdentity> {
  if (!isPartnerLoginRole(expectedRole)) {
    throw new PartnerIdentityError('login esperado do parceiro fora do formato');
  }
  const rows = (await execute(sql`
    SELECT current_user::text AS "currentUser", session_user::text AS "sessionUser",
           pg_catalog.pg_has_role(session_user, 'qoro_partner', 'MEMBER') AS "inGroup",
           r.rolsuper AS superuser, r.rolbypassrls AS "bypassRls",
           r.rolcreaterole AS "createRole", r.rolcreatedb AS "createDb",
           current_setting('statement_timeout') AS statement,
           current_setting('lock_timeout') AS lock,
           current_setting('idle_in_transaction_session_timeout') AS idle,
           current_setting('transaction_timeout') AS transaction
      FROM pg_catalog.pg_roles r
     WHERE r.rolname = session_user
  `)) as unknown as IdentityRow[];
  const row = rows[0];
  if (!row) throw new PartnerIdentityError('identidade da conexão não verificável');
  const identity: PartnerConnectionIdentity = {
    currentUser: row.currentUser,
    sessionUser: row.sessionUser,
    inGroup: row.inGroup,
    superuser: row.superuser,
    bypassRls: row.bypassRls,
    createRole: row.createRole,
    createDb: row.createDb,
    limits: {
      statement_timeout: parseMs(row.statement),
      lock_timeout: parseMs(row.lock),
      idle_in_transaction_session_timeout: parseMs(row.idle),
      transaction_timeout: parseMs(row.transaction),
    },
    accountId: null,
  };
  if (identity.sessionUser !== expectedRole || identity.currentUser !== expectedRole) {
    throw new PartnerIdentityError('a conexão do portal não é o login desta conta', identity);
  }
  if (!identity.inGroup) {
    throw new PartnerIdentityError('o login não pertence ao grupo qoro_partner', identity);
  }
  if (identity.superuser || identity.bypassRls || identity.createRole || identity.createDb) {
    throw new PartnerIdentityError('o login do parceiro tem atributo privilegiado', identity);
  }
  for (const [name, ceiling] of Object.entries(PARTNER_LIMIT_CEILINGS_MS)) {
    const value = identity.limits[name];
    if (value === undefined || !(value >= 1 && value <= ceiling)) {
      throw new PartnerIdentityError(`limite ${name} do login fora da faixa`, identity);
    }
  }
  const who = (await execute(sql`SELECT partner_api.identidade()::text AS id`)) as unknown as {
    id: string;
  }[];
  identity.accountId = who[0]?.id ?? null;
  if (identity.accountId !== expectedUserId) {
    throw new PartnerIdentityError('o banco mapeou o login a outra conta', identity);
  }
  return identity;
}

/** `current_setting` de timeout vem como '5s', '2000ms', '0'. Zero = sem limite = recusado (devolve 0). */
export function parseMs(value: string): number {
  const m = /^(\d+)(ms|s|min|h|d)?$/.exec(value.trim());
  if (!m) return 0;
  const n = Number(m[1]);
  switch (m[2]) {
    case 's':
      return n * 1000;
    case 'min':
      return n * 60_000;
    case 'h':
      return n * 3_600_000;
    case 'd':
      return n * 86_400_000;
    default:
      return n;
  }
}
