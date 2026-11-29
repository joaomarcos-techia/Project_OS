/**
 * B6 — retenção documental do Convênios em Postgres DESCARTÁVEL (cadeia do DEV), dados sintéticos:
 *
 *   1. inventário por paciente: guia, arquivo do lote (marcado como compartilhado), carteirinha ligada à guia;
 *      só metadados (nenhum conteúdo de guia, nenhum número de carteirinha);
 *   2. simulação de vencimento: hoje "dentro do prazo"; simulando 2033, "revisão humana" — e NENHUMA linha muda
 *      (guias, snapshots, arquivos, carteirinhas, eventos, recebíveis);
 *   3. trava: descarte de guia bloqueado (fundamento não confirmado), mesmo com prazo vencido e termo;
 *   4. isolamento: a sessão da clínica B não vê o inventário do paciente da A;
 *   5. paciente com guia continua bloqueado para exclusão física pelo banco (a guia retém o documento);
 *   6. dry-run da minimização da carteirinha (decisão do fundador de 29/11/2026): só a de paciente anonimizado sem
 *      guia, sem pendência e sem bloqueio é elegível; as outras saem com o motivo; NENHUMA linha muda;
 *   7. isolamento do dry-run: a sessão da clínica B não vê as carteirinhas da A;
 *   8. travas: execução da minimização recusada sem aprovação humana ou com a execução desligada; política de
 *      retenção com litígio ativo suspende a revisão e recusa o descarte;
 *   9. EXECUÇÃO (decisão 7 do fundador, 29/11/2026): só a elegível é apagada, com auditoria sem número, cifra, hash
 *      nem 4 últimos;
 *  10. protegidas ficam: guia, litígio, paciente ativo e autorização CANCELADA (a FK é ON DELETE CASCADE);
 *  11. idempotência (repetir não apaga nem audita de novo) e isolamento (id de outra clínica não alcança);
 *  12. concorrência: duas execuções simultâneas apagam uma vez; autorização gravada ao mesmo tempo faz esperar e
 *      bloquear;
 *  13. lote máximo, lista vazia, sem aprovação, execução desligada e a janela do dia na Production.
 *
 *   SECURITY_PG_BIN=... PORT=55606 NODE_OPTIONS=--conditions=react-server npx tsx scripts/security/health-insurance-retention-db.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import { readDevOrderChain } from './dev-order-chain';
import { startScratchSchema } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55606);
const chain = await readDevOrderChain();
const cluster = await startScratchSchema({ port: PORT, maxConnections: 8, migrations: chain });
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url))
  throw new Error('não é o cluster local');
process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';
process.env.CRYPTO_SECRET_BACKEND = 'env';
process.env.CRYPTO_MASTER_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
process.env.CRYPTO_LOOKUP_SALT = Buffer.alloc(32, 9).toString('base64');

const inv = await import('../../src/contexts/health-insurance/internal/retention-inventory');
const { assertDisposalAllowed, RetentionDisposalBlocked } =
  await import('../../src/lib/compliance/retention-catalog');
const { loadXmllintValidator } =
  await import('../../src/contexts/health-insurance/tiss/xml/xsd-validator');
const { loadHiFixtures, SYNTHETIC_CARD } = await import('./hi-fixtures');

const xsd = loadXmllintValidator();
if (!xsd) throw new Error('validador XSD do app indisponível (TISS_XMLLINT_WASM_DIR fora do CI)');
const objects = new Map<string, Uint8Array>();
const store = {
  async put(ref: string, bytes: Uint8Array) {
    objects.set(ref, bytes);
  },
  async get(ref: string) {
    return objects.get(ref)!;
  },
  async remove(ref: string) {
    objects.delete(ref);
  },
};
const fx = await loadHiFixtures(sql, { store, validateXsd: xsd });

let passed = 0;
const pass = (msg: string) => {
  passed += 1;
  console.log(`PASS ${passed}: ${msg}`);
};
async function counts() {
  const [r] = await sql`select
      (select count(*)::int from public.hi_guides) as guides,
      (select count(*)::int from public.hi_guide_snapshots) as snapshots,
      (select count(*)::int from public.hi_files) as files,
      (select count(*)::int from public.hi_memberships) as memberships,
      (select count(*)::int from public.hi_account_events) as events,
      (select count(*)::int from public.lancamentos) as lancamentos,
      (select count(*)::int from public.patients) as patients`;
  return r!;
}

try {
  await sql`GRANT SELECT ON public.clinics, public.profiles TO authenticated`;
  await fx.seedTerminology();
  const A = await fx.setupClinic('Retenção A');
  const B = await fx.setupClinic('Retenção B');
  const L = await fx.sentBatch(A, 1);
  const g = L.guides[0]!;
  const patientId = String(
    (await sql`select patient_id from public.hi_guides where id = ${g}::uuid`)[0]!.patient_id,
  );

  // ── 1. Inventário ─────────────────────────────────────────────────
  const today = new Date('2026-11-25T12:00:00Z');
  const i1 = await fx.asUser(A, (tx) =>
    inv.readPatientTissInventoryTx(tx, A.clinicId, patientId, today),
  );
  assert.deepEqual(
    i1.guides.map((x) => x.guideId),
    [g],
  );
  const batchXml = i1.files.find((f) => f.kind === 'batch_xml');
  assert.ok(batchXml, JSON.stringify(i1.files));
  assert.equal(batchXml.shared, true);
  assert.equal(batchXml.batchId, L.batchId);
  assert.match(batchXml.contentSha256, /^[0-9a-f]{64}$/u);
  assert.ok(i1.memberships.length >= 1 && i1.memberships.some((m) => m.linkedGuides >= 1));
  const serialized = JSON.stringify(i1);
  assert.ok(!serialized.includes(SYNTHETIC_CARD), 'o inventário não leva o número da carteirinha');
  assert.ok(!/cipher|encrypted/iu.test(serialized), 'o inventário não leva conteúdo cifrado');
  pass(
    `inventário do paciente: 1 guia, ${i1.files.length} arquivo(s) (XML do lote marcado como compartilhado, com SHA-256), carteirinha ligada à guia; nenhum conteúdo de guia nem número de carteirinha`,
  );

  // ── 2. Simulação de vencimento sem efeito colateral ───────────────
  const before = await counts();
  assert.equal(i1.guides[0]!.retention.status, 'dentro_do_prazo');
  assert.equal(i1.guides[0]!.retention.descarteAutorizado, false);
  const i2033 = await fx.asUser(A, (tx) =>
    inv.readPatientTissInventoryTx(tx, A.clinicId, patientId, new Date('2033-06-01T00:00:00Z')),
  );
  assert.equal(i2033.guides[0]!.retention.status, 'revisao_humana');
  assert.equal(i2033.guides[0]!.retention.descarteAutorizado, false);
  assert.match(i2033.guides[0]!.retention.motivo, /pendência/u);
  assert.deepEqual(await counts(), before);
  pass(
    `simulação: hoje "dentro do prazo" (até ${i1.guides[0]!.retention.elegivelEm?.slice(0, 10)}); em 2033 "revisão humana" com a pendência; nenhuma linha mudou (${JSON.stringify(before)})`,
  );

  // ── 3. Trava de descarte ──────────────────────────────────────────
  assert.throws(
    () =>
      assertDisposalAllowed({
        categoria: 'guia_tiss',
        marco: new Date('2020-01-01T00:00:00Z'),
        now: new Date('2040-01-01T00:00:00Z'),
        termo: { aprovadoPor: 'gestão', referencia: 'T-1' },
      }),
    RetentionDisposalBlocked,
  );
  pass(
    'trava: descarte de guia recusado por fundamento não confirmado, mesmo com prazo vencido e termo humano',
  );

  // ── 4. Isolamento ─────────────────────────────────────────────────
  const iB = await fx.asUser(B, (tx) =>
    inv.readPatientTissInventoryTx(tx, A.clinicId, patientId, today),
  );
  assert.deepEqual([iB.guides.length, iB.files.length, iB.memberships.length], [0, 0, 0]);
  pass(
    'isolamento: a sessão da clínica B, passando o id da clínica e do paciente da A, não vê guia, arquivo nem carteirinha',
  );

  // ── 5. O banco segura a exclusão física do paciente com guia ──────
  let refusal = 'aceita (ERRO)';
  try {
    await sql`delete from public.patients where id = ${patientId}::uuid`;
  } catch (e) {
    refusal = String((e as { code?: string }).code ?? 'erro');
  }
  assert.notEqual(refusal, 'aceita (ERRO)');
  assert.deepEqual(await counts(), before);
  pass(
    `paciente com guia: exclusão física recusada pelo banco (${refusal}); a guia e os arquivos ficam (o caminho LGPD anonimiza o cadastro)`,
  );

  // ── 6. Dry-run da minimização da carteirinha ──────────────────────
  const cardRpt =
    await import('../../src/contexts/health-insurance/internal/card-minimization-report');
  const cardMin = await import('../../src/lib/compliance/card-minimization');
  const policy = await import('../../src/lib/compliance/retention-policy');
  const newPatient = async (label: string, anonymized: boolean) => {
    const [pt] =
      await sql`insert into public.patients (clinic_id, nome, cpf_encrypted, cpf_hash, anonymized_at)
      values (${A.clinicId}::uuid, ${label}, 'ciphertext-de-teste', ${`hash-${label}-${Date.now()}`}, ${anonymized ? new Date('2026-11-20T00:00:00Z') : null}) returning id`;
    const [m] = await sql`insert into public.hi_memberships
        (clinic_id, patient_id, insurer_id, card_number_encrypted, card_number_hash, card_last4, created_by)
      values (${A.clinicId}::uuid, ${pt!.id}::uuid, ${A.insurerId}::uuid, 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
        ${(label + '0'.repeat(64)).replace(/[^0-9a-f]/gu, 'a').slice(0, 64)}, '9876', ${A.doctorId}::uuid) returning id`;
    return { patientId: String(pt!.id), membershipId: String(m!.id) };
  };
  await sql`update public.patients set anonymized_at = '2026-11-20T00:00:00Z' where id = ${patientId}::uuid`;
  const withGuideCard = String(
    (await sql`select membership_id from public.hi_guides where id = ${g}::uuid`)[0]!.membership_id,
  );
  const free = await newPatient('anonimizado-sem-guia', true);
  const held = await newPatient('anonimizado-com-litigio', true);
  const active = await newPatient('ativo-sem-guia', false);
  const beforeDry = await counts();
  const dry = await fx.asUser(A, (tx) =>
    cardRpt.cardMinimizationDryRunTx(tx, A.clinicId, today, {
      holds: { patientIds: new Set([held.patientId]) },
    }),
  );
  assert.equal(dry.executado, false);
  assert.deepEqual(dry.elegiveis, [free.membershipId]);
  const reasons = new Map(dry.bloqueadas.map((x) => [x.membershipId, x.bloqueios]));
  assert.deepEqual(reasons.get(withGuideCard), ['referenciada_por_guia']);
  assert.deepEqual(reasons.get(held.membershipId), ['bloqueio_ativo']);
  assert.equal(
    reasons.has(active.membershipId),
    false,
    'paciente ativo fica fora do escopo padrão',
  );
  const dryAll = await fx.asUser(A, (tx) =>
    cardRpt.cardMinimizationDryRunTx(tx, A.clinicId, today, { scope: 'all' }),
  );
  assert.deepEqual(
    new Map(dryAll.bloqueadas.map((x) => [x.membershipId, x.bloqueios])).get(active.membershipId),
    ['paciente_nao_anonimizado'],
  );
  assert.deepEqual(await counts(), beforeDry);
  const dryText = JSON.stringify([dry, dryAll]);
  assert.ok(
    !dryText.includes(SYNTHETIC_CARD) && !/AQAAAA|cipher/iu.test(dryText),
    'o relatório não leva número nem cifra da carteirinha',
  );
  pass(
    `dry-run da carteirinha: elegível só a do paciente anonimizado sem guia (${dry.elegiveis.length}); com guia → referenciada_por_guia; litígio → bloqueio_ativo; paciente ativo → paciente_nao_anonimizado; nenhuma linha mudou`,
  );

  // ── 7. Isolamento do dry-run ──────────────────────────────────────
  const dryB = await fx.asUser(B, (tx) =>
    cardRpt.cardMinimizationDryRunTx(tx, A.clinicId, today, { scope: 'all' }),
  );
  assert.equal(dryB.avaliadas, 0);
  pass(
    'isolamento: a sessão da clínica B, passando o id da clínica A, não avalia nenhuma carteirinha da A',
  );

  // ── 8. Travas da execução e da política ───────────────────────────
  const eligible = cardMin.evaluateCardMinimization({
    membershipId: free.membershipId,
    patientId: free.patientId,
    patientAnonymized: true,
    guides: 0,
    openAuthorizations: 0,
    activeCoverages: 0,
    openCopayments: 0,
    openSadtRequests: 0,
    holds: 0,
    medicalRecordLink: false,
  });
  assert.equal(eligible.elegivel, true);
  assert.throws(
    () =>
      cardMin.assertCardMinimizationAllowed(eligible, { approval: null, executionEnabled: true }),
    cardMin.CardMinimizationBlocked,
  );
  assert.throws(
    () =>
      cardMin.assertCardMinimizationAllowed(eligible, {
        approval: { approvedBy: 'gestão', reference: 'T-9' },
        executionEnabled: false,
      }),
    cardMin.CardMinimizationBlocked,
  );
  const litigio = {
    tipo: 'litigio' as const,
    referencia: 'processo sintético 0001',
    desde: new Date('2026-01-01T00:00:00Z'),
    ate: null,
    alcance: { patientId },
  };
  const ev = policy.evaluateDocumentRetention(
    { ref: g, classe: 'guia', ultimoEvento: new Date('2020-01-01T00:00:00Z'), patientId },
    { now: new Date('2040-01-01T00:00:00Z'), bloqueios: [litigio] },
  );
  assert.equal(ev.status, 'suspenso_por_bloqueio');
  assert.throws(() =>
    policy.assertDisposalAllowedUnderPolicy(
      { ref: g, classe: 'prontuario', ultimoEvento: new Date('2000-01-01T00:00:00Z'), patientId },
      {
        now: new Date('2040-01-01T00:00:00Z'),
        bloqueios: [litigio],
        termo: { aprovadoPor: 'gestão', referencia: 'T-1' },
      },
    ),
  );
  assert.deepEqual(await counts(), beforeDry);
  pass(
    'travas: minimização recusada sem aprovação e com a execução desligada; litígio ativo suspende a revisão da guia e recusa o descarte até do prontuário com prazo e termo',
  );

  // ── 9. Execução: só a elegível sai, com auditoria sem o número ─────
  const exec =
    await import('../../src/contexts/health-insurance/internal/card-minimization-execute');
  const { dbAdmin } = await import('../../src/lib/db');
  const gate = {
    approval: { approvedBy: 'fundador (prova sintética)', reference: 'B6 decisão 7 de 29/11/2026' },
    executionEnabled: cardMin.cardMinimizationExecutionEnabled({
      flag: 'true',
      vercelEnv: undefined,
      productionWindow: undefined,
      now: today,
    }).enabled,
  };
  const ctx = { ip: null, userAgent: null, requestId: 'b6-card-minimization-proof' };
  const runExec = (
    clinicId: string,
    membershipIds: string[],
    holds?: { patientIds: Set<string> },
  ) =>
    dbAdmin.transaction((tx) =>
      exec.executeCardMinimizationAdminTx(tx, clinicId, {
        ...gate,
        membershipIds,
        ...(holds ? { holds } : {}),
        actorUserId: null,
        now: today,
        requestContext: ctx,
      }),
    );
  const membershipExists = async (id: string) =>
    (await sql`select count(*)::int as n from public.hi_memberships where id = ${id}::uuid`)[0]!
      .n === 1;
  const auditFor = async (id: string) =>
    sql`select action, before, after from public.audit_events
         where resource_type = 'hi_membership' and resource_id = ${id} and action = ${exec.CARD_MINIMIZED_ACTION}`;
  // Anonimizado e sem pendência, mas com uma autorização CANCELADA: a FK é ON DELETE CASCADE, apagar levaria junto.
  const retainedAuth = await newPatient('anonimizado-autorizacao-cancelada', true);
  const [authRow] = await sql`insert into public.hi_authorizations
      (clinic_id, insurer_id, membership_id, guide_type, status, origin, created_by)
    values (${A.clinicId}::uuid, ${A.insurerId}::uuid, ${retainedAuth.membershipId}::uuid, 'consulta', 'cancelled',
      'manual', ${A.doctorId}::uuid) returning id`;
  const candidates = [
    free.membershipId,
    withGuideCard,
    held.membershipId,
    active.membershipId,
    retainedAuth.membershipId,
  ];
  const r1 = await runExec(A.clinicId, candidates, { patientIds: new Set([held.patientId]) });
  assert.deepEqual(r1.removidas, [free.membershipId]);
  assert.equal(await membershipExists(free.membershipId), false);
  const audit1 = await auditFor(free.membershipId);
  assert.equal(audit1.length, 1);
  const auditText = JSON.stringify(audit1);
  const auditValues: Array<[string, unknown]> = [];
  for (const row of audit1)
    for (const part of [row.before, row.after])
      for (const [k, v] of Object.entries((part ?? {}) as Record<string, unknown>))
        auditValues.push([k, v]);
  assert.ok(
    !auditText.includes(SYNTHETIC_CARD) &&
      !/AQAAAA/u.test(auditText) &&
      auditValues.every(([k, v]) => !/card|last4|hash|cipher|number/iu.test(k) && v !== '9876'),
    `a auditoria não leva número, cifra, hash nem 4 últimos: ${auditText}`,
  );
  assert.match(auditText, /B6 decisão 7/u);
  pass(
    'execução: só a carteirinha elegível foi apagada; 1 evento de auditoria com aprovação e referência, sem número, cifra, hash nem 4 últimos',
  );

  // ── 10. Registros protegidos ficam ────────────────────────────────
  const blocked = new Map(r1.bloqueadas.map((x) => [x.membershipId, x.bloqueios]));
  assert.deepEqual(blocked.get(withGuideCard), ['referenciada_por_guia']);
  assert.deepEqual(blocked.get(held.membershipId), ['bloqueio_ativo']);
  assert.deepEqual(blocked.get(active.membershipId), ['paciente_nao_anonimizado']);
  assert.deepEqual(blocked.get(retainedAuth.membershipId), ['autorizacao_retida']);
  for (const id of [
    withGuideCard,
    held.membershipId,
    active.membershipId,
    retainedAuth.membershipId,
  ])
    assert.equal(await membershipExists(id), true, `carteirinha protegida apagada: ${id}`);
  assert.equal(
    (
      await sql`select count(*)::int as n from public.hi_authorizations where id = ${authRow!.id}::uuid`
    )[0]!.n,
    1,
  );
  assert.equal(
    (await sql`select count(*)::int as n from public.hi_guides where id = ${g}::uuid`)[0]!.n,
    1,
  );
  pass(
    'protegidas: guia → referenciada_por_guia; litígio → bloqueio_ativo; paciente ativo → paciente_nao_anonimizado; autorização cancelada → autorizacao_retida (a cascata não acontece); guia e autorização intactas',
  );

  // ── 11. Idempotência e isolamento ─────────────────────────────────
  const beforeRepeat = await counts();
  const r2 = await runExec(A.clinicId, candidates, { patientIds: new Set([held.patientId]) });
  assert.deepEqual(r2.removidas, []);
  assert.deepEqual(r2.ausentes, [free.membershipId]);
  assert.equal((await auditFor(free.membershipId)).length, 1);
  const otherClinic = await newPatient('anonimizado-para-isolamento', true);
  const rB = await runExec(B.clinicId, [otherClinic.membershipId, withGuideCard]);
  assert.deepEqual([rB.removidas, rB.bloqueadas], [[], []]);
  assert.deepEqual(new Set(rB.ausentes), new Set([otherClinic.membershipId, withGuideCard]));
  assert.equal(await membershipExists(otherClinic.membershipId), true);
  assert.equal((await counts()).memberships, beforeRepeat.memberships + 1);
  pass(
    'idempotência: repetir a execução não apaga nem audita de novo (a já removida sai em "ausentes"); isolamento: com o id da clínica B, as carteirinhas da A ficam intactas',
  );

  // ── 12. Concorrência ──────────────────────────────────────────────
  const c1 = await newPatient('anonimizado-concorrencia-1', true);
  const c2 = await newPatient('anonimizado-concorrencia-2', true);
  const [e1, e2] = await Promise.all([
    runExec(A.clinicId, [c1.membershipId, c2.membershipId]),
    runExec(A.clinicId, [c2.membershipId, c1.membershipId]),
  ]);
  assert.deepEqual(
    [...e1!.removidas, ...e2!.removidas].sort(),
    [c1.membershipId, c2.membershipId].sort(),
  );
  assert.equal(
    (await auditFor(c1.membershipId)).length + (await auditFor(c2.membershipId)).length,
    2,
  );
  // Uma autorização gravada AO MESMO TEMPO: a FK dela trava a linha (KEY SHARE); a execução espera e, ao reler os
  // fatos, encontra a autorização e bloqueia.
  const c3 = await newPatient('anonimizado-concorrencia-3', true);
  let releaseInsert!: () => void;
  const insertHeld = new Promise<void>((resolve) => (releaseInsert = resolve));
  const writer = sql.begin(async (t) => {
    await t`insert into public.hi_authorizations (clinic_id, insurer_id, membership_id, guide_type, status, origin, created_by)
      values (${A.clinicId}::uuid, ${A.insurerId}::uuid, ${c3.membershipId}::uuid, 'consulta', 'cancelled', 'manual', ${A.doctorId}::uuid)`;
    await insertHeld;
  });
  await new Promise((r) => setTimeout(r, 200));
  const racing = runExec(A.clinicId, [c3.membershipId]);
  let waited = false;
  for (let i = 0; i < 50 && !waited; i++) {
    const [w] = await sql`select count(*)::int as n from pg_stat_activity
       where wait_event_type = 'Lock' and query ilike '%FOR UPDATE%'`;
    waited = w!.n > 0;
    if (!waited) await new Promise((r) => setTimeout(r, 100));
  }
  releaseInsert();
  await writer;
  const e3 = await racing;
  assert.ok(waited, 'a execução não esperou a trava da autorização concorrente');
  assert.deepEqual(e3.removidas, []);
  assert.deepEqual(e3.bloqueadas, [
    { membershipId: c3.membershipId, bloqueios: ['autorizacao_retida'] },
  ]);
  assert.equal(await membershipExists(c3.membershipId), true);
  pass(
    'concorrência: duas execuções simultâneas apagam cada carteirinha uma vez (2 auditorias); uma autorização gravada ao mesmo tempo faz a execução esperar a trava e bloquear (autorizacao_retida)',
  );

  // ── 13. Lote máximo, lista vazia e chaves ─────────────────────────
  const beforeGuards = await counts();
  const many = Array.from({ length: exec.MAX_CARD_MINIMIZATION_BATCH + 1 }, () =>
    crypto.randomUUID(),
  );
  await assert.rejects(runExec(A.clinicId, many), /acima do máximo/u);
  await assert.rejects(runExec(A.clinicId, []), /lista vazia/u);
  const c4 = await newPatient('anonimizado-portao', true);
  await assert.rejects(
    dbAdmin.transaction((tx) =>
      exec.executeCardMinimizationAdminTx(tx, A.clinicId, {
        approval: null,
        executionEnabled: true,
        membershipIds: [c4.membershipId],
        actorUserId: null,
        now: today,
        requestContext: ctx,
      }),
    ),
    /aprovação humana/u,
  );
  const prodOff = cardMin.cardMinimizationExecutionEnabled({
    flag: 'true',
    vercelEnv: 'production',
    productionWindow: undefined,
    now: today,
  });
  const prodYesterday = cardMin.cardMinimizationExecutionEnabled({
    flag: 'true',
    vercelEnv: 'production',
    productionWindow: 'janela-2026-11-24',
    now: today,
  });
  const prodToday = cardMin.cardMinimizationExecutionEnabled({
    flag: 'true',
    vercelEnv: 'production',
    productionWindow: 'janela-2026-11-25',
    now: today,
  });
  assert.deepEqual(
    [prodOff.reason, prodYesterday.reason, prodToday.enabled],
    ['production_sem_janela_do_dia', 'production_sem_janela_do_dia', true],
  );
  await assert.rejects(
    dbAdmin.transaction((tx) =>
      exec.executeCardMinimizationAdminTx(tx, A.clinicId, {
        ...gate,
        executionEnabled: prodOff.enabled,
        membershipIds: [c4.membershipId],
        actorUserId: null,
        now: today,
        requestContext: ctx,
      }),
    ),
    /execução desligada/u,
  );
  assert.equal(await membershipExists(c4.membershipId), true);
  assert.deepEqual(await counts(), {
    ...beforeGuards,
    memberships: beforeGuards.memberships + 1,
    patients: beforeGuards.patients + 1,
  });
  pass(
    `travas: lote de ${many.length} e lista vazia recusados antes de ler; sem aprovação ou com a execução desligada nada muda; na Production a chave só liga com a janela do dia (sem janela ou com a de ontem: desligada)`,
  );

  console.log(`\n${passed}/13 provas de retenção (B6) passaram.`);
  assert.equal(passed, 13);
  await dbAdmin.$client.end({ timeout: 5 });
} finally {
  await cluster.stop();
}
