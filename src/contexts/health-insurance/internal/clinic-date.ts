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
