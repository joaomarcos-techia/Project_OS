/**
 * P4.7-b — importação HISTÓRICA com convênio pela tela real (`/agenda/importar`), no Preview do #55 contra o DEV com a
 * 0169 (`hi_historical_coverages`) aplicada. Dados sintéticos das clínicas `e2e-hi-*` (`hi-dev-e2e-fixture.ts setup`).
 *
 *   P47-1. a gestora importa um JSON com uma linha de convênio (registro ANS e, se houver, o código do plano da
 *          operadora sintética) e uma particular: a tela confirma "só como histórico (sem guia e sem cobrança)"; no
 *          banco, o lote tem os 2 atendimentos e 1 referência histórica com a operadora e o plano certos;
 *          NENHUMA guia, pendência, cobrança de coparticipação ou lançamento nasce desses atendimentos;
 *   P47-2. idempotência: o MESMO pedido reenviado (mesma chave) não cria outro lote nem outro atendimento;
 *   P47-3. isolamento: a gestora de OUTRA clínica, usando os ids e o registro ANS da clínica A, é recusada e nada é
 *          gravado na clínica dela nem na A (a recusa em trial e a do módulo desligado estão no harness da 0169).
 *
 * O banco é só LIDO (transação READ ONLY), e só o DEV (o ref da URL é conferido; a Production é recusada).
 *
 *   E2E_BASE_URL=<preview do #55> E2E_HI_ACCOUNTS=<contas.json da fixture> E2E_P47_DATABASE_URL=<URL do DEV>
 *   VERCEL_AUTOMATION_BYPASS_SECRET=… npx playwright test e2e/convenios-p47-historico-preview.spec.ts
 *
 * Logins: 2 por rodada (gestora da paga e gestora da trial), abaixo do limite do S8.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect, test, type Browser, type Page } from '@playwright/test';
import postgres from 'postgres';

import { vercelBypassHeaders } from './vercel-bypass';

const DEV_REF = 'pqhkirrszzpwezdaqrai';
const PROD_REF = 'shlcbxawrxuaebazuiue';
const env = (k: string) => process.env[k];
const REQUIRED = ['E2E_BASE_URL', 'E2E_HI_ACCOUNTS', 'E2E_P47_DATABASE_URL'];
test.skip(
  REQUIRED.some((k) => !env(k)),
  `requer ${REQUIRED.join(', ')}`,
);
test.describe.configure({ mode: 'serial', timeout: 240_000 });

type Account = { email: string; password: string; userId: string; clinic: string; role: string };
const accounts = env('E2E_HI_ACCOUNTS')
  ? (JSON.parse(readFileSync(env('E2E_HI_ACCOUNTS')!, 'utf8')) as Record<string, Account>)
  : ({} as Record<string, Account>);
const dbUrl = env('E2E_P47_DATABASE_URL') ?? '';
if (dbUrl && (!dbUrl.includes(DEV_REF) || dbUrl.includes(PROD_REF)))
  throw new Error('E2E_P47_DATABASE_URL não é o DEV: recusado');

const sql = dbUrl ? postgres(dbUrl, { max: 1, prepare: false, connect_timeout: 45 }) : null;
const read = <T>(fn: (tx: postgres.TransactionSql) => Promise<T>) =>
  sql!.begin('read only', async (tx) => {
    const [ro] = await tx`select current_setting('transaction_read_only') as ro`;
    if (ro?.ro !== 'on') throw new Error('leitura fora de READ ONLY');
    return fn(tx);
  }) as Promise<T>;

const RUN = randomBytes(4).toString('hex');
const SOURCE = `E2E P4.7 ${RUN}`;

type Scenario = {
  clinicId: string;
  doctorId: string;
  patientId: string;
  procedureId: string;
  registroAns: string;
  insurerId: string;
  planCode: string | null;
  planId: string | null;
};

async function scenario(account: Account): Promise<Scenario> {
  return read(async (tx) => {
    const [p] = await tx`select clinic_id from public.profiles where id = ${account.userId}::uuid`;
    const clinicId = String(p!.clinic_id);
    const [doc] =
      await tx`select id from public.profiles where clinic_id = ${clinicId}::uuid and role = 'doctor' and ativo order by created_at limit 1`;
    const [pat] =
      await tx`select id from public.patients where clinic_id = ${clinicId}::uuid and anonymized_at is null order by created_at limit 1`;
    const [proc] =
      await tx`select id from public.procedures where clinic_id = ${clinicId}::uuid and ativo order by created_at limit 1`;
    const [ins] =
      await tx`select id, registro_ans from public.hi_insurers where clinic_id = ${clinicId}::uuid and status = 'active' order by created_at limit 1`;
    const [plan] = ins
      ? await tx`select id, operator_code from public.hi_plans where clinic_id = ${clinicId}::uuid and insurer_id = ${ins.id}::uuid
                   and status = 'active' and operator_code is not null order by created_at limit 1`
      : [];
    if (!doc || !pat || !proc || !ins) throw new Error(`fixture incompleta na clínica ${clinicId}`);
    return {
      clinicId,
      doctorId: String(doc.id),
      patientId: String(pat.id),
      procedureId: String(proc.id),
      registroAns: String(ins.registro_ans),
      insurerId: String(ins.id),
      planCode: plan ? String(plan.operator_code) : null,
      planId: plan ? String(plan.id) : null,
    };
  });
}

/** Horários no passado, distintos por rodada (o importador não aceita futuro para histórico atendido). */
const pastSlot = (offsetMin: number) => {
  const base =
    Date.UTC(2025, 2, 3, 13, 0, 0) + (parseInt(RUN, 16) % 500) * 86_400_000 + offsetMin * 60_000;
  return new Date(base)
    .toISOString()
    .replace(/\.000Z$/u, '-00:00')
    .replace(/Z$/u, '-00:00');
};

