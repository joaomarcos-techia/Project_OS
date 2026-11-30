/**
 * S5 — prova OPERACIONAL do selo diário no DEV (bucket privado `audit-seals` criado pelo fundador em 29/11/2026).
 * Mesmo código do cron (`runDailySeal`, `supabaseAuditSealStore`, `requestVerifiedTimeStamp`), contra:
 *   - o banco do DEV, SÓ LEITURA (`BEGIN READ ONLY` por consulta, conferido por `transaction_read_only`);
 *   - o bucket `audit-seals` do DEV, com a chave administrativa do DEV;
 *   - autoridades de carimbo RFC 3161 reais (DigiCert e Sectigo, gratuitas);
 *   - a segunda cópia por e-mail pelo Resend do DEV, para o destino `AUDIT_SEAL_COPY_TO`.
 * Recusa rodar se qualquer endereço apontar para a Production. Nada grava no banco. Só resumos SHA-256 e tokens.
 *
 * Provas: bucket privado; RLS e políticas do Storage; leitura anônima e gravação anônima recusadas; selo do dia
 * guardado, lido de volta e reconferido (assinatura, enunciado, cadeias, banco de agora); adulteração detectada (linha
 * alterada ou inserida num dia selado, arquivo editado, resumo trocado); falha do bucket na leitura e na gravação;
 * recuperação; falha da segunda cópia; duas execuções simultâneas. Os cenários de falha usam `proof/<execução>/...`
 * (mesmo bucket, mesma identidade) e são apagados no fim, o que também mostra o limite: o administrador da plataforma
 * apaga objetos. Por isso a integridade vem do carimbo de terceiro e da segunda cópia, não do bucket.
 *
 *   AUDIT_SEAL_PROOF_DATABASE_URL=... NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SECRET_KEY=... \
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... RESEND_API_KEY=... EMAIL_FROM=... AUDIT_SEAL_COPY_TO=... \
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/ops/audit-seal-dev-proof.ts [--no-email]
 *
 * Saída: uma linha por prova e o JSON entre `S5_DEV_PROOF_BEGIN/END` (sem segredo, sem e-mail). Código 0 = todas PASS.
 */
import { randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import postgres from 'postgres';

const DEV_REF = 'pqhkirrszzpwezdaqrai';
const PROD_REF = 'shlcbxawrxuaebazuiue';
const DB_URL = process.env.AUDIT_SEAL_PROOF_DATABASE_URL ?? '';
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const SECRET = process.env.SUPABASE_SECRET_KEY ?? '';
const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const NO_EMAIL = process.argv.includes('--no-email');
for (const [name, v] of [
  ['AUDIT_SEAL_PROOF_DATABASE_URL', DB_URL],
  ['NEXT_PUBLIC_SUPABASE_URL', SB_URL],
] as const) {
  if (!v.includes(DEV_REF) || v.includes(PROD_REF)) {
    console.error(`${name} não é o DEV: nada foi feito`);
    process.exit(2);
  }
}
if (!SECRET || !PUBLISHABLE) {
  console.error(
    'faltam SUPABASE_SECRET_KEY e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY do DEV; nada foi feito',
  );
  process.exit(2);
}
// O env do app (importado pelos módulos abaixo) precisa enxergar só o DEV.
for (const key of Object.keys(process.env))
  if (key.startsWith('DATABASE_URL')) delete process.env[key];
Object.assign(process.env, {
  DATABASE_URL: DB_URL,
  SUPABASE_PROJECT_ENV: 'dev',
  LOG_LEVEL: 'error',
});

const { ANCHOR_TRAILS } = await import('../../src/lib/db/audit-anchor');
const { checkSeal } = await import('../../src/lib/db/audit-anchor-seal');
const { runDailySeal, recheckSealedDays, dailySealCopyText } =
  await import('../../src/lib/db/audit-anchor-daily');
const { requestVerifiedTimeStamp, tokenFromResponse, verifyTimeStampToken } =
  await import('../../src/lib/db/audit-anchor-tsp');
const { supabaseAuditSealStore, AUDIT_SEALS_BUCKET } =
  await import('../../src/lib/storage/audit-seals');
type AnchorQuery = import('../../src/lib/db/audit-anchor').AnchorQuery;
type DailySealFile = import('../../src/lib/db/audit-anchor-daily').DailySealFile;

const TSA = ['http://timestamp.digicert.com', 'http://timestamp.sectigo.com'];
const RUN = `proof/${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
const results: Array<{ id: string; ok: boolean; detail: string }> = [];
const check = (id: string, ok: boolean, detail: string) => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`);
};

