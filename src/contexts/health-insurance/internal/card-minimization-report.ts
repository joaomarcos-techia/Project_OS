/**
 * B6 — dry-run da minimização da carteirinha (`src/lib/compliance/card-minimization.ts`). SÓ LEITURA, só metadados:
 * nenhum número de carteirinha, nenhum conteúdo cifrado. Roda na sessão da clínica (RLS): outra clínica não vê nada.
 * Nada é apagado aqui: a execução é o procedimento do operador em `card-minimization-execute.ts`, que relê estes fatos
 * dentro da própria transação, com as linhas travadas.
 *
 * Vínculo com prontuário: no esquema atual nenhum registro clínico referencia a carteirinha (o documento de cobrança
 * que a usa é a guia, contada à parte); o campo existe para a regra continuar valendo se isso mudar.
 */
import { sql } from 'drizzle-orm';

import {
  cardMinimizationDryRun,
  type CardMinimizationDryRun,
  type CardMinimizationFacts,
} from '@/lib/compliance/card-minimization';
import type { Tx } from '@/lib/db';

const OPEN_AUTHORIZATION = [
  'draft',
  'requested',
  'pending_operator',
  'authorized',
  'partially_authorized',
];
const CLOSED_COPAY = ['paid', 'refunded', 'waived', 'cancelled'];
const CLOSED_SADT = ['completed', 'cancelled', 'expired', 'denied'];
const CLOSED_AUTHORIZATION = ['denied', 'expired', 'cancelled'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Lista CONSTANTE de status como literal SQL (`'a', 'b'`). Parâmetros soltos dentro de `ARRAY[...]` não têm tipo
 * dedutível no Postgres (42P18). Só aceita os identificadores fixos acima; nunca recebe entrada de usuário.
 */
function statusList(values: readonly string[]) {
  if (!values.every((v) => /^[a-z_]+$/u.test(v))) throw new Error('status fora do formato fixo');
  return sql.raw(values.map((v) => `'${v}'`).join(', '));
}

export async function readCardMinimizationFactsTx(
  tx: Tx,
  clinicId: string,
  opts: {
    /** `anonymized` (padrão): só carteirinhas de paciente anonimizado. `all`: todas (mostra as bloqueadas). */
    scope?: 'anonymized' | 'all';
    /** Bloqueios ativos (litígio, obrigação legal, fiscalização, contrato) por paciente ou por carteirinha. */
    holds?: { patientIds?: ReadonlySet<string>; membershipIds?: ReadonlySet<string> };
    limit?: number;
    /** Só estas carteirinhas (a execução relê os fatos das que travou). */
    membershipIds?: readonly string[];
  } = {},
): Promise<CardMinimizationFacts[]> {
  const onlyAnonymized = (opts.scope ?? 'anonymized') === 'anonymized';
  const limit = Math.min(Math.max(opts.limit ?? 500, 1), 2000);
  if (opts.membershipIds && !opts.membershipIds.every((id) => UUID.test(id)))
    throw new Error('identificador de carteirinha inválido');
  const onlyIds =
    opts.membershipIds === undefined
      ? sql``
      : opts.membershipIds.length === 0
        ? sql`AND false`
        : sql`AND m.id IN (${sql.join(
            opts.membershipIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`;
  const rows = (await tx.execute(sql`
    SELECT m.id, m.patient_id, (p.anonymized_at IS NOT NULL) AS anonymized,
      (SELECT count(*)::int FROM public.hi_guides g WHERE g.clinic_id = m.clinic_id AND g.membership_id = m.id) AS guides,
      (SELECT count(*)::int FROM public.hi_authorizations a WHERE a.clinic_id = m.clinic_id AND a.membership_id = m.id
         AND a.status IN (${statusList(OPEN_AUTHORIZATION)})) AS open_authorizations,
      (SELECT count(*)::int FROM public.hi_appointment_coverages c WHERE c.clinic_id = m.clinic_id AND c.membership_id = m.id
         AND c.status <> 'cancelled') AS active_coverages,
      (SELECT count(*)::int FROM public.hi_copayments cp
         JOIN public.hi_appointment_coverages c ON c.id = cp.coverage_id AND c.clinic_id = cp.clinic_id
        WHERE cp.clinic_id = m.clinic_id AND c.membership_id = m.id
          AND cp.status NOT IN (${statusList(CLOSED_COPAY)})) AS open_copayments,
      (SELECT count(*)::int FROM public.hi_sadt_requests s WHERE s.clinic_id = m.clinic_id AND s.membership_id = m.id
         AND s.status NOT IN (${statusList(CLOSED_SADT)})) AS open_sadt,
      (SELECT count(*)::int FROM public.hi_authorizations a WHERE a.clinic_id = m.clinic_id AND a.membership_id = m.id
         AND a.status IN (${statusList(CLOSED_AUTHORIZATION)})) AS retained_authorizations,
      (SELECT count(*)::int FROM public.hi_appointment_coverages c WHERE c.clinic_id = m.clinic_id AND c.membership_id = m.id
         AND c.status = 'cancelled') AS retained_coverages,
      (SELECT count(*)::int FROM public.hi_sadt_requests s WHERE s.clinic_id = m.clinic_id AND s.membership_id = m.id
         AND s.status IN (${statusList(CLOSED_SADT)})) AS retained_sadt
      FROM public.hi_memberships m
      JOIN public.patients p ON p.id = m.patient_id AND p.clinic_id = m.clinic_id
     WHERE m.clinic_id = ${clinicId}::uuid
       AND (${!onlyAnonymized}::boolean OR p.anonymized_at IS NOT NULL)
       ${onlyIds}
     ORDER BY m.created_at, m.id
     LIMIT ${limit}::int`)) as unknown as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const membershipId = String(r.id);
    const patientId = String(r.patient_id);
    const held =
      (opts.holds?.patientIds?.has(patientId) ? 1 : 0) +
      (opts.holds?.membershipIds?.has(membershipId) ? 1 : 0);
    return {
      membershipId,
      patientId,
      patientAnonymized: r.anonymized === true,
      guides: Number(r.guides),
      openAuthorizations: Number(r.open_authorizations),
      activeCoverages: Number(r.active_coverages),
      openCopayments: Number(r.open_copayments),
      openSadtRequests: Number(r.open_sadt),
      holds: held,
      medicalRecordLink: false,
      retainedAuthorizations: Number(r.retained_authorizations),
      retainedCoverages: Number(r.retained_coverages),
      retainedSadtRequests: Number(r.retained_sadt),
    };
  });
}

/** Relatório dry-run da clínica: quais carteirinhas seriam elegíveis e o bloqueio de cada uma das outras. */
export async function cardMinimizationDryRunTx(
  tx: Tx,
  clinicId: string,
  now: Date,
  opts: Parameters<typeof readCardMinimizationFactsTx>[2] = {},
): Promise<CardMinimizationDryRun> {
  return cardMinimizationDryRun(await readCardMinimizationFactsTx(tx, clinicId, opts), now);
}
