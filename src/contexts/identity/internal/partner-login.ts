/**
 * Login de banco de uma conta de parceiro (C9): provisionamento e desligamento.
 *
 * Recebe o executor do chamador, que precisa ser o papel com EXECUTE em `partner_internal.login_*` (hoje o
 * `dbAdmin` do aceite). Este módulo não abre conexão própria e a rota do portal não o importa. Duas etapas, as mesmas da função do banco:
 *   1. reserva: `login_provisiona(user, NULL)` cria o papel (NOLOGIN) e devolve o nome opaco `qoro_p_<hex>`;
 *   2. liga: a senha é derivada aqui (HMAC do segredo do servidor com o nome), vira verificador SCRAM, e só
 *      o verificador vai ao banco (`login_provisiona(user, verificador)`). A senha nunca passa pelo SQL.
 * Idempotente: repetir devolve o mesmo nome e reaplica a forma do login.
 *
 * O nome do login é gravado pelo chamador em `app_metadata` da conta (a rota o lê dali, sem consultar o
 * banco para descobri-lo). O DESLIGAMENTO (`desligaLoginDoParceiro`) é chamado pela saga de revogação do
 * vínculo (S-02/T-ORI-03): conta sem vínculo ativo ou suspenso não mantém login.
 */
import 'server-only';

import { sql, type SQL } from 'drizzle-orm';

import { partnerVerifier } from '@/lib/db/partner-credentials';
import { isPartnerLoginRole } from '@/lib/db/partner-role';
import { env } from '@/lib/env';

/** Executor privilegiado, passado pelo chamador. */
export type ProvisionExecute = (query: SQL) => PromiseLike<unknown>;

async function provisionStep(
  execute: ProvisionExecute,
  userId: string,
  verifier: string | null,
): Promise<string> {
  const rows = (await execute(
    sql`SELECT partner_internal.login_provisiona(${userId}::uuid, ${verifier}::text) AS login`,
  )) as unknown as Array<{ login: string }>;
  const login = rows[0]?.login;
  if (!login || !isPartnerLoginRole(login)) throw new Error('partner login: nome inesperado');
  return login;
}

/** Garante o login da conta (conta com vínculo ativo ou suspenso) e devolve o nome do papel. */
export async function provisionPartnerLogin(
  execute: ProvisionExecute,
  userId: string,
): Promise<string> {
  const secret = env.PARTNER_LOGIN_SECRET;
  if (!secret) throw new Error('partner login: PARTNER_LOGIN_SECRET ausente');
  const login = await provisionStep(execute, userId, null);
  const verifier = partnerVerifier(secret, login);
  const final = await provisionStep(execute, userId, verifier);
  if (final !== login) throw new Error('partner login: nome divergente');
  return login;
}

/** Desliga o login (NOLOGIN, fora do grupo) e encerra as sessões abertas. Devolve as sessões encerradas. */
export async function deprovisionPartnerLogin(
  execute: ProvisionExecute,
  userId: string,
): Promise<number> {
  const rows = (await execute(
    sql`SELECT partner_internal.login_desliga(${userId}::uuid) AS n`,
  )) as unknown as Array<{ n: number }>;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Desliga os logins de contas que ficaram sem vínculo ativo ou suspenso. O banco decide quem (`login_recolhe`),
 * então vale para a retirada feita agora e para qualquer uma que tenha falhado antes. Devolve quantos desligou.
 * `execute` não pode estar numa transação: a segunda chamada, já com o desligamento confirmado, encerra a sessão
 * que tenha reconectado antes do COMMIT da primeira.
 */
export async function retireIdlePartnerLogins(execute: ProvisionExecute): Promise<number> {
  const collect = async () => {
    const rows = (await execute(sql`SELECT partner_internal.login_recolhe() AS n`)) as Array<{
      n: number;
    }>;
    return Number(rows[0]?.n ?? 0);
  };
  const retired = await collect();
  if (retired > 0) await collect();
  return retired;
}
