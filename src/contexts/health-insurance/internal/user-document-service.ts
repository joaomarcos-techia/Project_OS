/**
 * S6-A — documento de identificação do usuário (requisito 41 do Componente de Segurança e Privacidade da ANS,
 * 202511): "toda pessoa usuária do sistema deverá ser vinculada minimamente a um documento de identificação
 * pessoal unívoco [...] o sistema não deve permitir a associação de um mesmo documento de identificação a dois
 * usuários no sistema."
 *
 * Diretriz do fundador (30/11/2026, variante S6-A): unicidade NO ÂMBITO DE CADA CLÍNICA. O profissional que atende
 * em clínicas distintas tem um usuário em cada (exceção controlada, pergunta 4 da consulta à ANS). Isso NÃO é
 * declaração de conformidade: é a escolha empresarial registrada, com a dúvida mantida na consulta.
 *
 * Política (mínimo necessário, LGPD art. 6º, III):
 *  - fora do alcance TISS (`tiss-scope.ts`), nenhum documento de usuário é pedido nem guardado;
 *  - no alcance, o profissional de saúde é identificado pelo registro no conselho que já está no perfil TISS
 *    (conselho, número e UF; índice único por clínica da 0173): nada novo é pedido a ele;
 *  - quem não tem registro no conselho (recepção, financeiro, gestão) informa o CPF, guardado CIFRADO por clínica
 *    (`encryptForTenant`), com HMAC de busca POR CLÍNICA (o mesmo CPF em duas clínicas gera hashes diferentes: o
 *    banco não associa identidades entre clínicas) e só os 2 dígitos verificadores em claro, para a máscara;
 *  - o CPF nunca vai para log, trilha, telemetria, URL ou mensagem de erro; a trilha registra só "documento
 *    registrado/substituído" e o tipo;
 *  - o CPF do paciente não é tocado por nada aqui (ele tem regra própria no cadastro de pacientes, onde é obrigatório).
 *
 * Acesso: a tabela `user_identity_documents` é só do `service_role` (RLS forçada sem política). Este é o comando
 * estreito: a action confere a permissão de quem administra Convênios ANTES; aqui, tudo fica preso a
 * `clinicId` + `memberId` da própria clínica, na mesma transação da trilha.
 */
import 'server-only';

import { sql, type SQL } from 'drizzle-orm';

import { logAudit } from '@/lib/audit/log';
import type { RequestContext } from '@/lib/audit/types';
import { encryptForTenant, hashForLookup, normalizeCpf, validateCpf } from '@/lib/crypto/encryption';
import { dbAdmin, type Tx } from '@/lib/db';

export type UserDocumentErrorCode =
  | 'INVALID_CPF'
  | 'MEMBER_NOT_FOUND'
  | 'OUT_OF_SCOPE'
  | 'HAS_COUNCIL'
  | 'DUPLICATE'
  | 'NOT_INSTALLED';

export class UserDocumentError extends Error {
  constructor(
    message: string,
    readonly code: UserDocumentErrorCode,
  ) {
    super(message);
    this.name = 'UserDocumentError';
  }
}

const NOT_INSTALLED_MESSAGE =
  'O registro de documentos de usuário chega com o release TISS (migration 0173) e ainda não está neste ambiente.';

/**
 * A 0173 está aplicada neste banco? O código pode chegar à Production ANTES da DDL do release (etapa A, código
 * inerte em 0168): sem a tabela, a tela avisa e as gravações recusam com mensagem clara, em vez de quebrar.
 */
export async function isUserDocumentSchemaInstalled(
  executor: { execute: (query: SQL) => Promise<unknown> } = dbAdmin,
): Promise<boolean> {
  const rows = (await executor.execute(
    sql`SELECT to_regclass('public.user_identity_documents') IS NOT NULL AS ok`,
  )) as unknown as Array<{ ok: boolean }>;
  return rows[0]?.ok === true;
}

export type UserDocumentKind = 'council' | 'cpf';

/** Situação do documento de UM usuário, pela política acima. Função pura (testada sem banco). */
export type UserDocumentDecision =
  | { required: false; kind: null; satisfied: true }
  | { required: true; kind: 'council'; satisfied: true }
  | { required: true; kind: 'cpf'; satisfied: boolean };

