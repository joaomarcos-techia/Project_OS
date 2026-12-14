/**
 * Vagas de parceiro (T-ORI-03): 1 contador e 1 agência por clínica paga.
 *
 * Quantidade, elegibilidade, prazo, transições, trilha e idempotência são decididos pelo BANCO
 * (funções `parceiro_*`, migration 0177). Aqui ficam o interruptor de plataforma, a recusa de e-mail
 * de equipe e a tradução das negativas. Quem chama confere `manage:partners` antes.
 *
 * Retirar acesso (cancelar, suspender, revogar) e listar NUNCA dependem de flag, assinatura ou
 * situação da clínica. Abrir acesso (convidar, reenviar, substituir, reativar) exige `parceiros` e
 * `parceiros_gestao` ligadas.
 *
 * O convite nasce `convidado` e vence em 7 dias. O pedido de e-mail entra no outbox na MESMA
 * transação (X-03) e o envio acontece depois do commit: se falhar, a vaga continua reservada e a
 * fila tenta de novo com o mesmo link e a mesma chave no provedor. O aceite mora em `partner-accept`.
 */
import 'server-only';

import { createHash } from 'node:crypto';

import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { PARTNER_FLAG } from '@/lib/auth/partner-account';
import type { PartnerKind } from '@/lib/auth/partner-capabilities';
import { hashForLookup, normalizeEmail } from '@/lib/crypto/encryption';
import { dbAdmin } from '@/lib/db';
import { withTenant } from '@/lib/db/tenant';
import type { Tx } from '@/lib/db';
import { sendTransactionalEmail } from '@/lib/email/resend';
import { renderPartnerInviteEmail } from '@/lib/email/templates/partner-invite';
import { createPartnerInviteUrl, resolveAuthLinkOrigin } from '@/lib/http/application-url';
import { logger } from '@/lib/observability/logger';
import { publishEvent } from '@/lib/outbox/publish';
import { getPlatformSetting } from '@/lib/platform-settings';
import { assertTrialPaidFeature } from '@/lib/trial-access';
import { trialAccessErrorFrom } from '@/lib/trial-access/policy';

import { IDENTITY_EVENTS, type PartnerMfaRecoveredPayload } from '../events';
import { retirePartnerLogins } from './partner-reconcile';

export { PARTNER_FLAG };
export const PARTNER_MANAGEMENT_FLAG = 'parceiros_gestao';

export interface PartnerSeatRow {
  kind: PartnerKind;
  estado:
    | 'disponivel'
    | 'convite_pendente'
    | 'ativo'
    | 'suspenso'
    | 'revogado'
    | 'convite_expirado';
  link_id: string | null;
  convidado_email: string | null;
  convite_expira_em: string | null;
  elegivel: boolean;
  /** Início do histórico visível (aaaa-mm-dd); 1900-01-01 é todo o histórico. */
  acesso_desde: string | null;
  /** Versão do vínculo: a substituição só vale sobre o que a tela mostrou. */
  versao: number | null;
}

/** DJ-21: as três escolhas do convite. O banco calcula a data. */
export type PartnerHistory = 'mes_atual' | 'doze_meses' | 'tudo';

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
  delivery: 'O e-mail do convite não saiu.',
  QS001: 'Esta vaga já está ocupada. Atualize a página para ver quem está nela.',
  QS002: 'Contador e agência exigem uma assinatura paga e em dia.',
  QS003: 'Você não tem permissão para gerir contador e agência.',
  QS004: 'Esta ação não vale mais para este acesso. Atualize a página.',
  QS005: 'Não foi possível criar o convite. Tente novamente.',
  QS006: 'Este pedido já foi usado com outros dados. Atualize a página e tente de novo.',
  QS008: 'O acesso mudou desde que você abriu esta tela. Feche, confira e confirme de novo.',
} as const;

export class PartnerSeatError extends Error {
  constructor(readonly code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.name = 'PartnerSeatError';
  }
}

