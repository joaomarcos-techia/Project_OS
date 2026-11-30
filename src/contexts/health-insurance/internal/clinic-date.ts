import { sql, type SQL } from 'drizzle-orm';

/** Fuso da clínica sem configuração (o mesmo padrão da coluna `clinics.timezone`). */
export const DEFAULT_CLINIC_TIMEZONE = 'America/Sao_Paulo';

/**
 * "Hoje" no calendário da clínica: a data civil no fuso de `clinics.timezone`. Vigência de contrato, de
 * credenciamento e de termo da terminologia são DATAS DE NEGÓCIO da clínica. `current_date` é a data da sessão do
 * banco (UTC no Supabase): das 21h às 24h em Brasília já é amanhã, e um contrato que termina hoje sumia da agenda.
 * Instantes técnicos (logs, trilhas, `created_at`) continuam em UTC; só a comparação com datas civis passa por aqui.
 *
 * `at` existe para os harnesses provarem a virada de dia, mês e ano, e o horário de verão antigo, em instantes
 * fixos; o código do app usa o padrão (`now()`, o início da transação).
 */
export function clinicTodaySql(clinicId: string, at: SQL = sql`now()`): SQL {
  return sql`(SELECT (${at} AT TIME ZONE coalesce(cl.timezone, ${DEFAULT_CLINIC_TIMEZONE}))::date
                FROM public.clinics cl WHERE cl.id = ${clinicId}::uuid)`;
}

/** Quem executa SQL na transação do tenant (o `Tx` do Drizzle serve). */
export interface ClinicDateExecutor {
  execute: (query: SQL) => Promise<unknown>;
}

/**
 * A data informada (`AAAA-MM-DD`) é DEPOIS de hoje no calendário da clínica? Para datas administrativas que não
 * podem estar no futuro: apresentação do recurso de glosa, recebimento, pedido e recibo de cancelamento. As funções
 * do banco (0152 e 0165) comparam com `current_date` (UTC) e deixam passar o "amanhã" local das 21h às 24h em
 * Brasília; a regra de negócio é o calendário da clínica, e a guarda do banco fica como segunda camada.
 * Sem a linha da clínica visível, vale o fuso padrão: a falta de leitura nunca libera uma data.
 */
export async function isAfterClinicToday(
  tx: ClinicDateExecutor,
  clinicId: string,
  day: string,
  at: SQL = sql`now()`,
): Promise<boolean> {
  const rows = (await tx.execute(
    sql`SELECT (${day}::date > coalesce(${clinicTodaySql(clinicId, at)},
                 (${at} AT TIME ZONE ${DEFAULT_CLINIC_TIMEZONE})::date)) AS future`,
  )) as unknown as Array<{ future: boolean | null }>;
  return rows[0]?.future === true;
}