export function decideUserDocument(input: {
  /** Clínica no alcance do perfil de segurança TISS (`decideTissScope`). */
  inScope: boolean;
  /** Tem perfil TISS de profissional (conselho, número e UF) nesta clínica. */
  hasCouncilProfile: boolean;
  hasCpf: boolean;
}): UserDocumentDecision {
  if (!input.inScope) return { required: false, kind: null, satisfied: true };
  if (input.hasCouncilProfile) return { required: true, kind: 'council', satisfied: true };
  return { required: true, kind: 'cpf', satisfied: input.hasCpf };
}

/** HMAC de busca do CPF, com separação de domínio por clínica (`platform` para o perfil sem clínica). */
export async function cpfLookupHash(clinicId: string | null, cpfDigits: string): Promise<string> {
  return hashForLookup(`user-document:cpf:${clinicId ?? 'platform'}:${cpfDigits}`);
}

/** Máscara exibida a quem administra: só os 2 dígitos verificadores. */
export function maskCpfSuffix(suffix: string): string {
  return `***.***.***-${suffix}`;
}

function pgCode(e: unknown): { code: string | undefined; constraint: string | undefined } {
  const x = e as {
    code?: string;
    constraint_name?: string;
    cause?: { code?: string; constraint_name?: string };
  };
  return { code: x.code ?? x.cause?.code, constraint: x.constraint_name ?? x.cause?.constraint_name };
}

export interface RegisterMemberCpfArgs {
  clinicId: string;
  memberId: string;
  /** Digitado pela pessoa que administra; normalizado e validado aqui. Nunca sai deste escopo. */
  cpf: string;
  /** Alcance TISS da clínica, calculado pelo chamador (`readClinicTissFootprint` + `decideTissScope`). */
  inScope: boolean;
  actorUserId: string;
  requestContext: RequestContext;
}

/**
 * Registra (ou substitui) o CPF de um usuário SEM registro no conselho, numa clínica no alcance TISS. Recusa: CPF
 * inválido, clínica fora do alcance, usuário de outra clínica, profissional já identificado pelo conselho e CPF que
 * já identifica outro usuário desta clínica (ativo ou inativo: o requisito não distingue). Devolve só a máscara.
 */
export async function registerMemberCpf(args: RegisterMemberCpfArgs): Promise<{ masked: string; replaced: boolean }> {
  const digits = normalizeCpf(args.cpf);
  if (!validateCpf(digits)) throw new UserDocumentError('CPF inválido. Confira os 11 números.', 'INVALID_CPF');
  if (!args.inScope) {
    throw new UserDocumentError(
      'Esta clínica não trata dados do Padrão TISS: nenhum documento de usuário é pedido aqui.',
      'OUT_OF_SCOPE',
    );
  }
  if (!(await isUserDocumentSchemaInstalled())) throw new UserDocumentError(NOT_INSTALLED_MESSAGE, 'NOT_INSTALLED');
  const lookupHash = await cpfLookupHash(args.clinicId, digits);
  const ciphertext = await encryptForTenant(args.clinicId, digits);
  const suffix = digits.slice(9);
  try {
    return await dbAdmin.transaction(async (tx) => {
      const members = (await tx.execute(sql`
        SELECT p.id,
               EXISTS (SELECT 1 FROM public.hi_professional_profiles pp
                        WHERE pp.clinic_id = p.clinic_id AND pp.professional_id = p.id) AS has_council,
               EXISTS (SELECT 1 FROM public.user_identity_documents d WHERE d.profile_id = p.id) AS has_cpf
          FROM public.profiles p
         WHERE p.id = ${args.memberId}::uuid AND p.clinic_id = ${args.clinicId}::uuid
         FOR UPDATE OF p`)) as unknown as Array<{ id: string; has_council: boolean; has_cpf: boolean }>;
      const member = members[0];
      if (!member) throw new UserDocumentError('Usuário não encontrado nesta clínica.', 'MEMBER_NOT_FOUND');
      if (member.has_council) {
        throw new UserDocumentError(
          'Este profissional já é identificado pelo registro no conselho (perfil TISS). O CPF não é pedido.',
          'HAS_COUNCIL',
        );
      }
      await tx.execute(sql`
        INSERT INTO public.user_identity_documents
          (profile_id, clinic_id, kind, lookup_hash, ciphertext, suffix, created_by, updated_by)
        VALUES (${args.memberId}::uuid, ${args.clinicId}::uuid, 'cpf', ${lookupHash}, ${ciphertext}, ${suffix},
                ${args.actorUserId}::uuid, ${args.actorUserId}::uuid)
        ON CONFLICT (profile_id) DO UPDATE
          SET lookup_hash = EXCLUDED.lookup_hash, ciphertext = EXCLUDED.ciphertext, suffix = EXCLUDED.suffix,
              updated_by = EXCLUDED.updated_by`);
      // Trilha sem o documento: só o fato, o tipo e se substituiu um anterior.
      await logAudit(tx, {
        clinicId: args.clinicId,
        userId: args.actorUserId,
        action: member.has_cpf
          ? 'health_insurance.user_document.replaced'
          : 'health_insurance.user_document.registered',
        resourceType: 'profile',
        resourceId: args.memberId,
        before: member.has_cpf ? { kind: 'cpf' } : null,
        after: { kind: 'cpf' },
        requestContext: args.requestContext,
      });
      return { masked: maskCpfSuffix(suffix), replaced: member.has_cpf };
    });
  } catch (error) {
    const { code, constraint } = pgCode(error);
    if (code === '23505' && constraint === 'user_identity_documents_scope_hash_uniq') {
      throw new UserDocumentError(
        'Este CPF já identifica outro usuário desta clínica (ativo ou inativo). Um documento identifica um só ' +
          'usuário: reative o usuário existente em vez de cadastrar outro.',
        'DUPLICATE',
      );
    }
    throw error;
  }
}