function isSqlStateOfSeats(value: unknown): value is Extract<keyof typeof MESSAGES, `QS${string}`> {
  return typeof value === 'string' && /^QS00[1-68]$/.test(value);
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

/** Pedido de e-mail: a chave do comando basta para refazer o token na hora do envio. */
export interface PartnerInviteRequest {
  clinicId: string;
  requestKey: string;
}

const requestOf = (command: PartnerCommand): PartnerInviteRequest => ({
  clinicId: command.clinicId,
  requestKey: command.idempotencyKey,
});

/** O mesmo pedido gera o mesmo token; o banco guarda só o SHA-256 dele. */
async function inviteToken(
  request: PartnerInviteRequest,
): Promise<{ token: string; sha256Hex: string }> {
  const token = await hashForLookup(`partner-invite|${request.clinicId}|${request.requestKey}`);
  return { token, sha256Hex: createHash('sha256').update(token, 'utf8').digest('hex') };
}

/** Na mesma transação da vaga: ou os dois ficam, ou nenhum. */
function queueInviteEmail(tx: Tx, command: PartnerCommand): Promise<void> {
  return publishEvent(tx, {
    clinicId: command.clinicId,
    eventType: IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED,
    payload: { requestKey: command.idempotencyKey },
    idempotencyKey: command.idempotencyKey,
  });
}

/**
 * A fila já terminou este pedido? A tela só diz que enviou com `processed`: logo após uma falha o
 * evento fica em espera e a nova tentativa não roda nada, o que não é o mesmo que ter saído.
 */
export async function isPartnerInviteSent(request: PartnerInviteRequest): Promise<boolean> {
  const rows = await withTenant(request.clinicId, (tx) =>
    tx.execute(sql`
      SELECT 1 FROM public.outbox
       WHERE clinic_id = ${request.clinicId}::uuid
         AND event_type = ${IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED}
         AND idempotency_key = ${request.requestKey} AND status = 'processed'`),
  );
  return rows.length > 0;
}

/**
 * Consumo da fila. Só envia se o convite deste token ainda está aberto: convite cancelado,
 * substituído, reenviado ou aceito nesse meio tempo não gera e-mail. Falha de envio sobe para a
 * fila tentar de novo.
 */
export async function deliverPartnerInvite(request: PartnerInviteRequest): Promise<void> {
  const invite = await inviteToken(request);
  const rows = (await dbAdmin.execute(sql`
    SELECT c.nome, l.kind, l.convidado_email AS email FROM public.clinic_partner_links l
      JOIN public.clinics c ON c.id = l.clinic_id
     WHERE l.convite_token_sha256 = decode(${invite.sha256Hex}, 'hex')
       AND l.clinic_id = ${request.clinicId}::uuid AND l.status = 'convidado'`)) as unknown as Array<{
    nome: string;
    kind: PartnerKind;
    email: string;
  }>;
  const link = rows[0];
  if (!link) return;
  try {
    const message = renderPartnerInviteEmail({
      inviteUrl: createPartnerInviteUrl(invite.token),
      expectedOrigin: resolveAuthLinkOrigin() ?? '',
      clinicName: link.nome,
      kind: link.kind,
    });
    await sendTransactionalEmail({
      to: link.email,
      ...message,
      idempotencyKey: `partner-invite/${request.requestKey}`,
    });
  } catch (error) {
    // Sem o destinatário e sem o link: só o tipo da falha.
    logger.error('identity.partner_invite.email_failed', {
      clinicId: request.clinicId,
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    throw new PartnerSeatError('delivery');
  }
}

export async function listPartnerSeats(
  clinicId: string,
  actorUserId: string,
): Promise<PartnerSeatRow[]> {
  const rows = (await withTenant(
    clinicId,
    (tx) =>
      tx.execute(sql`
        SELECT kind, estado, link_id::text AS link_id, convidado_email, convite_expira_em, elegivel,
               acesso_desde::text AS acesso_desde, versao
          FROM public.parceiro_vagas(${clinicId}::uuid)`),
    actorUserId,
  )) as unknown as Array<
    Omit<PartnerSeatRow, 'convite_expira_em'> & { convite_expira_em: unknown }
  >;
  return rows.map((row) => ({
    ...row,
    convite_expira_em: row.convite_expira_em
      ? new Date(row.convite_expira_em as string | Date).toISOString()
      : null,
  }));
}

export async function invitePartner(
  command: PartnerCommand & { kind: PartnerKind; email: string; history: PartnerHistory },
): Promise<void> {
  await assertOpensAccess(command.clinicId);
  const email = normalizeEmail(command.email);
  await assertNotStaffEmail(email);
  const invite = await inviteToken(requestOf(command));
  await withTenant(
    command.clinicId,
    async (tx) => {
      await tx.execute(sql`
        SELECT public.parceiro_convite_criar(${command.clinicId}::uuid, ${command.kind}, ${email},
          decode(${invite.sha256Hex}, 'hex'), ${command.actorUserId}::uuid,
          ${command.idempotencyKey}::uuid, ${command.history})`);
      await queueInviteEmail(tx, command);
    },
    command.actorUserId,
  ).catch(translate);
}

/**
 * Recolhe o login de banco de quem ficou sem vínculo (C9) e tira o nome dele da conta. Roda depois do commit: o
 * acesso já caiu, porque cada função do portal confere o vínculo na chamada. Uma falha aqui não desfaz a retirada;
 * o cron diário repete.
 */
async function retireLogins(): Promise<void> {
  try {
    await retirePartnerLogins();
  } catch (error) {
    logger.error('identity.partner_seats.login_retire_failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
  }
}

/** Revoga o atual e reserva a vaga para o novo e-mail, na mesma transação do banco. */
export async function replacePartner(
  command: PartnerCommand & {
    linkId: string;
    email: string;
    history: PartnerHistory;
    version: number;
  },
): Promise<void> {
  await assertOpensAccess(command.clinicId);
  const email = normalizeEmail(command.email);
  await assertNotStaffEmail(email);
  const invite = await inviteToken(requestOf(command));
  await withTenant(
    command.clinicId,
    async (tx) => {
      await tx.execute(sql`
        SELECT public.parceiro_vaga_substituir(${command.clinicId}::uuid, ${command.linkId}::uuid,
          ${email}, decode(${invite.sha256Hex}, 'hex'), ${command.actorUserId}::uuid,
          ${command.idempotencyKey}::uuid, ${command.history}, ${command.version}::integer)`);
      await queueInviteEmail(tx, command);
    },
    command.actorUserId,
  ).catch(translate);
  await retireLogins();
}

/** Link novo para o mesmo convite: o anterior deixa de valer e o prazo não muda. */
export async function resendPartnerInvite(
  command: PartnerCommand & { linkId: string },
): Promise<void> {
  await assertOpensAccess(command.clinicId);
  const invite = await inviteToken(requestOf(command));
  await withTenant(
    command.clinicId,
    async (tx) => {
      await tx.execute(sql`
        SELECT public.parceiro_convite_reenviar(${command.clinicId}::uuid, ${command.linkId}::uuid,
          decode(${invite.sha256Hex}, 'hex'), ${command.actorUserId}::uuid,
          ${command.idempotencyKey}::uuid)`);
      await queueInviteEmail(tx, command);
    },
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
  if (command.change === 'revogar') await retireLogins();
}

/** Aviso sem dado de outra clínica, sem endereço na fila. Reconfere o vínculo na entrega. */
export async function deliverPartnerRecoveryNotice(
  clinicId: string,
  { requestId, recipient }: PartnerMfaRecoveredPayload,
): Promise<void> {
  const partner = recipient === 'partner';
  const [account] =
    await dbAdmin.execute(sql`SELECT partner_id FROM partner_internal.mfa_recovery_requests
   WHERE id=${requestId}::uuid AND status='executado'`);
  if (!account) throw new Error('partner_mfa.request_not_completed');
  const target = z.string().uuid().parse(account.partner_id);
  if (!partner) {
    const active = await dbAdmin.execute(sql`SELECT 1 FROM public.clinic_partner_links
     WHERE clinic_id=${clinicId}::uuid AND user_id=${target}::uuid AND status='ativo' LIMIT 1`);
    if (!active.length) return;
  }
  const recipients = await dbAdmin.execute(
    partner
      ? sql`SELECT id,email FROM auth.users WHERE id=${target}::uuid AND deleted_at IS NULL`
      : sql`SELECT u.id,u.email FROM public.profiles p JOIN auth.users u ON u.id=p.id
      WHERE p.clinic_id=${clinicId}::uuid AND p.role='owner' AND p.ativo
        AND p.deleted_at IS NULL AND p.invite_accepted_at IS NOT NULL AND u.deleted_at IS NULL`,
  );
  if (!recipients.length) throw new Error('partner_mfa.recipient_unavailable');
  const text = partner
    ? 'O suporte removeu o autenticador da sua conta de parceiro e encerrou as sessões anteriores. Entre no Qoro e cadastre um novo autenticador. Se não reconhece o pedido, contate o suporte imediatamente.'
    : 'O suporte redefiniu o segundo fator de uma conta de parceiro vinculada à sua clínica. Confira a atividade no Qoro. Se não reconhecer a alteração, revogue o acesso e contate o suporte.';
  for (const user of recipients) {
    const id = z.string().uuid().parse(user.id);
    const email = z.string().email().safeParse(user.email);
    if (!email.success) throw new Error('partner_mfa.invalid_recipient');
    await sendTransactionalEmail({
      to: email.data,
      subject: 'Qoro | Recuperação do segundo fator de parceiro',
      text,
      html: `<p>${text}</p>`,
      idempotencyKey: `partner-mfa/${requestId}/${recipient}/${clinicId}/${id}`,
    });
  }
}
