/**
 * Vagas de parceiro (T-ORI-03): 1 contador e 1 agência por clínica paga.
 *
 * Quantidade, elegibilidade, prazo, transições, trilha e idempotência são decididos pelo BANCO
 * (funções `parceiro_*`, migration 0177). Aqui ficam o interruptor de plataforma, a recusa de e-mail
 * de equipe e a tradução das negativas. Quem chama confere `manage:partners` antes.
 *
 * Retirar acesso (cancelar, suspender, revogar) e listar NUNCA dependem de flag, assinatura ou
 * situação da clínica. Abrir acesso (convidar, substituir, reativar) exige `parceiros` e
 * `parceiros_gestao` ligadas.
 *
 * Ainda não há envio de convite nem aceite (T-PAR-02): o convite nasce `convidado` e vence em 7 dias.
 */
import 'server-only';

import { createHash } from 'node:crypto';

import { sql } from 'drizzle-orm';

import type { PartnerKind } from '@/lib/auth/partner-capabilities';
import { hashForLookup, normalizeEmail } from '@/lib/crypto/encryption';
import { dbAdmin } from '@/lib/db';
import { withTenant } from '@/lib/db/tenant';
import { getPlatformSetting } from '@/lib/platform-settings';
import { assertTrialPaidFeature } from '@/lib/trial-access';
import { trialAccessErrorFrom } from '@/lib/trial-access/policy';

export const PARTNER_FLAG = 'parceiros';
export const PARTNER_MANAGEMENT_FLAG = 'parceiros_gestao';

export interface PartnerSeatRow {
  kind: PartnerKind;
  estado: 'disponivel' | 'convite_pendente' | 'ativo' | 'suspenso' | 'revogado' | 'convite_expirado';
  link_id: string | null;
  convidado_email: string | null;
  convite_expira_em: string | null;
  elegivel: boolean;
}

/** Ação que só retira acesso, ou a que o devolve (`reativar`). */
export type PartnerSeatChange = 'cancelar' | 'suspender' | 'reativar' | 'revogar';

interface PartnerCommand {
  clinicId: string;
  actorUserId: string;
  /** UUID gerado pela tela: repetir o mesmo pedido não repete o efeito. */
  idempotencyKey: string;
}

const MESSAGES = {
  closed: 'Os convites de contador e agência ainda não estão disponíveis.',
  email: 'Não foi possível convidar este e-mail. Use outro endereço.',
  QS001: 'Esta vaga já está ocupada. Atualize a página para ver quem está nela.',
  QS002: 'Contador e agência exigem uma assinatura paga e em dia.',
  QS003: 'Você não tem permissão para gerir contador e agência.',
  QS004: 'Esta ação não vale mais para este acesso. Atualize a página.',
  QS005: 'Não foi possível criar o convite. Tente novamente.',
  QS006: 'Este pedido já foi usado com outros dados. Atualize a página e tente de novo.',
} as const;

export class PartnerSeatError extends Error {
  constructor(readonly code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.name = 'PartnerSeatError';
  }
}

function isSqlStateOfSeats(value: unknown): value is Extract<keyof typeof MESSAGES, `QS${string}`> {
  return typeof value === 'string' && /^QS00[1-6]$/.test(value);
}

/** Só os SQLSTATE e constraints conhecidos viram mensagem; o resto sobe como falha. */
function translate(error: unknown): never {
  const trial = trialAccessErrorFrom(error);
  if (trial) throw trial;
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current && isSqlStateOfSeats(current.code)) {
      throw new PartnerSeatError(current.code);
    }
    current = 'cause' in current ? current.cause : null;
  }
  throw error;
}

/** Só `true` literal abre: ausência, erro de leitura ou valor estranho mantêm fechado. */
export async function isPartnerManagementOpen(): Promise<boolean> {
  const [partners, management] = await Promise.all([
    getPlatformSetting<unknown>(PARTNER_FLAG, false),
    getPlatformSetting<unknown>(PARTNER_MANAGEMENT_FLAG, false),
  ]);
  return partners === true && management === true;
}