const sql = postgres(DB_URL, { max: 2, prepare: false, idle_timeout: 5, connect_timeout: 20 });
let readOnlySeen = 0;
const readOnlyQuery: AnchorQuery = async (text, params) =>
  (await sql.begin('read only', async (tx) => {
    const [ro] = await tx.unsafe(`SELECT current_setting('transaction_read_only') AS ro`);
    if (ro?.ro !== 'on') throw new Error('a transação não está em modo só leitura');
    readOnlySeen += 1;
    return tx.unsafe(text, params as never[]);
  })) as unknown as ReadonlyArray<Record<string, unknown>>;

const admin: SupabaseClient = createClient(SB_URL, SECRET, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anon: SupabaseClient = createClient(SB_URL, PUBLISHABLE, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const store = (prefix?: string, bucket?: string) =>
  supabaseAuditSealStore(() => admin, {
    ...(prefix ? { prefix } : {}),
    ...(bucket ? { bucket } : {}),
  });
const timestamp = (url: string, digest: string) => requestVerifiedTimeStamp(url, digest);

const emails: string[] = [];
async function emailCopy(file: DailySealFile): Promise<void> {
  if (NO_EMAIL) throw new Error('envio desligado nesta execução (--no-email)');
  const to = process.env.AUDIT_SEAL_COPY_TO?.trim() ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(to)) throw new Error('segunda cópia sem destino válido');
  const { sendWithResend } = await import('../../src/lib/email/resend');
  const text = dailySealCopyText(file);
  const r = await sendWithResend(
    {
      to,
      subject: `Qoro DEV — selo diário da trilha de auditoria (${file.day}) — prova S5`,
      text,
      html: `<pre style="white-space:pre-wrap;font-family:monospace">${text
        .replace(/&/gu, '&amp;')
        .replace(/</gu, '&lt;')
        .replace(/>/gu, '&gt;')}</pre>`,
      idempotencyKey: `audit-seal-dev-proof:${file.day}:${RUN.slice(-8)}`,
    },
    { apiKey: process.env.RESEND_API_KEY ?? '', from: process.env.EMAIL_FROM ?? '' },
  );
  emails.push(r.providerMessageId);
}

function verifyFileTokens(file: DailySealFile): string[] {
  const problems: string[] = [];
  for (const t of file.seal.tokens) {
    try {
      verifyTimeStampToken(tokenFromResponse(Buffer.from(t.response, 'base64')), file.seal.digest);
    } catch (err) {
      problems.push(
        `${t.tsa}: ${err instanceof Error ? ((err as { code?: string }).code ?? err.message) : 'erro'}`,
      );
    }
  }
  return problems;
}

const now = new Date();
let mainFile: DailySealFile | null = null;
try {
  // ── 1. bucket e identidade ──────────────────────────────────────────────────────
  const { data: bucket, error: be } = await admin.storage.getBucket(AUDIT_SEALS_BUCKET);
  check(
    'bucket_privado',
    !be && bucket?.public === false,
    be
      ? 'bucket não encontrado'
      : `public=${bucket?.public}, limite=${bucket?.file_size_limit ?? 'sem'}, tipos=${JSON.stringify(bucket?.allowed_mime_types ?? null)}`,
  );
  const rls = (await readOnlyQuery(
    `SELECT c.relname, c.relrowsecurity AS rls FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'storage' AND c.relname IN ('objects', 'buckets') ORDER BY 1`,
    [],
  )) as Array<{ relname: string; rls: boolean }>;
  check('rls_storage', rls.length === 2 && rls.every((r) => r.rls === true), JSON.stringify(rls));
  const policies = (await readOnlyQuery(
    `SELECT policyname, cmd, roles::text AS roles, coalesce(qual, '') AS qual, coalesce(with_check, '') AS wc
       FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' ORDER BY 1`,
    [],
  )) as Array<{ policyname: string; cmd: string; roles: string; qual: string; wc: string }>;
  const opening = policies.filter((p) => {
    const expr = `${p.qual} ${p.wc}`;
    return expr.includes(AUDIT_SEALS_BUCKET) || !expr.includes('bucket_id');
  });
  check(
    'politicas_nao_abrem_audit_seals',
    opening.length === 0,
    `${policies.length} política(s) em storage.objects; nenhuma cita audit-seals nem vale para todos os buckets` +
      (opening.length ? ` — ABREM: ${opening.map((p) => p.policyname).join(', ')}` : ''),
  );

  // ── 2. selo do dia, com o caminho do cron ───────────────────────────────────────
  const daily = store();
  const outcome = await runDailySeal({
    query: readOnlyQuery,
    ...daily,
    copy: emailCopy,
    timestamp,
    tsaUrls: TSA,
    now,
  });
  check(
    'selo_diario',
    outcome.status === 'sealed' || outcome.status === 'already_sealed',
    JSON.stringify(outcome),
  );
  check(
    'banco_so_leitura',
    readOnlySeen > 0,
    `${readOnlySeen} consultas, todas com transaction_read_only=on`,
  );
  if (outcome.status === 'sealed')
    check(
      'segunda_copia_email',
      NO_EMAIL ? outcome.copyFailed : !outcome.copyFailed && emails.length === 1,
      NO_EMAIL
        ? 'envio desligado nesta execução'
        : `Resend aceitou (id ${emails[0] ?? '—'}); entrega a confirmar pelo destinatário`,
    );

  // ── 3. leitura de volta e reconferência ─────────────────────────────────────────
  mainFile = (await daily.recent(1))[0] ?? null;
  check(
    'leitura_de_volta',
    Boolean(mainFile),
    mainFile ? `daily/${mainFile.day}.json` : 'nenhum selo',
  );
  if (mainFile) {
    const tokenProblems = verifyFileTokens(mainFile);
    check(
      'carimbos_conferidos_de_novo',
      mainFile.seal.tokens.length > 0 && tokenProblems.length === 0,
      `${mainFile.seal.tokens.length} token(s); ${mainFile.verified.map((v) => `${v.signer} ${v.genTime}`).join(' | ')}${tokenProblems.length ? ` — ${tokenProblems.join('; ')}` : ''}`,
    );
    const files = ANCHOR_TRAILS.map((t) => mainFile!.anchors[t.id] ?? []).filter(
      (f) => f.length > 0,
    );
    const findings = checkSeal(mainFile.seal, files);
    check(
      'selo_estrutural',
      findings.length === 0,
      findings.length ? JSON.stringify(findings) : 'enunciado, resumo e cadeias conferem',
    );
    const div = await recheckSealedDays(readOnlyQuery, [mainFile]);
    check(
      'banco_de_agora_bate',
      div.length === 0,
      div.length ? JSON.stringify(div) : 'os dias selados refeitos do banco batem',
    );

    // ── 4. adulteração ────────────────────────────────────────────────────────────
    const sealedDay = mainFile.day;
    const trail = ANCHOR_TRAILS[0]!;
    const sealedCount = mainFile.anchors[trail.id]?.find((a) => a.day === sealedDay)?.count ?? 0;
    const tampered: AnchorQuery = async (text, params) => {
      const rows = [...(await readOnlyQuery(text, params))];
      if (text.includes(trail.table) && params?.[0] === sealedDay) {
        // Evento sintético: alterado (se o dia tem linhas) ou inserido com data retroativa (se não tem).
        if (rows.length > 0) rows[0] = { h: 'f'.repeat(64) };
        else rows.push({ h: 'e'.repeat(64) });
      }
      return rows;
    };
    const tamperDiv = await recheckSealedDays(tampered, [mainFile]);
    check(
      'adulteracao_detectada',
      tamperDiv.some((d) => d.trail === trail.id && d.day === sealedDay),
      `${sealedCount > 0 ? 'linha alterada' : 'linha inserida com data retroativa'} em ${trail.id} ${sealedDay}: ${tamperDiv.length} divergência(s)`,
    );
    const edited: DailySealFile = JSON.parse(JSON.stringify(mainFile));
    const firstAnchors = edited.anchors[trail.id]!;
    firstAnchors[firstAnchors.length - 1]!.digest = 'a'.repeat(64);
    const editFindings = checkSeal(
      edited.seal,
      ANCHOR_TRAILS.map((t) => edited.anchors[t.id] ?? []).filter((f) => f.length > 0),
    );
    check(
      'arquivo_editado_detectado',
      editFindings.length > 0,
      JSON.stringify(editFindings.map((f) => f.kind)),
    );
    let swapRejected = false;
    try {
      verifyTimeStampToken(
        tokenFromResponse(Buffer.from(mainFile.seal.tokens[0]!.response, 'base64')),
        'b'.repeat(64),
      );
    } catch {
      swapRejected = true;
    }
    check(
      'resumo_trocado_recusado_pelo_carimbo',
      swapRejected,
      'o token não vale para outro resumo',
    );
  }

  // ── 5. falhas, recuperação e concorrência (pasta própria, apagada no fim) ───────
  // Bucket inexistente: o Storage pode recusar a listagem (a execução falha alto) ou devolver lista vazia (então a
  // gravação falha). Nos dois casos, nada pode ser selado, guardado nem enviado.
  let missingOutcome = 'lançou erro na listagem';
  let copiedOnMissingBucket = false;
  let missingSealed = false;
  try {
    const o = await runDailySeal({
      query: readOnlyQuery,
      ...store(`${RUN}/sem-bucket`, 'audit-seals-ausente-prova'),
      copy: async () => {
        copiedOnMissingBucket = true;
      },
      timestamp,
      tsaUrls: TSA,
      now,
    });
    missingSealed = o.status === 'sealed' || o.status === 'already_sealed';
    missingOutcome = `${o.status}${'reason' in o ? `/${o.reason}` : ''}`;
  } catch {
    // falha alta: aceitável
  }
  check(
    'falha_bucket_inexistente',
    !missingSealed && !copiedOnMissingBucket,
    `bucket inexistente → ${missingOutcome}; nada selado nem enviado`,
  );

  const writeFail = store(`${RUN}/gravacao`);
  let copiedOnStoreFailure = false;
  const failed = await runDailySeal({
    query: readOnlyQuery,
    recent: writeFail.recent,
    store: async () => {
      throw new Error('armazenamento fora do ar (simulado)');
    },
    copy: async () => {
      copiedOnStoreFailure = true;
    },
    timestamp,
    tsaUrls: TSA,
    now,
  });
  check(
    'falha_bucket_gravacao',
    failed.status === 'failed' && failed.reason === 'store' && !copiedOnStoreFailure,
    `${failed.status}/${'reason' in failed ? failed.reason : '—'}; segunda cópia não enviada`,
  );
  let recoveryCopies = 0;
  const recovered = await runDailySeal({
    query: readOnlyQuery,
    ...writeFail,
    copy: async () => {
      recoveryCopies += 1;
    },
    timestamp,
    tsaUrls: TSA,
    now,
  });
  const [recoveredFile] = await writeFail.recent(1);
  check(
    'recuperacao',
    recovered.status === 'sealed' &&
      recoveryCopies === 1 &&
      Boolean(recoveredFile) &&
      verifyFileTokens(recoveredFile!).length === 0,
    `a execução seguinte selou e guardou ${recoveredFile ? `${RUN}/gravacao/${recoveredFile.day}.json` : '—'}`,
  );

  const copyFail = store(`${RUN}/copia`);
  const cf = await runDailySeal({
    query: readOnlyQuery,
    ...copyFail,
    copy: async () => {
      throw new Error('provedor de e-mail fora do ar (simulado)');
    },
    timestamp,
    tsaUrls: TSA,
    now,
  });
  const [cfFile] = await copyFail.recent(1);
  check(
    'falha_segunda_copia',
    cf.status === 'sealed' && cf.copyFailed === true && Boolean(cfFile),
    'o selo principal fica guardado e a falha da cópia é relatada (copyFailed)',
  );

  const conc = store(`${RUN}/concorrencia`);
  let concCopies = 0;
  const both = await Promise.all(
    [0, 1].map(() =>
      runDailySeal({
        query: readOnlyQuery,
        ...conc,
        copy: async () => {
          concCopies += 1;
        },
        timestamp,
        tsaUrls: TSA,
        now,
      }),
    ),
  );
  const { data: concObjs } = await admin.storage
    .from(AUDIT_SEALS_BUCKET)
    .list(`${RUN}/concorrencia`);
  const statuses = both.map((o) => o.status).sort();
  check(
    'execucoes_simultaneas',
    statuses.join(',') === 'already_sealed,sealed' &&
      concCopies === 1 &&
      (concObjs ?? []).length === 1,
    `${statuses.join(' + ')}; ${concCopies} cópia; ${(concObjs ?? []).length} objeto (o Storage recusou sobrescrever)`,
  );

  // ── 6. acesso anônimo ────────────────────────────────────────────────────────────
  if (mainFile) {
    const { data: anonBlob, error: anonErr } = await anon.storage
      .from(AUDIT_SEALS_BUCKET)
      .download(`daily/${mainFile.day}.json`);
    check(
      'anonimo_nao_le',
      Boolean(anonErr) && !anonBlob,
      anonErr ? 'download recusado' : 'LEU o selo',
    );
    const { data: anonList } = await anon.storage.from(AUDIT_SEALS_BUCKET).list('daily');
    check(
      'anonimo_nao_lista',
      (anonList ?? []).length === 0,
      `${(anonList ?? []).length} objeto(s) visíveis`,
    );
  }
  const { error: anonUp } = await anon.storage
    .from(AUDIT_SEALS_BUCKET)
    .upload(`${RUN}/anonimo.json`, '{}', { contentType: 'application/json', upsert: false });
  check('anonimo_nao_grava', Boolean(anonUp), anonUp ? 'gravação recusada' : 'GRAVOU');
} finally {
  // Limpeza da pasta de prova (o administrador apaga: limite registrado, nada de imutabilidade absoluta).
  const removed: string[] = [];
  for (const sub of ['gravacao', 'copia', 'concorrencia', 'sem-bucket']) {
    const { data } = await admin.storage.from(AUDIT_SEALS_BUCKET).list(`${RUN}/${sub}`);
    const paths = (data ?? []).map((o) => `${RUN}/${sub}/${o.name}`);
    if (paths.length) {
      const { error } = await admin.storage.from(AUDIT_SEALS_BUCKET).remove(paths);
      if (!error) removed.push(...paths);
    }
  }
  const { data: leftover } = await admin.storage.from(AUDIT_SEALS_BUCKET).list(RUN);
  check(
    'limpeza_e_limite_do_administrador',
    (leftover ?? []).every((o) => !o.name.endsWith('.json')),
    `${removed.length} objeto(s) de prova apagados pela chave administrativa (por isso a integridade vem do carimbo e da 2ª cópia)`,
  );
  await sql.end({ timeout: 5 });
  const summary = {
    sha: process.env.GIT_SHA ?? null,
    at: now.toISOString(),
    environment: 'dev',
    project_ref: DEV_REF,
    bucket: AUDIT_SEALS_BUCKET,
    tsa: TSA,
    run_prefix: RUN,
    daily_seal: mainFile
      ? {
          path: `daily/${mainFile.day}.json`,
          digest: mainFile.seal.digest,
          heads: mainFile.seal.heads,
          verified: mainFile.verified,
        }
      : null,
    email_copy: NO_EMAIL ? 'desligado' : emails.length ? 'aceito pelo Resend (DEV)' : 'não enviado',
    results,
  };
  console.log('S5_DEV_PROOF_BEGIN');
  console.log(JSON.stringify(summary, null, 2));
  console.log('S5_DEV_PROOF_END');
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} PASS`);
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
}
