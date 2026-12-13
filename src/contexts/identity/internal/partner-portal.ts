/**
 * Leituras do PORTAL DO PARCEIRO (C9), todas pelo LOGIN DE BANCO DA PRÓPRIA CONTA (`qoro_p_<hex>`, 0178).
 *
 * Este módulo existe separado do fluxo de aceite (`partner-accept.ts`, que escreve com `dbAdmin`)
 * para que a rota do portal não importe `dbAdmin`, `readAuthoritativeProfile` nem o cache da flag
 * (`getPlatformSetting`). O teste de isolamento trava essa fronteira no código-fonte.
 *
 * O banco sabe quem é a conta pela conexão: as funções `partner_api.*` NÃO recebem usuário. A flag
 * `parceiros` e os vínculos são lidos NO BANCO, na mesma chamada, então o primeiro acesso com cache
 * vazio e a leitura depois do TTL usam o mesmo caminho, e a flag desligada vale na hora. Sem
 * `DATABASE_URL_PARTNER`/`PARTNER_LOGIN_SECRET` (ou com identidade errada) não há substituto: falha
 * fechado e registra.
 */
import 'server-only';

import { sql } from 'drizzle-orm';

import type { PartnerKind } from '@/lib/auth/partner-capabilities';
import { getDbPartner, PartnerPoolUnavailableError, refuseDbPartner } from '@/lib/db';
import { partnerConnectionRefused } from '@/lib/db/partner-refusal';
import { logger } from '@/lib/observability/logger';

function logFailure(event: string, error: unknown): void {
  logger.error(`identity.partner_portal.${event}`, {
    errorName: error instanceof Error ? error.name : 'unknown',
  });
}

export interface PartnerAccess {
  /** Id do vínculo: identifica a clínica escolhida na URL. */
  id: string;
  clinicName: string;
  kind: PartnerKind;
  status: 'ativo' | 'suspenso';
}

/** Quem o banco deve enxergar: o login da conta (de `app_metadata`) e a conta autenticada. */
export interface PartnerSession {
  login: string;
  userId: string;
  /** Concessão do login (`partnerGrantOf`): muda a cada aceite novo. */
  grant: string;
}

export interface PartnerMonthFinance {
  lancamentos: number;
  pagamentos: number;
  vinculados: number;
  clinicas: number;
  total: string;
}

/**
 * Teto da leitura inteira (abrir, verificar e consultar). O login já limita a transação a 10 s; passar
 * disto é conexão que não responde, e a página não pode ficar presa esperando.
 */
export const PARTNER_READ_DEADLINE_MS = 15_000;

/** No estouro, fecha o cliente (encerra qualquer reconexão do driver) e responde "sem conexão". */
function withinDeadline<T>(login: string, grant: string, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      refuseDbPartner(login, grant);
      reject(new PartnerPoolUnavailableError('[db] conexão do parceiro sem resposta'));
    }, PARTNER_READ_DEADLINE_MS);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * Lê pela conexão da conta; `null` quando ela não existe: variável, identidade, login recusado (conta
 * recolhida por falta de vínculo) ou conexão sem resposta. É "sem acesso", não defeito da tela.
 */
async function asPartner<T>(
  session: PartnerSession,
  read: (partnerDb: Awaited<ReturnType<typeof getDbPartner>>) => PromiseLike<T>,
): Promise<T | null> {
  const { login, userId, grant } = session;
  try {
    return await withinDeadline(
      login,
      grant,
      getDbPartner(login, userId, grant).then((partnerDb) => read(partnerDb)),
    );
  } catch (error) {
    // Cliente já aberto que perdeu o direito de entrar: a recusa aparece na própria consulta.
    if (partnerConnectionRefused(error)) refuseDbPartner(login, grant, error);
    else if (!(error instanceof PartnerPoolUnavailableError)) throw error;
    logFailure('partner_pool_unavailable', error);
    return null;
  }
}

/**
 * Vínculos da própria conta: `partner_api.acessos()` lê a flag e os vínculos NO BANCO, pela identidade
 * da conexão. Sem o login (variável ausente, identidade errada) não há substituto: nenhum vínculo.
 */
export async function listPartnerAccess(session: PartnerSession): Promise<PartnerAccess[]> {
  const links = await asPartner(session, (partnerDb) =>
    partnerDb.execute(sql`SELECT id, "clinicName", kind, status FROM partner_api.acessos()`),
  );
  return (links ?? []) as unknown as PartnerAccess[];
}

/**
 * A conta tem perfil de equipe? Mesma leitura que `readAuthoritativeProfile` fazia no `dbAdmin`, agora
 * por `partner_api.perfil_de_equipe()` na conexão da conta (só `profiles.id`, sem papel nem nome).
 * Sem conexão, `null`: o chamador falha fechado e não lê por outro caminho.
 */
export async function isTeamProfile(session: PartnerSession): Promise<boolean | null> {
  const result = await asPartner(session, (partnerDb) =>
    partnerDb.execute(sql`SELECT partner_api.perfil_de_equipe() AS equipe`),
  );
  if (!result) return null;
  const rows = result as unknown as Array<{ equipe: boolean }>;
  return rows[0]?.equipe === true;
}

/** Primeiro dia do mês corrente e do seguinte em America/Sao_Paulo, `YYYY-MM-DD` (período [de, até)). */
export function currentMonthRangeSaoPaulo(now: Date = new Date()): { de: string; ate: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const pad = (n: number) => String(n).padStart(2, '0');
  const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
  return { de: `${year}-${pad(month)}-01`, ate: `${next.y}-${pad(next.m)}-01` };
}

/**
 * Resumo financeiro do mês corrente de um vínculo `contabil` ativo (C10): `partner_api.financeiro_mes`.
 * O banco recusa (42501) vínculo de outra conta, vínculo não ativo, capacidade ausente, sessão fora de AAL2
 * e flag desligada; aqui a recusa vira `null`, igual a "sem conexão".
 */
export async function readMonthFinance(
  session: PartnerSession,
  linkId: string,
  now: Date = new Date(),
): Promise<PartnerMonthFinance | null> {
  const { de, ate } = currentMonthRangeSaoPaulo(now);
  try {
    const result = await asPartner(session, (partnerDb) =>
      partnerDb.execute(sql`
        SELECT lancamentos, pagamentos, vinculados, clinicas, total::text AS total
          FROM partner_api.financeiro_mes(${linkId}::uuid, 'aal2', ${de}::date, ${ate}::date)`),
    );
    const rows = result as unknown as PartnerMonthFinance[] | null;
    return rows?.[0] ?? null;
  } catch (error) {
    logFailure('month_finance_refused', error);
    return null;
  }
}
