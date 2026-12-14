import { z } from 'zod';

export const recoveryStatus = z.enum([
  'aberto',
  'verificado',
  'aprovado',
  'executando',
  'executado',
  'recusado',
  'expirado',
]);
export type RecoveryStatus = z.infer<typeof recoveryStatus>;
const requestId = z.string().uuid();
const operation = z.enum(['aprovar', 'recusar', 'executar', 'retomar']);
const commandSchema = z.union([
  z.object({ operation: z.literal('abrir'), partnerUserId: z.string().uuid() }).strict(),
  z
    .object({
      operation: z.literal('verificar'),
      requestId,
      method: z.enum(['video', 'presencial']),
      verified: z.enum(['sim', 'nao']),
    })
    .strict(),
  z.object({ operation, requestId }).strict(),
]);
export type RecoveryCommand =
  | { operation: 'abrir'; partnerUserId: string }
  | { operation: 'verificar'; requestId: string; method: string; verified: 'sim' | 'nao' }
  | { operation: 'aprovar' | 'recusar' | 'executar' | 'retomar'; requestId: string };

export type RecoveryView = {
  requestId: string;
  status: RecoveryStatus;
  expiresAt: string | null;
  allowed: ReadonlyArray<Exclude<RecoveryCommand['operation'], 'abrir'>>;
};
export type PartnerMfaRecoveryState =
  | { outcome: 'inicial' }
  | { outcome: 'registrado'; request: RecoveryView }
  | { outcome: 'pendente'; request: RecoveryView & { status: 'executando' } }
  | { outcome: 'erro'; code: 'INVALIDO' | 'NEGADO' | 'EXPIRADO' | 'INDISPONIVEL' };

export class RecoveryDenied extends Error {}
export class RecoveryExpired extends Error {}

/** Não há campo livre. Descarta apenas os metadados de transporte do React. */
export function parseRecovery(form: FormData) {
  const fields = new Map<string, string>();
  for (const [name, value] of form) {
    if (name.startsWith('$ACTION_')) continue;
    if (typeof value !== 'string' || fields.has(name)) return null;
    fields.set(name, value);
  }
  const code = fields.get('stepUpCode');
  if (!code || !/^\d{6}$/u.test(code)) return null;
  fields.delete('stepUpCode');
  const parsed = commandSchema.safeParse(Object.fromEntries(fields));
  return parsed.success ? { command: parsed.data, code } : null;
}

export function allowedOperations(
  row: { status: RecoveryStatus; operator: string; approver: string | null; target: string },
  actor: string,
): RecoveryView['allowed'] {
  if (actor === row.target) return [];
  const first = actor === row.operator;
  switch (row.status) {
    case 'aberto':
      return first ? ['verificar', 'recusar'] : ['recusar'];
    case 'verificado':
      return first ? ['recusar'] : ['aprovar', 'recusar'];
    case 'aprovado':
      return first || actor === row.approver ? ['executar', 'recusar'] : [];
    case 'executando':
      return first || actor === row.approver ? ['retomar'] : [];
    default:
      return [];
  }
}