/** Clínica suspensa ou sem plano pago é recusada pelo banco (QS002); o trial tem aviso próprio. */
async function assertOpensAccess(clinicId: string): Promise<void> {
  if (!(await isPartnerManagementOpen())) throw new PartnerSeatError('closed');
  await assertTrialPaidFeature(clinicId, 'partner_invites');
}

/**
 * Uma identidade é de equipe OU de parceiro, nunca das duas. A recusa é genérica de propósito: não
 * diz em que clínica o e-mail trabalha. dbAdmin porque a pergunta atravessa clínicas.
 */
async function assertNotStaffEmail(email: string): Promise<void> {
  const rows = (await dbAdmin.execute(sql`
    SELECT 1 FROM auth.users u JOIN public.profiles p ON p.id = u.id
     WHERE lower(u.email) = ${email} LIMIT 1`)) as unknown as unknown[];
  if (rows.length > 0) throw new PartnerSeatError('email');
}

/** O mesmo pedido gera o mesmo token; o banco guarda só o SHA-256 dele. */
async function inviteTokenSha256Hex(command: PartnerCommand): Promise<string> {
  const token = await hashForLookup(`partner-invite|${command.clinicId}|${command.idempotencyKey}`);
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export async function listPartnerSeats(
  clinicId: string,
  actorUserId: string,
): Promise<PartnerSeatRow[]> {
  const rows = (await withTenant(
    clinicId,
    (tx) =>
      tx.execute(sql`
        SELECT kind, estado, link_id::text AS link_id, convidado_email, convite_expira_em, elegivel
          FROM public.parceiro_vagas(${clinicId}::uuid)`),
    actorUserId,
  )) as unknown as Array<Omit<PartnerSeatRow, 'convite_expira_em'> & { convite_expira_em: unknown }>;
  return rows.map((row) => ({
    ...row,
    convite_expira_em: row.convite_expira_em
      ? new Date(row.convite_expira_em as string | Date).toISOString()
      : null,
  }));
}

export async function invitePartner(
  command: PartnerCommand & { kind: PartnerKind; email: string },
): Promise<void> {
  await assertOpensAccess(command.clinicId);
  const email = normalizeEmail(command.email);
  await assertNotStaffEmail(email);
  const tokenHex = await inviteTokenSha256Hex(command);
  await withTenant(
    command.clinicId,
    (tx) =>
      tx.execute(sql`
        SELECT public.parceiro_convite_criar(${command.clinicId}::uuid, ${command.kind}, ${email},
          decode(${tokenHex}, 'hex'), ${command.actorUserId}::uuid, ${command.idempotencyKey}::uuid)`),
    command.actorUserId,
  ).catch(translate);
}

/** Revoga o atual e reserva a vaga para o novo e-mail, na mesma transação do banco. */
export async function replacePartner(
  command: PartnerCommand & { linkId: string; email: string },
): Promise<void> {
  await assertOpensAccess(command.clinicId);
  const email = normalizeEmail(command.email);
  await assertNotStaffEmail(email);
  const tokenHex = await inviteTokenSha256Hex(command);
  await withTenant(
    command.clinicId,
    (tx) =>
      tx.execute(sql`
        SELECT public.parceiro_vaga_substituir(${command.clinicId}::uuid, ${command.linkId}::uuid,
          ${email}, decode(${tokenHex}, 'hex'), ${command.actorUserId}::uuid,
          ${command.idempotencyKey}::uuid)`),
    command.actorUserId,
  ).catch(translate);
}

export async function changePartnerSeat(
  command: PartnerCommand & { linkId: string; change: PartnerSeatChange },
): Promise<void> {
  if (command.change === 'reativar') await assertOpensAccess(command.clinicId);
  await withTenant(
    command.clinicId,
    (tx) =>
      tx.execute(sql`
        SELECT public.parceiro_vaga_mudar(${command.clinicId}::uuid, ${command.linkId}::uuid,
          ${command.change}, NULL, ${command.actorUserId}::uuid, ${command.idempotencyKey}::uuid)`),
    command.actorUserId,
  ).catch(translate);
}