/** Escopo da cifra e do HMAC da linha de PLATAFORMA (perfil sem clínica: o suporte que entra nas clínicas TISS). */
export const PLATFORM_DOCUMENT_SCOPE = 'platform';

/**
 * Suporte da plataforma (super admin, sem clínica): o requisito 41 também o alcança quando entra numa clínica no
 * alcance TISS. A linha fica com `clinic_id` NULL (o gatilho da 0173 confere que o perfil não tem clínica), cifrada
 * e com HMAC no escopo `platform`. Roda DENTRO de `superAdminAction` (a trilha fica em `super_admin_actions`, sem o
 * documento): o chamador passa a transação dele.
 */
export async function registerPlatformStaffCpfTx(
  tx: Tx,
  args: { profileId: string; cpf: string; actorUserId: string },
): Promise<{ masked: string; replaced: boolean }> {
  const digits = normalizeCpf(args.cpf);
  if (!validateCpf(digits)) throw new UserDocumentError('CPF inválido. Confira os 11 números.', 'INVALID_CPF');
  if (!(await isUserDocumentSchemaInstalled(tx))) throw new UserDocumentError(NOT_INSTALLED_MESSAGE, 'NOT_INSTALLED');
  const rows = (await tx.execute(sql`
    SELECT EXISTS (SELECT 1 FROM public.user_identity_documents d WHERE d.profile_id = p.id) AS has_cpf
      FROM public.profiles p
     WHERE p.id = ${args.profileId}::uuid AND p.clinic_id IS NULL AND p.role = 'super_admin'
     FOR UPDATE OF p`)) as unknown as Array<{ has_cpf: boolean }>;
  if (!rows[0]) throw new UserDocumentError('Perfil da plataforma não encontrado.', 'MEMBER_NOT_FOUND');
  const lookupHash = await cpfLookupHash(null, digits);
  const ciphertext = await encryptForTenant(PLATFORM_DOCUMENT_SCOPE, digits);
  const suffix = digits.slice(9);
  try {
    await tx.execute(sql`
      INSERT INTO public.user_identity_documents
        (profile_id, clinic_id, kind, lookup_hash, ciphertext, suffix, created_by, updated_by)
      VALUES (${args.profileId}::uuid, NULL, 'cpf', ${lookupHash}, ${ciphertext}, ${suffix},
              ${args.actorUserId}::uuid, ${args.actorUserId}::uuid)
      ON CONFLICT (profile_id) DO UPDATE
        SET lookup_hash = EXCLUDED.lookup_hash, ciphertext = EXCLUDED.ciphertext, suffix = EXCLUDED.suffix,
            updated_by = EXCLUDED.updated_by`);
  } catch (error) {
    const { code, constraint } = pgCode(error);
    if (code === '23505' && constraint === 'user_identity_documents_scope_hash_uniq') {
      throw new UserDocumentError('Este CPF já identifica outro perfil da plataforma.', 'DUPLICATE');
    }
    throw error;
  }
  return { masked: maskCpfSuffix(suffix), replaced: rows[0].has_cpf };
}

