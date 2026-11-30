/**
 * S6-A (requisito 41 do Componente de Segurança e Privacidade da ANS) e a migration 0173, em Postgres DESCARTÁVEL,
 * com o código real (`user-document-service.ts`, `config-service.ts`). Dados sintéticos: CPFs gerados pelo dígito
 * verificador, nenhum dado real, nada de DEV nem de produção.
 *
 *  1. Atualização com dado legado: a 0173 sobre um banco em 0172 com registro de conselho repetido na mesma clínica
 *     (mesmo número escrito de outro jeito) ABORTA sem aplicar nada e sem mexer nas linhas; resolvida a duplicidade
 *     por uma pessoa, aplica (0173 e 0174).
 *  2. Conselho: o mesmo registro (normalizado) não identifica dois usuários da mesma clínica, contando o inativo, pelo
 *     banco e pela mensagem do serviço; em outra clínica é aceito (a exceção S6-A); outra UF é outra inscrição.
 *  3. CPF: registro e substituição pelo serviço; cifrado por clínica (a chave de outra clínica não abre), HMAC de
 *     busca por clínica (o mesmo CPF em duas clínicas não se associa), só 2 dígitos em claro, trilha sem o documento.
 *  4. Recusas do serviço, sem o CPF em nenhuma mensagem: inválido, fora do alcance, usuário de outra clínica,
 *     profissional com conselho, repetido na clínica (inclusive de usuário inativo).
 *  5. Banco: papéis da aplicação não leem nem gravam; CPF em claro recusado pela CHECK; o gatilho prende o documento
 *     ao usuário e à clínica dele; linha de plataforma só para o perfil sem clínica.
 *  6. Concorrência: dois registros simultâneos do mesmo CPF (e do mesmo conselho) na clínica → exatamente um entra.
 *  7. Situação por usuário e a checagem do portão (perfil TISS ligado): conselho, CPF, sem documento, suporte pela
 *     linha de plataforma, nada entre clínicas.
 *  8. Suporte da plataforma: registro do próprio CPF dentro da transação do super admin; perfil de clínica recusado.
 *  9. Reversão: a da 0174 não toca a 0173 e a da 0173 remove só os objetos dela (nenhuma linha de perfil TISS some);
 *     reaplicar depois funciona.
 *
 *   SECURITY_PG_BIN=... PORT=55654 NODE_OPTIONS=--conditions=react-server npx tsx scripts/security/user-identity-documents-db.ts
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { readMigrations, startScratchSchema } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55654);
const all = await readMigrations();
const m0173 = all.find((m) => m.file.startsWith('0173_'));
const m0174 = all.find((m) => m.file.startsWith('0174_'));
assert.ok(m0173 && m0174, '0173 e 0174 no journal');
const cluster = await startScratchSchema({
  port: PORT,
  maxConnections: 12,
  migrations: all.filter((m) => !/^017[34]_/u.test(m.file)),
});
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url)) throw new Error('não é o cluster local');
process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';
process.env.CRYPTO_SECRET_BACKEND = 'env';
process.env.CRYPTO_MASTER_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
process.env.CRYPTO_LOOKUP_SALT = Buffer.alloc(32, 9).toString('base64');

let passed = 0;
const pass = (msg: string) => {
  passed += 1;
  console.log(`PASS ${passed}: ${msg}`);
};
const rc = { ip: null, userAgent: null, requestId: randomUUID() };

/** CPF sintético válido a partir de 9 dígitos (calcula os verificadores). */
function makeCpf(base9: string): string {
  const d = base9.split('').map(Number);
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += d[i]! * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  d.push(dv(9));
  d.push(dv(10));
  return d.join('');
}
const fmt = (c: string) => `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;

try {
  // ── fixtures: duas clínicas, usuários sintéticos e um perfil de plataforma ──
  const SYS = randomUUID();
  async function user(clinicId: string | null, role: string, nome: string, ativo = true): Promise<string> {
    const id = randomUUID();
    await sql`insert into auth.users (id, email) values (${id}::uuid, ${`${id}@example.invalid`})`;
    await sql`insert into public.profiles (id, clinic_id, nome, role, ativo)
      values (${id}::uuid, ${clinicId}::uuid, ${nome}, ${role}::role_enum, ${ativo})`;
    return id;
  }
  async function clinic(label: string): Promise<string> {
    const id = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status) values (${id}::uuid, ${`s6-${id.slice(0, 12)}`}, ${`Clínica ${label}`}, 'active')`;
    return id;
  }
  const A = await clinic('A');
  const B = await clinic('B');
  const dA = await user(A, 'doctor', 'Médica A');
  const dA2 = await user(A, 'doctor', 'Médico A2');
  const dB = await user(B, 'doctor', 'Médica A também em B');
  const a1 = await user(A, 'attendant', 'Recepção A1');
  const a2 = await user(A, 'attendant', 'Recepção A2');
  const a3 = await user(A, 'attendant', 'Recepção A3 (inativa)', false);
  const a4 = await user(A, 'attendant', 'Recepção A4');
  const a5 = await user(A, 'attendant', 'Recepção A5');
  const g6 = await user(A, 'gestor', 'Gestão A6 (sem documento)');
  const b1 = await user(B, 'attendant', 'Recepção B1');
  const S = await user(null, 'super_admin', 'Suporte da plataforma');

  // ── 1. atualização com dado legado: duplicidade aborta a 0173 inteira ──
  await sql`insert into public.hi_professional_profiles (clinic_id, professional_id, council, council_number, council_uf, cbo)
    values (${A}::uuid, ${dA}::uuid, '06', '012345', '35', '225125'),
           (${A}::uuid, ${dA2}::uuid, '06', '12.345', '35', '225125')`;
  await assert.rejects(sql.unsafe(m0173!.body), /S6-A: 1 registro\(s\) de conselho repetido/u);
  const [after1] = await sql`select to_regclass('public.user_identity_documents') is null as no_table,
      to_regclass('public.hi_professional_profiles_council_key_uniq') is null as no_index,
      (select count(*)::int from public.hi_professional_profiles where clinic_id = ${A}::uuid) as rows,
      (select array_agg(council_number order by council_number) from public.hi_professional_profiles where clinic_id = ${A}::uuid) as numbers`;
  assert.deepEqual([after1!.no_table, after1!.no_index, after1!.rows, after1!.numbers], [true, true, 2, ['012345', '12.345']]);
  // A pessoa responsável corrige o cadastro errado (o segundo era outro número); a migration aplica.
  await sql`update public.hi_professional_profiles set council_number = '67890' where professional_id = ${dA2}::uuid`;
  await sql.unsafe(m0173!.body);
  await sql.unsafe(m0174!.body);
  const [sv] = await sql`select count(*)::int as n from public._schema_version
    where version in ('0173-user-identity-documents', '0174-hi-gloss-appeal-answer-date')`;
  assert.equal(sv!.n, 2);
  pass('0173 sobre banco em 0172 com o mesmo registro escrito de outro jeito (012345 × 12.345) aborta sem aplicar nada e sem mexer nas linhas; resolvida por uma pessoa, 0173 e 0174 aplicam');

  // ── 2. conselho: único por clínica (normalizado, contando inativo); outra clínica aceita ──
  const { withTenant } = await import('../../src/lib/db/tenant');
  const cfg = await import('../../src/contexts/health-insurance/internal/config-service');
  const [tv] = await sql`insert into public.tiss_terminology_versions (version, archive_url, archive_sha256, manifest_sha256)
    values ('202609', 'https://example.invalid/tuss.zip', ${'a'.repeat(64)}, ${'b'.repeat(64)}) returning id`;
  await sql`insert into public.tiss_terms (version_id, table_code, code, term, starts_on)
    values (${tv!.id}::uuid, '24', '225125', 'Médico clínico', '2010-01-01'),
           (${tv!.id}::uuid, '26', '06', 'Conselho Regional de Medicina (CRM)', '2010-01-01'),
           (${tv!.id}::uuid, '59', '35', 'São Paulo', '2010-01-01'),
           (${tv!.id}::uuid, '59', '33', 'Rio de Janeiro', '2010-01-01')`;
  const save = (clinicId: string, actor: string, professionalId: string, councilNumber: string, councilUf = '35') =>
    withTenant(clinicId, (tx) => cfg.saveProfessionalProfileTx(tx, clinicId, { professionalId, council: '06', councilNumber, councilUf, cbo: '225125' }), actor);
  for (const spelling of ['12345', '0012345', '12.345', '12 345']) {
    await assert.rejects(save(A, dA, dA2, spelling), (e: unknown) => {
      assert.equal((e as { code?: string }).code, 'COUNCIL_DUPLICATE', String(e));
      assert.match((e as Error).message, /já identifica outro usuário desta clínica/u);
      return true;
    });
  }
  await sql`update public.profiles set ativo = false where id = ${dA}::uuid`;
  await assert.rejects(save(A, dA2, dA2, '12345'), (e: unknown) => (e as { code?: string }).code === 'COUNCIL_DUPLICATE');
  await sql`update public.profiles set ativo = true where id = ${dA}::uuid`;
  await save(B, dB, dB, '12345');
  await save(A, dA2, dA2, '12345', '33');
  pass('registro no conselho único por clínica: 12345, 0012345, 12.345 e "12 345" recusados contra 012345 (também com o dono inativo), com mensagem clara; o mesmo registro em outra clínica entra (exceção S6-A); outra UF é outra inscrição');

  // ── 3. CPF: cifra por clínica, HMAC por clínica, máscara, trilha sem documento ──
  const svc = await import('../../src/contexts/health-insurance/internal/user-document-service');
  const crypto = await import('../../src/lib/crypto/encryption');
  const c1 = makeCpf('123456789');
  const c2 = makeCpf('987654321');
  const c3 = makeCpf('111444777');
  const c4 = makeCpf('390533447');
  assert.ok([c1, c2, c3, c4].every((c) => crypto.validateCpf(c)));
  const reg = (clinicId: string, memberId: string, cpf: string, inScope = true) =>
    svc.registerMemberCpf({ clinicId, memberId, cpf, inScope, actorUserId: dA, requestContext: rc });
  const r1 = await reg(A, a1, fmt(c1));
  assert.deepEqual(r1, { masked: `***.***.***-${c1.slice(9)}`, replaced: false });
  const [row1] = await sql`select ciphertext, lookup_hash, suffix, clinic_id from public.user_identity_documents where profile_id = ${a1}::uuid`;
  assert.ok(!String(row1!.ciphertext).includes(c1) && String(row1!.ciphertext).length >= 56);
  assert.equal(row1!.suffix, c1.slice(9));
  assert.equal(await crypto.decryptForTenant(A, String(row1!.ciphertext)), c1);
  await assert.rejects(crypto.decryptForTenant(B, String(row1!.ciphertext)));
  const r1b = await reg(A, a1, c2);
  assert.equal(r1b.replaced, true);
  const audits = await sql`select action, before, after from public.audit_events where resource_id = ${a1}::uuid order by created_at`;
  assert.deepEqual(audits.map((a) => a.action), ['health_insurance.user_document.registered', 'health_insurance.user_document.replaced']);
  const auditText = JSON.stringify(audits);
  assert.ok(![c1, c2, fmt(c1), c1.slice(9) + '"'].some((s) => auditText.includes(s)), 'trilha sem o documento');
  await reg(B, b1, c2);
  const hashes = await sql`select clinic_id, lookup_hash from public.user_identity_documents where profile_id in (${a1}::uuid, ${b1}::uuid)`;
  assert.equal(hashes.length, 2);
  assert.notEqual(hashes[0]!.lookup_hash, hashes[1]!.lookup_hash, 'o mesmo CPF em duas clínicas não se associa');
  pass('CPF registrado e substituído pelo serviço: cifrado (a chave de outra clínica não abre), só os 2 verificadores em claro, máscara ***.***.***-NN; o mesmo CPF em outra clínica tem HMAC diferente; trilha com o fato e o tipo, sem o documento');

  // ── 4. recusas, sem o CPF em nenhuma mensagem ──
  const refused = async (code: string, op: () => Promise<unknown>, secret: string) =>
    assert.rejects(op, (e: unknown) => {
      assert.equal((e as { code?: string }).code, code, String(e));
      assert.ok(!(e as Error).message.includes(secret) && !(e as Error).message.includes(fmt(secret)));
      return true;
    });
  await refused('INVALID_CPF', () => reg(A, a2, '123.456.789-00'), '12345678900');
  await refused('INVALID_CPF', () => reg(A, a2, '111.111.111-11'), '11111111111');
  await refused('OUT_OF_SCOPE', () => reg(A, a2, c3, false), c3);
  await refused('MEMBER_NOT_FOUND', () => reg(A, b1, c3), c3);
  await refused('HAS_COUNCIL', () => reg(A, dA, c3), c3);
  await refused('DUPLICATE', () => reg(A, a2, c2), c2);
  await reg(A, a3, c3);
  await refused('DUPLICATE', () => reg(A, a2, c3), c3);
  const [{ n: a2rows }] = (await sql`select count(*)::int as n from public.user_identity_documents where profile_id = ${a2}::uuid`) as unknown as [{ n: number }];
  assert.equal(a2rows, 0);
  pass('recusas sem o CPF na mensagem: dígito verificador errado, todos iguais, clínica fora do alcance TISS, usuário de outra clínica, profissional já identificado pelo conselho, CPF de outro usuário da clínica (também de usuária inativa); nada gravado');

  // ── 5. banco: papéis, CHECK, gatilho ──
  for (const role of ['authenticated', 'anon']) {
    await assert.rejects(
      sql.begin(async (t) => {
        await t.unsafe(`set local role ${role}`);
        await t`select count(*) from public.user_identity_documents`;
      }),
      /permission denied/u,
    );
    await assert.rejects(
      sql.begin(async (t) => {
        await t.unsafe(`set local role ${role}`);
        await t`insert into public.user_identity_documents (profile_id, clinic_id, lookup_hash, ciphertext, suffix, created_by, updated_by)
          values (${a2}::uuid, ${A}::uuid, ${'f'.repeat(64)}, ${'A'.repeat(56)}, '00', ${a2}::uuid, ${a2}::uuid)`;
      }),
      /permission denied/u,
    );
  }
  const insertRaw = (profileId: string, clinicId: string | null, ciphertext: string) =>
    sql`insert into public.user_identity_documents (profile_id, clinic_id, lookup_hash, ciphertext, suffix, created_by, updated_by)
      values (${profileId}::uuid, ${clinicId}::uuid, ${randomUUID().replace(/-/gu, '').padEnd(64, '0')}, ${ciphertext}, '00', ${SYS}::uuid, ${SYS}::uuid)`;
  await assert.rejects(insertRaw(a2, A, c4), /user_identity_documents_ciphertext_chk/u);
  await assert.rejects(insertRaw(a2, A, fmt(c4)), /user_identity_documents_ciphertext_chk/u);
  await assert.rejects(insertRaw(a2, B, 'A'.repeat(56)), /clínica do próprio usuário/u);
  await assert.rejects(insertRaw(a2, null, 'A'.repeat(56)), /clínica do próprio usuário/u);
  await assert.rejects(sql`update public.user_identity_documents set profile_id = ${a2}::uuid where profile_id = ${a1}::uuid`, /não muda de usuário/u);
  await assert.rejects(sql`update public.user_identity_documents set created_by = ${SYS}::uuid where profile_id = ${a1}::uuid`, /não muda de usuário/u);
  const [pol] = await sql`select relrowsecurity, relforcerowsecurity,
      (select count(*)::int from pg_policies where tablename = 'user_identity_documents') as policies
    from pg_class where oid = 'public.user_identity_documents'::regclass`;
  assert.deepEqual([pol!.relrowsecurity, pol!.relforcerowsecurity, pol!.policies], [true, true, 0]);
  pass('banco: authenticated e anon não leem nem gravam (RLS forçada, sem política); CPF em claro (com ou sem máscara) recusado pela CHECK; documento preso ao usuário e à clínica dele; não muda de dono nem de autor');

  // ── 6. concorrência ──
  const race = await Promise.allSettled([reg(A, a4, c4), reg(A, a5, c4)]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  const lost = race.find((r) => r.status === 'rejected') as PromiseRejectedResult;
  assert.equal((lost.reason as { code?: string }).code, 'DUPLICATE');
  const dB2 = await user(B, 'doctor', 'Médico B2');
  const dB3 = await user(B, 'doctor', 'Médico B3');
  const councilRace = await Promise.allSettled([save(B, dB2, dB2, '777'), save(B, dB3, dB3, '0777')]);
  assert.equal(councilRace.filter((r) => r.status === 'fulfilled').length, 1);
  pass('concorrência: dois registros simultâneos do mesmo CPF na clínica → um entra e o outro recebe "já identifica outro usuário"; o mesmo vale para dois perfis TISS simultâneos com o mesmo registro (777 × 0777)');

  // ── 7. situação por usuário e checagem do portão ──
  const status = await svc.listMemberDocumentStatus(A, true);
  const byId = new Map(status.map((s) => [s.memberId, s]));
  assert.equal(byId.get(dA)!.decision.kind, 'council');
  assert.equal(byId.get(a1)!.masked, `***.***.***-${c2.slice(9)}`);
  assert.equal(byId.get(g6)!.decision.satisfied, false);
  assert.equal(byId.get(a3)!.active, false);
  const outScope = await svc.listMemberDocumentStatus(A, false);
  assert.ok(outScope.every((s) => s.decision.required === false && s.masked === null));
  assert.equal(await svc.memberHasDocument(A, dA), true);
  assert.equal(await svc.memberHasDocument(A, a1), true);
  assert.equal(await svc.memberHasDocument(A, g6), false);
  assert.equal(await svc.memberHasDocument(B, a1), false);
  assert.equal(await svc.memberHasDocument(A, S), false);
  pass('situação por usuário: conselho, CPF mascarado, sem documento, inativo; fora do alcance nada é exigido nem mostrado; o portão (perfil ligado) reconhece conselho e CPF e não aceita documento de outra clínica');

  // ── 8. suporte da plataforma ──
  const { dbAdmin } = await import('../../src/lib/db');
  const platform = await dbAdmin.transaction((tx) => svc.registerPlatformStaffCpfTx(tx, { profileId: S, cpf: c3, actorUserId: S }));
  assert.equal(platform.masked, `***.***.***-${c3.slice(9)}`);
  const [prow] = await sql`select clinic_id, ciphertext from public.user_identity_documents where profile_id = ${S}::uuid`;
  assert.equal(prow!.clinic_id, null);
  assert.equal(await crypto.decryptForTenant(svc.PLATFORM_DOCUMENT_SCOPE, String(prow!.ciphertext)), c3);
  assert.equal(await svc.memberHasDocument(A, S), true);
  assert.deepEqual(await svc.readPlatformStaffDocumentMask(S), { installed: true, masked: `***.***.***-${c3.slice(9)}` });
  await assert.rejects(
    dbAdmin.transaction((tx) => svc.registerPlatformStaffCpfTx(tx, { profileId: g6, cpf: c3, actorUserId: g6 })),
    (e: unknown) => (e as { code?: string }).code === 'MEMBER_NOT_FOUND',
  );
  pass('suporte da plataforma: o super admin registra o próprio CPF (linha sem clínica, cifra e HMAC no escopo "platform", o mesmo CPF de uma usuária da clínica A não conflita); com ela o portão o reconhece nas clínicas; perfil de clínica recusado');

  // ── 9. reversão ──
  const [{ n: ppBefore }] = (await sql`select count(*)::int as n from public.hi_professional_profiles`) as unknown as [{ n: number }];
  await sql.unsafe(readFileSync('docs/convenios/migrations/0174_hi_gloss_appeal_answer_date.rollback.sql', 'utf8'));
  const [mid] = await sql`select to_regclass('public.user_identity_documents') is not null as t173,
      to_regprocedure('public.hi_clinic_today(uuid, timestamptz)') is null as no174`;
  assert.deepEqual([mid!.t173, mid!.no174], [true, true]);
  await sql.unsafe(readFileSync('docs/convenios/migrations/0173_user_identity_documents.rollback.sql', 'utf8'));
  const [gone] = await sql`select to_regclass('public.user_identity_documents') is null as t,
      to_regclass('public.hi_professional_profiles_council_key_uniq') is null as i,
      to_regprocedure('public.hi_council_number_key(text)') is null as f,
      (select count(*)::int from public.hi_professional_profiles) as pp,
      (select count(*)::int from public._schema_version where version in ('0173-user-identity-documents', '0174-hi-gloss-appeal-answer-date')) as sv`;
  assert.deepEqual([gone!.t, gone!.i, gone!.f, gone!.pp, gone!.sv], [true, true, true, ppBefore, 0]);
  // Banco sem a 0173 (Production antes da DDL, etapa A do release): leitura avisa, gravação recusa com mensagem clara.
  assert.equal(await svc.isUserDocumentSchemaInstalled(), false);
  assert.deepEqual(await svc.readPlatformStaffDocumentMask(S), { installed: false, masked: null });
  await assert.rejects(reg(A, g6, c4), (e: unknown) => (e as { code?: string }).code === 'NOT_INSTALLED');
  assert.equal(await svc.memberHasDocument(A, a1), false);
  await sql.unsafe(m0173!.body);
  await sql.unsafe(m0174!.body);
  pass(`reversão: a da 0174 deixa a 0173 intacta; a da 0173 remove tabela, gatilho, índice e função, sem perder nenhum dos ${ppBefore} perfis TISS; sem a 0173 a leitura avisa e a gravação recusa ("chega com o release"), sem quebrar; reaplicar 0173 e 0174 depois funciona`);

  console.log(`\nOK — ${passed}/9 provas da S6-A (0173) em Postgres descartável.`);
} finally {
  await cluster.stop();
}
