/**
 * S6-A (requisito 41) — política do documento do usuário sem banco, e as garantias estruturais da 0173/0174 e dos
 * pontos de entrada. As provas com banco real estão em `scripts/security/user-identity-documents-db.ts` (S6-A) e
 * `health-insurance-glosses-payments-db.ts` (prova 17, data da resposta ao recurso).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ dbAdmin: {} }));
vi.mock('@/lib/audit/log', () => ({ logAudit: vi.fn() }));

const { decideUserDocument, maskCpfSuffix, registerMemberCpf, UserDocumentError } = await import(
  './user-document-service'
);

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('decideUserDocument (S6-A)', () => {
  it('fora do alcance TISS nada é exigido, mesmo sem documento', () => {
    expect(decideUserDocument({ inScope: false, hasCouncilProfile: false, hasCpf: false })).toEqual({
      required: false,
      kind: null,
      satisfied: true,
    });
  });
  it('no alcance, o profissional é identificado pelo conselho (nada novo é pedido)', () => {
    expect(decideUserDocument({ inScope: true, hasCouncilProfile: true, hasCpf: false })).toEqual({
      required: true,
      kind: 'council',
      satisfied: true,
    });
  });
  it('no alcance, quem não tem conselho precisa do CPF', () => {
    expect(decideUserDocument({ inScope: true, hasCouncilProfile: false, hasCpf: false }).satisfied).toBe(false);
    expect(decideUserDocument({ inScope: true, hasCouncilProfile: false, hasCpf: true })).toEqual({
      required: true,
      kind: 'cpf',
      satisfied: true,
    });
  });
  it('a máscara mostra só os 2 dígitos verificadores', () => {
    expect(maskCpfSuffix('25')).toBe('***.***.***-25');
  });
});

describe('registerMemberCpf recusa antes de qualquer acesso ao banco', () => {
  const base = { clinicId: 'c', memberId: 'm', actorUserId: 'a', requestContext: { ip: null, userAgent: null, requestId: 'r' } };
  it('CPF inválido, sem repetir o que foi digitado', async () => {
    const err = await registerMemberCpf({ ...base, cpf: '123.456.789-00', inScope: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UserDocumentError);
    expect((err as InstanceType<typeof UserDocumentError>).code).toBe('INVALID_CPF');
    expect((err as Error).message).not.toMatch(/123|789/u);
  });
  it('clínica fora do alcance: nenhum documento é pedido', async () => {
    const err = await registerMemberCpf({ ...base, cpf: '529.982.247-25', inScope: false }).catch((e: unknown) => e);
    expect((err as InstanceType<typeof UserDocumentError>).code).toBe('OUT_OF_SCOPE');
    expect((err as Error).message).not.toContain('529');
  });
});

describe('o CPF não vai para trilha, log nem resposta', () => {
  const service = read('src/contexts/health-insurance/internal/user-document-service.ts');
  it('a trilha registra só o tipo; nenhum console; a resposta é a máscara', () => {
    expect(service).not.toMatch(/console\./u);
    // Toda chamada de trilha leva no máximo `{ kind: 'cpf' }`: nada de dígitos, cifra, hash ou sufixo.
    const audits = [...service.matchAll(/logAudit\(tx, \{[\s\S]*?\n {6}\}\);/gu)].map((m) => m[0]);
    expect(audits.length).toBeGreaterThan(0);
    for (const call of audits) {
      expect(call).not.toMatch(/digits|args\.cpf|ciphertext|lookupHash|suffix/u);
      for (const m of call.matchAll(/(before|after): ([^\n]+),/gu)) {
        expect(m[2], m[0]).toMatch(/^(member\.has_cpf \? )?\{ kind: 'cpf' \}( : null)?$/u);
      }
    }
    expect(service).toMatch(/return \{ masked: maskCpfSuffix\(suffix\), replaced: member\.has_cpf \}/u);
  });
  it('a leitura de situação nunca seleciona a coluna cifrada', () => {
    const list = service.slice(service.indexOf('export async function listMemberDocumentStatus'));
    expect(list.slice(0, list.indexOf('\n}\n'))).not.toMatch(/ciphertext/u);
  });
});

describe('migration 0173 (S6-A)', () => {
  const m = read('drizzle/migrations/0173_user_identity_documents.sql').replace(/^\s*--.*$/gmu, '');
  it('confere duplicidade ANTES do índice e aborta sem corrigir nada', () => {
    const check = m.indexOf('HAVING count(*) > 1');
    const index = m.indexOf('CREATE UNIQUE INDEX hi_professional_profiles_council_key_uniq');
    expect(check).toBeGreaterThan(0);
    expect(index).toBeGreaterThan(check);
    expect(m).toMatch(/RAISE EXCEPTION 'S6-A: %/u);
    expect(m).not.toMatch(/^\s*(UPDATE|DELETE)\s/imu);
  });
  it('unicidade por clínica (S6-A), com o número normalizado por função IMMUTABLE', () => {
    expect(m).toMatch(/ON public\.hi_professional_profiles \(clinic_id, council, council_uf, public\.hi_council_number_key\(council_number\)\)/u);
    expect(m).toMatch(/hi_council_number_key\(p_number text\) RETURNS text\s+LANGUAGE sql IMMUTABLE/u);
    expect(m).toMatch(/user_identity_documents_scope_hash_uniq ON public\.user_identity_documents \(\s*\(coalesce\(clinic_id/u);
  });
  it('tabela só do service_role: RLS forçada sem política, sem grant a anon/authenticated', () => {
    expect(m).toMatch(/ALTER TABLE public\.user_identity_documents ENABLE ROW LEVEL SECURITY/u);
    expect(m).toMatch(/ALTER TABLE public\.user_identity_documents FORCE {1,2}ROW LEVEL SECURITY/u);
    expect(m).toMatch(/REVOKE ALL ON public\.user_identity_documents FROM PUBLIC, anon, authenticated/u);
    expect(m).toMatch(/GRANT SELECT, INSERT, UPDATE ON public\.user_identity_documents TO service_role;/u);
    expect(m).not.toMatch(/CREATE POLICY/u);
    expect(m).not.toMatch(/GRANT [^;]*user_identity_documents[^;]* TO (anon|authenticated)/u);
  });
  it('nenhuma coluna de CPF em claro; a cifrada recusa texto curto', () => {
    expect(m).not.toMatch(/\bcpf\s+text\b/iu);
    expect(m).toMatch(/char_length\(ciphertext\) BETWEEN 56 AND 200/u);
    expect(m).toMatch(/suffix ~ '\^\[0-9\]\{2\}\$'/u);
  });
});

describe('migration 0174 (data da resposta ao recurso)', () => {
  // Sem os comentários (o cabeçalho explica por que NÃO usa `current_date`).
  const m = read('drizzle/migrations/0174_hi_gloss_appeal_answer_date.sql').replace(/^\s*--.*$/gmu, '');
  it('compara com o "hoje" da clínica (não com current_date) e só olha answered_on novo ou alterado', () => {
    expect(m).toMatch(/NEW\.answered_on > public\.hi_clinic_today\(NEW\.clinic_id\)/u);
    expect(m).toMatch(/BEFORE INSERT OR UPDATE OF answered_on ON public\.hi_gloss_appeals/u);
    expect(m).toMatch(/NEW\.answered_on IS NOT DISTINCT FROM OLD\.answered_on/u);
    expect(m).not.toMatch(/current_date/iu);
    expect(m).not.toMatch(/^\s*(UPDATE|DELETE)\s/imu);
  });
  it('"hoje" da clínica: mesmo fuso padrão do app quando a clínica não é lida', () => {
    expect(m).toMatch(/coalesce\(c\.timezone, 'America\/Sao_Paulo'\)/u);
    expect(m).toMatch(/\(p_at AT TIME ZONE 'America\/Sao_Paulo'\)::date/u);
  });
});

describe('portão de Convênios (perfil TISS ligado)', () => {
  const actions = read('src/contexts/health-insurance/actions.ts');
  it('só confere o documento com o perfil ligado, depois da permissão e da clínica', () => {
    const gate = actions.slice(actions.indexOf('async function gate('));
    const body = gate.slice(0, gate.indexOf('\n}\n'));
    expect(body).toMatch(/requireCachedAnyPermission[\s\S]*requireClinicId[\s\S]*isTissProfileEnforced\(process\.env\) && !\(await memberHasDocument\(clinicId, user\.userId\)\)/u);
  });
});