function items(s: Scenario) {
  return [
    {
      doctorId: s.doctorId,
      patientId: s.patientId,
      procedureId: s.procedureId,
      scheduledAt: pastSlot(0),
      historicalStatus: 'atendido',
      billingMode: 'convenio',
      insurerAnsRegistry: s.registroAns,
      ...(s.planCode ? { planCode: s.planCode } : {}),
      externalReference: `p47-${RUN}-conv`,
    },
    {
      doctorId: s.doctorId,
      patientId: s.patientId,
      procedureId: s.procedureId,
      scheduledAt: pastSlot(60),
      historicalStatus: 'atendido',
      externalReference: `p47-${RUN}-part`,
    },
  ];
}

async function login(browser: Browser, a: Account): Promise<Page> {
  const context = await browser.newContext({
    extraHTTPHeaders: vercelBypassHeaders(),
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('/login', { waitUntil: 'load' });
  await page.fill('#email', a.email);
  await page.fill('#password', a.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/u, { timeout: 90_000 });
  return page;
}

async function fillImport(page: Page, payload: unknown[], source: string) {
  await page.goto('/agenda/importar', { waitUntil: 'load' });
  await page.locator('input[name="source"]').fill(source);
  await page
    .locator('textarea[name="justification"]')
    .fill('Migração sintética do E2E da P4.7-b (dados de teste).');
  await page.locator('input[type="file"]').setInputFiles({
    name: `p47-${RUN}.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload)),
  });
  await expect(page.getByText('Arquivo validado no navegador')).toBeVisible();
}

const batchesOf = (clinicId: string, source: string) =>
  read(
    (
      tx,
    ) => tx`select id, total_items, imported_items, status::text from public.appointment_import_batches
                   where clinic_id = ${clinicId}::uuid and source = ${source}`,
  );

let paga: Scenario;
let actionRequest: { url: string; headers: Record<string, string>; body: Buffer } | null = null;
let batchId = '';
let gestorPage: Page | null = null;

test.afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('P47-1: convênio histórico importado pela tela fica só como referência (sem guia, cobrança nem lançamento)', async ({
  browser,
}) => {
  const gestor = accounts.gestor;
  expect(gestor, 'conta gestor da fixture').toBeTruthy();
  paga = await scenario(gestor!);
  const page = await login(browser, gestor!);
  await fillImport(page, items(paga), SOURCE);
  page.on('request', (r) => {
    if (
      r.method() === 'POST' &&
      r.headers()['next-action'] &&
      r.url().includes('/agenda/importar') &&
      !actionRequest
    )
      actionRequest = {
        url: r.url(),
        headers: r.headers(),
        body: r.postDataBuffer() ?? Buffer.alloc(0),
      };
  });
  await page.getByRole('button', { name: 'Importar histórico' }).click();
  const ok = page.getByText(/atendimento\(s\) importado\(s\)/u);
  await expect(ok).toBeVisible({ timeout: 60_000 });
  const text = (await ok.textContent()) ?? '';
  expect(text).toMatch(/2 atendimento\(s\) importado\(s\)\./u);
  expect(text).toMatch(
    /1 de convênio, registrado\(s\) só como histórico \(sem guia e sem cobrança\)/u,
  );
  batchId = /Lote ([0-9a-f-]{36})/u.exec(text)?.[1] ?? '';
  expect(batchId).toMatch(/^[0-9a-f-]{36}$/u);

  const db = await read(async (tx) => {
    const appts =
      await tx`select id, billing_mode::text, created_via::text, status::text from public.appointments
                            where clinic_id = ${paga.clinicId}::uuid and import_batch_id = ${batchId}::uuid order by scheduled_at`;
    const ids = appts.map((a) => String(a.id));
    const hist =
      await tx`select appointment_id, insurer_id, plan_id from public.hi_historical_coverages
                           where clinic_id = ${paga.clinicId}::uuid and import_batch_id = ${batchId}::uuid`;
    const [counts] = await tx`select
        (select count(*)::int from public.hi_guide_items where clinic_id = ${paga.clinicId}::uuid and appointment_id = any(${`{${ids.join(',')}}`}::uuid[])) as guides,
        (select count(*)::int from public.hi_billing_gaps where clinic_id = ${paga.clinicId}::uuid and appointment_id = any(${`{${ids.join(',')}}`}::uuid[])) as gaps,
        (select count(*)::int from public.hi_appointment_coverages where clinic_id = ${paga.clinicId}::uuid and appointment_id = any(${`{${ids.join(',')}}`}::uuid[])) as coverages,
        (select count(*)::int from public.lancamentos where clinic_id = ${paga.clinicId}::uuid and appointment_id = any(${`{${ids.join(',')}}`}::uuid[])) as lancamentos`;
    return { appts, hist, counts };
  });
  expect(db.appts).toHaveLength(2);
  expect(db.appts.map((a) => a.billing_mode).sort()).toEqual(['convenio', 'particular']);
  expect(new Set(db.appts.map((a) => a.created_via))).toEqual(new Set(['import']));
  expect(db.hist).toHaveLength(1);
  const conv = db.appts.find((a) => a.billing_mode === 'convenio')!;
  expect(String(db.hist[0]!.appointment_id)).toBe(String(conv.id));
  expect(String(db.hist[0]!.insurer_id)).toBe(paga.insurerId);
  expect(db.hist[0]!.plan_id === null ? null : String(db.hist[0]!.plan_id)).toBe(paga.planId);
  expect(db.counts).toEqual({ guides: 0, gaps: 0, coverages: 0, lancamentos: 0 });
  // A sessão fica aberta para a P47-2 (um login só da gestora por rodada: limitador do S8).
  gestorPage = page;
});

test('P47-2: o mesmo pedido reenviado (mesma chave) não cria outro lote nem outro atendimento', async () => {
  expect(actionRequest, 'pedido da action capturado em P47-1').toBeTruthy();
  expect(gestorPage, 'sessão da P47-1').toBeTruthy();
  const page = gestorPage!;
  const replay = await page.request.fetch(actionRequest!.url, {
    method: 'POST',
    headers: Object.fromEntries(
      Object.entries(actionRequest!.headers).filter(
        ([k]) => !['content-length', 'cookie', 'host'].includes(k),
      ),
    ),
    data: actionRequest!.body,
  });
  expect(replay.status(), 'replay respondido').toBe(200);
  // A action respondeu com o resultado GUARDADO da primeira execução (mesmo lote): o pedido chegou ao servidor e foi
  // respondido de forma idempotente, sem executar de novo.
  expect(await replay.text(), 'o replay devolve o mesmo lote').toContain(batchId);
  const batches = await batchesOf(paga.clinicId, SOURCE);
  expect(batches, 'um lote só para esta rodada').toHaveLength(1);
  expect(String(batches[0]!.id)).toBe(batchId);
  const [n] = await read(
    (
      tx,
    ) => tx`select count(*)::int as n from public.appointments where clinic_id = ${paga.clinicId}::uuid
                and import_source_reference like ${`p47-${RUN}-%`}`,
  );
  expect(n!.n, 'nenhum atendimento duplicado').toBe(2);
  await page.context().close();
});

test('P47-3: isolamento: outra clínica não importa com médico, paciente, procedimento e operadora da A', async ({
  browser,
}) => {
  const other = accounts['gestor-trial'];
  test.skip(!other, 'sem a conta da outra clínica (gestor-trial) na fixture');
  const [row] = await read(
    (tx) => tx`select clinic_id from public.profiles where id = ${other!.userId}::uuid`,
  );
  const otherClinic = String(row!.clinic_id);
  expect(otherClinic).not.toBe(paga.clinicId);
  const page = await login(browser, other!);
  const source = `${SOURCE} isolamento`;
  // Os ids e o registro ANS da clínica A, na sessão da outra clínica.
  await fillImport(page, items(paga), source);
  const answered = page.waitForResponse(
    (r) => r.request().method() === 'POST' && Boolean(r.request().headers()['next-action']),
    { timeout: 60_000 },
  );
  await page.getByRole('button', { name: 'Importar histórico' }).click();
  const response = await answered;
  const danger = page.locator('form [data-slot="alert"][data-variant="danger"]');
  await expect(danger, `resposta da action: ${(await response.text()).slice(0, 300)}`).toBeVisible({
    timeout: 30_000,
  });
  test.info().annotations.push({ type: 'recusa', description: (await danger.textContent()) ?? '' });
  await expect(page.getByText(/atendimento\(s\) importado\(s\)/u)).toHaveCount(0);
  const counts = await read(async (tx) => {
    const [r] = await tx`select
        (select count(*)::int from public.appointment_import_batches where clinic_id = ${otherClinic}::uuid
           and source = ${source} and imported_items > 0) as batches,
        (select count(*)::int from public.appointments where clinic_id = ${otherClinic}::uuid
           and import_source_reference like ${`p47-${RUN}-%`}) as appts,
        (select count(*)::int from public.hi_historical_coverages where clinic_id = ${otherClinic}::uuid) as hist,
        (select count(*)::int from public.appointments where clinic_id = ${paga.clinicId}::uuid
           and import_source_reference like ${`p47-${RUN}-%`}) as appts_a`;
    return r!;
  });
  // Nada na outra clínica; a clínica A continua só com os 2 atendimentos da P47-1.
  expect(counts).toEqual({ batches: 0, appts: 0, hist: 0, appts_a: 2 });
  await page.context().close();
});