/** Máscara do documento de plataforma do próprio perfil (ou `null`). Nunca lê a coluna cifrada. */
export async function readPlatformStaffDocumentMask(
  profileId: string,
): Promise<{ installed: boolean; masked: string | null }> {
  if (!(await isUserDocumentSchemaInstalled())) return { installed: false, masked: null };
  const rows = (await dbAdmin.execute(sql`
    SELECT suffix FROM public.user_identity_documents
     WHERE profile_id = ${profileId}::uuid AND clinic_id IS NULL`)) as unknown as Array<{ suffix: string }>;
  return { installed: true, masked: rows[0] ? maskCpfSuffix(rows[0].suffix) : null };
}

export interface MemberDocumentStatus {
  memberId: string;
  name: string;
  role: string;
  active: boolean;
  decision: UserDocumentDecision;
  /** `***.***.***-12` quando o documento é CPF; o registro no conselho fica na tela do perfil TISS. */
  masked: string | null;
}

/**
 * Situação do documento de cada usuário da clínica (ativos e inativos), para quem administra Convênios. Nunca lê a
 * coluna cifrada: só a existência e os 2 dígitos da máscara.
 */
export async function listMemberDocumentStatus(
  clinicId: string,
  inScope: boolean,
): Promise<MemberDocumentStatus[]> {
  const rows = (await dbAdmin.execute(sql`
    SELECT p.id, p.nome, p.role::text AS role, (p.ativo AND p.deleted_at IS NULL) AS active,
           EXISTS (SELECT 1 FROM public.hi_professional_profiles pp
                    WHERE pp.clinic_id = p.clinic_id AND pp.professional_id = p.id) AS has_council,
           d.suffix
      FROM public.profiles p
      LEFT JOIN public.user_identity_documents d ON d.profile_id = p.id AND d.clinic_id = p.clinic_id
     WHERE p.clinic_id = ${clinicId}::uuid
     ORDER BY (p.ativo AND p.deleted_at IS NULL) DESC, p.nome`)) as unknown as Array<{
    id: string;
    nome: string;
    role: string;
    active: boolean;
    has_council: boolean;
    suffix: string | null;
  }>;
  return rows.map((r) => {
    const decision = decideUserDocument({
      inScope,
      hasCouncilProfile: r.has_council,
      hasCpf: r.suffix !== null,
    });
    return {
      memberId: r.id,
      name: r.nome,
      role: r.role,
      active: r.active,
      decision,
      masked: decision.kind === 'cpf' && r.suffix ? maskCpfSuffix(r.suffix) : null,
    };
  });
}

/**
 * O usuário da sessão tem documento? Usado só com o perfil TISS LIGADO (`TISS_SECURITY_PROFILE_ENFORCE`), para
 * negar operação de Convênios a quem ainda não foi vinculado a um documento. Sem a linha (pool indisponível,
 * usuário de outra clínica), responde `false`: a falta de leitura nunca libera.
 */
export async function memberHasDocument(clinicId: string, memberId: string): Promise<boolean> {
  try {
    // O suporte (perfil sem clínica) entrando na clínica vale pela linha de plataforma.
    const rows = (await dbAdmin.execute(sql`
      SELECT (EXISTS (SELECT 1 FROM public.hi_professional_profiles pp
                       WHERE pp.clinic_id = ${clinicId}::uuid AND pp.professional_id = ${memberId}::uuid)
           OR EXISTS (SELECT 1 FROM public.user_identity_documents d
                       WHERE d.profile_id = ${memberId}::uuid
                         AND (d.clinic_id = ${clinicId}::uuid OR d.clinic_id IS NULL))) AS ok`)) as unknown as Array<{
      ok: boolean;
    }>;
    return rows[0]?.ok === true;
  } catch {
    return false;
  }
}
