/**
 * Reentrega de webhook do Asaas em Postgres DESCARTÁVEL (cadeia real de migrations).
 *
 * As rotas `POST /api/webhooks/asaas` e `GET /api/cron/billing-reconcile` são as REAIS, com o
 * banco real. Só a fronteira HTTP do Asaas é simulada (`fetch` só para `sandbox.asaas.invalid`;
 * qualquer outro host derruba o harness). Nenhuma credencial, nenhum Sandbox, nenhum dado real.
 *
 * Prova, por cenário, o RESULTADO da transação e as CONTAGENS de efeitos persistidos:
 *   - mesmo id reenviado (sequencial, paralelo, após falha no meio da transação);
 *   - ids DIFERENTES para o mesmo pagamento (as duas ordens, concorrentes, clínica suspensa,
 *     estorno, atraso, assinatura cancelada, upgrade e encontro com a reconciliação):
 *     uma quitação produz os mesmos efeitos de uma entrega válida;
 *   - pagamentos diferentes continuam contados;
 *   - controle negativo: sem a chave de dedup, a MESMA checagem precisa falhar;
 *   - ordem invertida: o atraso lido antes da quitação e gravado depois não gera inadimplência;
 *   - reativação: só se anuncia quando a clínica abre de fato, na mesma transação.
 *
 * Cada cenário roda até o fim mesmo se outro falhar; a saída é 1 se algum falhar.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/security/webhook-replay-db.ts [saida.json]
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { startScratchSchema } from './scratch-schema';

const PORT = 55561;
const OUT = process.argv[2];
const cluster = await startScratchSchema({ port: PORT, maxConnections: 24 });
const { sql } = cluster;
// O Supabase concede DML em `public` a `authenticated` por padrão e a 0045 o mantém; o esquema
// descartável não repete isso. Sem este GRANT o UPDATE do titular em `clinics` daria "permission
// denied", e não as zero linhas por RLS que DEV e Production devolvem (cenários 21-23).
await sql`GRANT UPDATE ON public.clinics TO authenticated`;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url))
  throw new Error('não é o cluster local');

process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';
process.env.OUTBOX_CRON_ALLOW_NON_VERCEL = 'true';
process.env.CRYPTO_SECRET_BACKEND = 'env';
process.env.CRYPTO_MASTER_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
process.env.CRYPTO_LOOKUP_SALT = Buffer.alloc(32, 9).toString('base64');
process.env.ASAAS_BASE_URL = 'https://sandbox.asaas.invalid/api/v3';
process.env.ASAAS_API_KEY = 'synthetic_asaas_key_not_real';
const TOKEN = `synthetic-webhook-token-${randomUUID()}`;
process.env.ASAAS_WEBHOOK_TOKEN = TOKEN;
const CRON_SECRET = `synthetic-cron-${randomUUID()}`;
process.env.CRON_SECRET = CRON_SECRET;
process.env.LOG_LEVEL = 'error';

// ── Asaas simulado (fronteira HTTP) ─────────────────────────────────────────────
interface SimPayment {
  status: string;
  value: number;
  subscription: string | null;
  dueDate: string;
  externalReference?: string;
}
const asaas = new Map<string, SimPayment>();
const asaasSubscriptions = new Map<string, number>();
/** Cobranças devolvidas pela listagem da assinatura (usada pela reconciliação). */
const listings = new Map<string, string[]>();
/** Executado uma vez, antes de responder à próxima consulta daquela cobrança. */
const beforeGetPayment = new Map<string, () => Promise<void>>();
/** Executado uma vez, DEPOIS de montada a resposta: o que o receptor recebe já é antigo. */
const afterRead = new Map<string, () => Promise<void>>();
async function holdReply(key: string): Promise<void> {
  const hook = afterRead.get(key);
  if (!hook) return;
  afterRead.delete(key);
  await hook();
}

/** Data (YYYY-MM-DD) a `offset` dias de hoje. */
function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}
function wire(id: string) {
  const p = asaas.get(id)!;
  return {
    id,
    status: p.status,
    value: p.value,
    netValue: Number((p.value - 0.99).toFixed(2)),
    dueDate: p.dueDate,
    billingType: 'PIX',
    invoiceUrl: null,
    subscription: p.subscription,
    externalReference: p.externalReference ?? null,
    deleted: false,
  };
}
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
  );
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return realFetch(input, init);
  if (url.hostname !== 'sandbox.asaas.invalid')
    throw new Error(`rede bloqueada no harness: ${url.hostname}`);
  const method = init?.method ?? 'GET';
  const [, resource, rawId, child] =
    /^\/api\/v3\/(payments|subscriptions)\/([^/]+)(?:\/(payments))?$/u.exec(url.pathname) ?? [];
  const id = rawId ? decodeURIComponent(rawId) : '';
  if (resource === 'payments' && method === 'GET' && asaas.has(id)) {
    const hook = beforeGetPayment.get(id);
    if (hook) {
      beforeGetPayment.delete(id);
      await hook();
    }
    const read = wire(id);
    await holdReply(id);
    return Response.json(read);
  }
  if (resource === 'subscriptions' && child === 'payments' && method === 'GET') {
    const data = (listings.get(id) ?? []).map(wire);
    await holdReply(id);
    return Response.json({ data, hasMore: false });
  }
  if (resource === 'subscriptions' && !child && asaasSubscriptions.has(id)) {
    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body)) as { value?: number };
      if (body.value !== undefined) asaasSubscriptions.set(id, body.value);
    }
    return Response.json({
      id,
      status: 'ACTIVE',
      value: asaasSubscriptions.get(id),
      cycle: 'MONTHLY',
      nextDueDate: day(20),
      billingType: 'PIX',
      customer: 'cus_synthetic',
    });
  }
  return Response.json({ errors: [{ code: 'not_found' }] }, { status: 404 });
}) as typeof fetch;

// ── Desfecho da transação, como a própria rota o emite (métrica `billing.webhook.*`) ─────
interface Outcome {
  event: string;
  status?: string | undefined;
  reason?: string | undefined;
  error?: string | undefined;
}
let collected: Outcome[] = [];
const realWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
  const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
  for (const line of text.split('\n')) {
    if (!line.startsWith('{"ts"')) continue;
    try {
      const m = JSON.parse(line) as Record<string, unknown>;
      if (m.kind !== 'metric' || m.flow !== 'billing.webhook') continue;
      // A rota emite o desfecho com o campo `event` do corpo (ex.: PAYMENT_RECEIVED), que sobrescreve o nome da
      // métrica; por isso o desfecho se reconhece por `provider_status` e a falha por `error` sem `duration_ms`.
      const err = m.error as { message?: string } | string | undefined;
      if (typeof m.provider_status === 'string') {
        collected.push({
          event: 'received',
          status: typeof m.status === 'string' ? m.status : undefined,
          reason: typeof m.reason === 'string' ? m.reason : undefined,
        });
      } else if (err !== undefined && m.duration_ms === undefined) {
        collected.push({ event: 'error', error: typeof err === 'string' ? err : err?.message });
      }
    } catch {
      /* linha de métrica ilegível: ignora */
    }
  }
  return (realWrite as (...a: unknown[]) => boolean)(chunk, ...rest);
}) as typeof process.stdout.write;

const { POST } = await import('../../src/app/api/webhooks/asaas/route');
const { GET: reconcileCron } = await import('../../src/app/api/cron/billing-reconcile/route');
const { reactivateSubscription } = await import('../../src/contexts/billing/internal/plan-changes');
const { reopenClinicAfterReactivation, reopenReactivatedClinics } =
  await import('../../src/contexts/billing/internal/clinic-status');
const { withTenant } = await import('../../src/lib/db/tenant');

// ── Semeadura ────────────────────────────────────────────────────────────────────
interface Clinic {
  clinicId: string;
  ownerId: string;
  subscriptionId: string;
  asaasSubscription: string;
  planId: string;
  priceId: string;
  value: number;
}
interface Seed {
  clinicStatus?: 'active' | 'suspended' | 'cancelled';
  billingStatus?: 'active' | 'past_due' | 'cancelled';
}
async function seedClinic(label: string, seed: Seed = {}): Promise<Clinic> {
  const clinicId = randomUUID();
  const owner = randomUUID();
  const asaasSubscription = `sub_${label}_${randomUUID().slice(0, 8)}`;
  const billingStatus = seed.billingStatus ?? 'past_due';
  // Assinatura em dia tem o período vigente; as demais, o período vencido há 10 dias.
  const [start, end] = billingStatus === 'active' ? [-10, 20] : [-40, -10];
  await sql`INSERT INTO auth.users(id,email) VALUES (${owner}::uuid,${`${owner}@example.invalid`})`;
  await sql`INSERT INTO public.clinics(id,slug,nome,status)
    VALUES (${clinicId}::uuid,${`replay-${clinicId.slice(0, 8)}`},${`Clínica sintética ${label}`},
      ${seed.clinicStatus ?? 'active'}::public.clinic_status)`;
  await sql`INSERT INTO public.profiles(id,clinic_id,nome,role,ativo,invite_accepted_at)
    VALUES (${owner}::uuid,${clinicId}::uuid,'Titular sintético','owner',true,now())`;
  const [catalog] = await sql<{ plan_id: string; price_id: string; amount: string }[]>`
    SELECT plan.id plan_id, price.id price_id, price.amount::text amount
      FROM public.plans plan JOIN public.prices price ON price.plan_id = plan.id
     WHERE plan.code='clinica_2026_2' AND price.billing_cycle='monthly'
       AND price.active_until IS NULL AND price.campaign_code IS NULL LIMIT 1`;
  assert.ok(catalog, 'plano clinica_2026_2 sem preço mensal no catálogo das migrations');
  const [sub] = await sql<{ id: string }[]>`
    INSERT INTO public.subscriptions
      (clinic_id, plan_id, price_id, billing_status, billing_provider, asaas_subscription_id,
       current_period_start, current_period_end)
    VALUES (${clinicId}::uuid, ${catalog.plan_id}::uuid, ${catalog.price_id}::uuid,
       ${billingStatus}::public.subscription_billing_status, 'asaas', ${asaasSubscription},
       now() + make_interval(days => ${start}), now() + make_interval(days => ${end}))
    RETURNING id::text`;
  assert.ok(sub);
  asaasSubscriptions.set(asaasSubscription, Number(catalog.amount));
  return {
    clinicId,
    ownerId: owner,
    subscriptionId: sub.id,
    asaasSubscription,
    planId: catalog.plan_id,
    priceId: catalog.price_id,
    value: Number(catalog.amount),
  };
}

function addPayment(c: Clinic, tag: string, over: Partial<SimPayment> = {}): string {
  const id = `pay_${tag}_${randomUUID().slice(0, 8)}`;
  asaas.set(id, {
    status: 'RECEIVED',
    value: c.value,
    subscription: c.asaasSubscription,
    dueDate: day(-10),
    ...over,
  });
  return id;
}
const setStatus = (paymentId: string, status: string) => {
  asaas.get(paymentId)!.status = status;
};

/** Upgrade aguardando pagamento do rateio (cobrança avulsa, sem `subscription`). */
async function seedUpgrade(label: string) {
  const c = await seedClinic(label, { billingStatus: 'active' });
  const [target] = await sql<{ plan_id: string; price_id: string }[]>`
    SELECT plan.id plan_id, price.id price_id
      FROM public.plans plan JOIN public.prices price ON price.plan_id = plan.id
     WHERE price.billing_cycle='monthly' AND price.active_until IS NULL
       AND price.campaign_code IS NULL AND price.amount > ${c.value}
     ORDER BY price.amount LIMIT 1`;
  assert.ok(target, 'catálogo sem plano mensal acima do atual');
  const changeId = randomUUID();
  await sql`INSERT INTO public.subscription_change_requests
      (id, clinic_id, subscription_id, kind, status, from_plan_id, from_price_id, to_plan_id,
       to_price_id, proration_amount, effective_at, idempotency_key, requested_by)
    VALUES (${changeId}::uuid, ${c.clinicId}::uuid, ${c.subscriptionId}::uuid, 'upgrade',
      'pending_payment', ${c.planId}::uuid, ${c.priceId}::uuid, ${target.plan_id}::uuid,
      ${target.price_id}::uuid, 10.00, now(), ${`replay-${changeId}`}, ${c.ownerId}::uuid)`;
  const paymentId = addPayment(c, label, {
    value: 10,
    subscription: null,
    dueDate: day(0),
    externalReference: `plan-change:${changeId}`,
  });
  return { c, paymentId, targetPriceId: target.price_id };
}

async function deliver(eventId: string, event: string, paymentId: string, token = TOKEN) {
  const body = JSON.stringify({ id: eventId, event, payment: { id: paymentId } });
  const res = await POST(
    new Request('https://app.test/api/webhooks/asaas', {
      method: 'POST',
      headers: { 'asaas-access-token': token, 'content-type': 'application/json' },
      body,
    }),
  );
  return { http: res.status, body: (await res.text()).slice(0, 80) };
}
async function reconcile() {
  const res = await reconcileCron(
    new Request('https://app.test/api/cron/billing-reconcile', {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }),
  );
  return { http: res.status, body: (await res.text()).slice(0, 300) };
}
/** Cria a fatura local ainda em aberto, como a notificação de cobrança criada faz. */
async function openInvoice(c: Clinic, paymentId: string) {
  setStatus(paymentId, 'PENDING');
  const r = await deliver(`evt_created_${randomUUID()}`, 'PAYMENT_CREATED', paymentId);
  assert.equal(r.http, 200);
  setStatus(paymentId, 'RECEIVED');
  drainOutcomes();
}

/** Segura cada INSERT de tentativa por 250 ms para as entregas concorrentes se sobreporem. */
async function widenRace<T>(clinicId: string, run: () => Promise<T>): Promise<T> {
  assert.match(clinicId, /^[0-9a-f-]{36}$/u);
  await sql.unsafe(`
    CREATE FUNCTION public.replay_slow_attempt() RETURNS trigger LANGUAGE plpgsql AS $f$
    BEGIN PERFORM pg_sleep(0.25); RETURN NEW; END $f$;
    CREATE TRIGGER replay_slow_attempt BEFORE INSERT ON public.payment_attempts
      FOR EACH ROW WHEN (NEW.clinic_id = '${clinicId}'::uuid)
      EXECUTE FUNCTION public.replay_slow_attempt();`);
  try {
    return await run();
  } finally {
    await sql.unsafe('DROP FUNCTION public.replay_slow_attempt() CASCADE');
  }
}

// ── Contagens de efeitos persistidos ────────────────────────────────────────────────
interface Counts {
  processed_webhooks_por_id: number;
  invoices: number;
  invoices_pagas: number;
  payment_attempts: number;
  tentativas: Record<string, number>;
  billing_events: Record<string, number>;
  outbox: Record<string, number>;
  assinatura: { status: string; fim_do_periodo: string; historico: number; preco: string };
  clinica: string;
}
async function counts(c: Clinic, eventIds: string[]): Promise<Counts> {
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0]!.n;
  const byType = async (rows: Promise<{ t: string; n: number }[]>) =>
    Object.fromEntries((await rows).map((r) => [r.t, r.n]));
  const [sub] = await sql<{ st: string; fim: string; hist: number; preco: string }[]>`
    SELECT s.billing_status::text st, to_char(s.current_period_end,'YYYY-MM-DD') fim,
           s.price_id::text preco,
           (SELECT count(*)::int FROM public.subscription_history h WHERE h.subscription_id = s.id) hist
      FROM public.subscriptions s WHERE s.id = ${c.subscriptionId}::uuid`;
  const [clinic] = await sql<{ st: string }[]>`
    SELECT status::text st FROM public.clinics WHERE id = ${c.clinicId}::uuid`;
  return {
    processed_webhooks_por_id: await one(
      sql`SELECT count(*)::int n FROM public.processed_webhooks WHERE asaas_event_id = ANY(${eventIds})`,
    ),
    invoices: await one(
      sql`SELECT count(*)::int n FROM public.invoices WHERE clinic_id = ${c.clinicId}::uuid`,
    ),
    invoices_pagas: await one(
      sql`SELECT count(*)::int n FROM public.invoices WHERE clinic_id = ${c.clinicId}::uuid AND status = 'paid'`,
    ),
    payment_attempts: await one(
      sql`SELECT count(*)::int n FROM public.payment_attempts WHERE clinic_id = ${c.clinicId}::uuid`,
    ),
    tentativas: await byType(
      sql`SELECT status::text t, count(*)::int n FROM public.payment_attempts WHERE clinic_id = ${c.clinicId}::uuid GROUP BY 1 ORDER BY 1`,
    ),
    billing_events: await byType(
      sql`SELECT type t, count(*)::int n FROM public.billing_events WHERE clinic_id = ${c.clinicId}::uuid GROUP BY 1 ORDER BY 1`,
    ),
    outbox: await byType(
      sql`SELECT event_type t, count(*)::int n FROM public.outbox WHERE clinic_id = ${c.clinicId}::uuid GROUP BY 1 ORDER BY 1`,
    ),
    assinatura: {
      status: sub!.st,
      fim_do_periodo: sub!.fim,
      historico: sub!.hist,
      preco: sub!.preco,
    },
    clinica: clinic!.st,
  };
}
/** Tudo o que não depende de quantos ids chegaram. */
const effects = (cn: Counts) => ({ ...cn, processed_webhooks_por_id: undefined });
const n = (map: Record<string, number>, key: string) => map[key] ?? 0;
/** A tabela do parecer: o que uma quitação tem de deixar, uma única vez. */
const settlement = (cn: Counts) => ({
  faturas_pagas: cn.invoices_pagas,
  tentativas_confirmadas: n(cn.tentativas, 'confirmed'),
  historico: cn.assinatura.historico,
  ativacoes: n(cn.outbox, 'billing.subscription.activated'),
  reativacoes_timeline: n(cn.billing_events, 'clinic.reactivated'),
  reativacoes_outbox: n(cn.outbox, 'billing.clinic.reactivated'),
  avancos_de_periodo: n(cn.billing_events, 'subscription.period_advanced'),
});

function drainOutcomes(): Outcome[] {
  const o = collected;
  collected = [];
  return o;
}
const statusOf = (o: Outcome[]) =>
  o.map((x) => (x.event === 'error' ? 'error' : (x.status ?? '?')));

/** A checagem que o controle negativo precisa reprovar: reentrega não pode mudar nada. */
function assertSameEffects(label: string, before: Counts, after: Counts) {
  assert.deepEqual(after, before, `${label}: as contagens mudaram após a reentrega`);
}

/** Faz a escrita na outbox falhar para a clínica, abortando a transação inteira. */
async function breakOutbox<T>(clinicId: string, run: () => Promise<T>): Promise<T> {
  assert.match(clinicId, /^[0-9a-f-]{36}$/u);
  await sql.unsafe(`
    CREATE FUNCTION public.replay_broken_outbox() RETURNS trigger LANGUAGE plpgsql AS $f$
    BEGIN RAISE EXCEPTION 'outbox indisponivel (sintetico)'; END $f$;
    CREATE TRIGGER replay_broken_outbox BEFORE INSERT ON public.outbox
      FOR EACH ROW WHEN (NEW.clinic_id = '${clinicId}'::uuid)
      EXECUTE FUNCTION public.replay_broken_outbox();`);
  try {
    return await run();
  } finally {
    await sql.unsafe('DROP FUNCTION public.replay_broken_outbox() CASCADE');
  }
}
/** Reativação confirmada pelo titular, sob RLS, como a tela de assinatura faz. */
async function reactivateAsOwner(c: Clinic) {
  await withTenant(
    c.clinicId,
    (tx) =>
      reactivateSubscription(tx, { clinicId: c.clinicId, requestedBy: c.ownerId, now: new Date() }),
    c.ownerId,
  );
}
const reactivations = (cn: Counts) => [
  n(cn.billing_events, 'clinic.reactivated'),
  n(cn.outbox, 'billing.clinic.reactivated'),
];

const log: { cenario: string; ok: boolean; erro?: string; observado: unknown }[] = [];
async function scenario(
  name: string,
  run: (observed: Record<string, unknown>) => Promise<void>,
): Promise<void> {
  const observed: Record<string, unknown> = {};
  try {
    await run(observed);
    log.push({ cenario: name, ok: true, observado: observed });
    console.error(`PASS ${log.length}: ${name}`);
  } catch (err) {
    const cause =
      err instanceof Error && err.cause instanceof Error ? `\ncausa: ${err.cause.message}` : '';
    const erro = ((err instanceof Error ? err.message : String(err)) + cause).slice(0, 900);
    log.push({ cenario: name, ok: false, erro, observado: observed });
    console.error(`FAIL ${log.length}: ${name}\n${erro}`);
  } finally {
    beforeGetPayment.clear();
    afterRead.clear();
    listings.clear();
    drainOutcomes();
  }
}

// ── Apoio aos cenários de ids diferentes ───────────────────────────────────────────
/** Uma única entrega válida numa clínica semeada igual: a referência dos efeitos. */
async function singleDelivery(seed: Seed = {}): Promise<Counts> {
  const c = await seedClinic('ref', seed);
  const pay = addPayment(c, 'ref');
  const evt = `evt_ref_${randomUUID()}`;
  assert.equal((await deliver(evt, 'PAYMENT_RECEIVED', pay)).http, 200);
  drainOutcomes();
  return counts(c, [evt]);
}

/** Entrega um id por status; a Asaas devolve o status do evento que está sendo tratado. */
async function deliverIds(c: Clinic, pay: string, statuses: readonly string[], parallel: boolean) {
  const ids = statuses.map((s) => `evt_${s}_${randomUUID()}`);
  const send = (s: string, i: number) => {
    setStatus(pay, s);
    return deliver(ids[i]!, `PAYMENT_${s}`, pay);
  };
  let http: number[];
  if (parallel) {
    http = await widenRace(c.clinicId, async () =>
      (await Promise.all(statuses.map(send))).map((r) => r.http),
    );
  } else {
    http = [];
    for (const [i, s] of statuses.entries()) http.push((await send(s, i)).http);
  }
  return { ids, http, desfechos: statusOf(drainOutcomes()) };
}

function assertOneSettlement(cn: Counts, ref: Counts, reactivations: number, label: string) {
  assert.deepEqual(
    settlement(cn),
    {
      faturas_pagas: 1,
      tentativas_confirmadas: 1,
      historico: 1,
      ativacoes: 1,
      reativacoes_timeline: reactivations,
      reativacoes_outbox: reactivations,
      avancos_de_periodo: 1,
    },
    `${label}: efeitos da quitação`,
  );
  assert.equal(cn.invoices, 1, `${label}: fatura única`);
  assert.deepEqual(effects(cn), effects(ref), `${label}: difere de uma entrega única`);
}

try {
  // ── 0. Pré-condições: token errado é barrado antes de qualquer escrita ───────────────
  await scenario('0 token inválido: 401 e nenhuma escrita', async (observed) => {
    const c = await seedClinic('auth');
    const pay = addPayment(c, 'auth');
    const r = await deliver(`evt_auth_${randomUUID()}`, 'PAYMENT_RECEIVED', pay, 'token-errado');
    const cn = await counts(c, []);
    Object.assign(observed, { http: r.http, contagens: cn });
    assert.equal(r.http, 401);
    assert.equal(cn.invoices, 0);
    assert.equal(cn.payment_attempts, 0);
  });

  // ── 1+2. Primeira entrega e reentrega sequencial do MESMO id ──────────────────────────
  await scenario(
    '1-2 primeira entrega e 3 reentregas sequenciais do mesmo id',
    async (observed) => {
      const c = await seedClinic('seq');
      const pay = addPayment(c, 'seq');
      const evt = `evt_seq_${randomUUID()}`;
      const first = await deliver(evt, 'PAYMENT_RECEIVED', pay);
      const o1 = statusOf(drainOutcomes());
      const after1 = await counts(c, [evt]);
      Object.assign(observed, { primeira: o1, contagens: after1 });
      assert.equal(first.http, 200);
      assert.deepEqual(o1, ['processed']);
      assert.equal(after1.processed_webhooks_por_id, 1);
      assert.equal(after1.invoices, 1);
      assert.equal(after1.invoices_pagas, 1);
      assert.equal(after1.payment_attempts, 1);
      assert.equal(after1.assinatura.status, 'active');
      for (let i = 0; i < 3; i++) {
        const r = await deliver(evt, 'PAYMENT_RECEIVED', pay);
        assert.equal(r.http, 200);
        assert.deepEqual(statusOf(drainOutcomes()), ['duplicate']);
        assertSameEffects(`reentrega sequencial ${i + 1}`, after1, await counts(c, [evt]));
      }
    },
  );

  // ── 3. Reentrega PARALELA do mesmo id ─────────────────────────────────────────────────
  await scenario('3 oito entregas paralelas do mesmo id', async (observed) => {
    const c = await seedClinic('par');
    const pay = addPayment(c, 'par');
    const evt = `evt_par_${randomUUID()}`;
    const N = 8;
    const results = await Promise.all(
      Array.from({ length: N }, () => deliver(evt, 'PAYMENT_RECEIVED', pay)),
    );
    const outcomes = statusOf(drainOutcomes());
    const cn = await counts(c, [evt]);
    Object.assign(observed, { desfechos: outcomes, contagens: cn });
    assert.ok(
      results.every((r) => r.http === 200),
      'todas as respostas devem ser 200',
    );
    assert.equal(outcomes.filter((s) => s === 'processed').length, 1, 'exatamente 1 processed');
    assert.equal(outcomes.filter((s) => s === 'duplicate').length, N - 1);
    assert.equal(cn.processed_webhooks_por_id, 1);
    assert.deepEqual(effects(cn), effects(await singleDelivery()), 'N paralelas = UMA entrega');
  });

  // ── 4. Falha injetada no meio da transação + reentrega do mesmo id ────────────────────────
  await scenario('4 falha no meio da transação e reentrega do mesmo id', async (observed) => {
    const c = await seedClinic('fail');
    const pay = addPayment(c, 'fail');
    const evt = `evt_fail_${randomUUID()}`;
    assert.match(c.clinicId, /^[0-9a-f-]{36}$/u);
    const seedState = (await counts(c, [evt])).assinatura;
    await sql.unsafe(`
      CREATE FUNCTION public.replay_fail_on_paid() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN RAISE EXCEPTION 'falha injetada na transição para paid'; END $f$;
      CREATE TRIGGER replay_fail_on_paid BEFORE UPDATE ON public.invoices
        FOR EACH ROW WHEN (NEW.status = 'paid' AND NEW.clinic_id = '${c.clinicId}'::uuid)
        EXECUTE FUNCTION public.replay_fail_on_paid();`);
    let afterFail: Counts;
    try {
      const failed = await deliver(evt, 'PAYMENT_RECEIVED', pay);
      const oFail = statusOf(drainOutcomes());
      afterFail = await counts(c, [evt]);
      observed.com_falha = { http: failed.http, desfecho: oFail, contagens: afterFail };
      assert.equal(failed.http, 500);
      assert.deepEqual(oFail, ['error']);
      assert.equal(afterFail.processed_webhooks_por_id, 0, 'a chave de dedup tem de voltar junto');
      assert.equal(afterFail.invoices, 0, 'a fatura criada na mesma transação tem de voltar');
      assert.equal(afterFail.payment_attempts, 0);
      assert.deepEqual(afterFail.billing_events, {});
      assert.deepEqual(afterFail.outbox, {});
      assert.deepEqual(afterFail.assinatura, seedState, 'a assinatura não pode mudar');

      // Ainda quebrado: nova entrega do mesmo id falha igual, sem deixar rastro.
      const again = await deliver(evt, 'PAYMENT_RECEIVED', pay);
      drainOutcomes();
      assert.equal(again.http, 500);
      assert.deepEqual(await counts(c, [evt]), afterFail);
    } finally {
      await sql.unsafe(`DROP TRIGGER replay_fail_on_paid ON public.invoices;
        DROP FUNCTION public.replay_fail_on_paid();`);
    }
    const redelivery = await deliver(evt, 'PAYMENT_RECEIVED', pay);
    const oRe = statusOf(drainOutcomes());
    const afterRe = await counts(c, [evt]);
    observed.recuperada = { desfecho: oRe, contagens: afterRe };
    assert.equal(redelivery.http, 200);
    assert.deepEqual(oRe, ['processed'], 'com a causa removida o MESMO id é processado de verdade');
    assert.equal(afterRe.processed_webhooks_por_id, 1);
    assert.equal(afterRe.invoices_pagas, 1);
    assert.equal(afterRe.payment_attempts, 1);
    assert.equal(afterRe.assinatura.status, 'active');

    const dup = await deliver(evt, 'PAYMENT_RECEIVED', pay);
    assert.equal(dup.http, 200);
    assert.deepEqual(statusOf(drainOutcomes()), ['duplicate']);
    assertSameEffects('reentrega após a recuperação', afterRe, await counts(c, [evt]));
  });

  // ── 5-6. Ids DIFERENTES para o mesmo pagamento ─────────────────────────────────────
  const ORDERS = {
    'RECEIVED depois CONFIRMED': ['RECEIVED', 'CONFIRMED'],
    'CONFIRMED depois RECEIVED': ['CONFIRMED', 'RECEIVED'],
  } as const;
  for (const [order, statuses] of Object.entries(ORDERS)) {
    await scenario(`5 dois ids, ${order}, em sequência`, async (observed) => {
      const ref = await singleDelivery();
      const c = await seedClinic('dist');
      const pay = addPayment(c, 'dist');
      const sent = await deliverIds(c, pay, statuses, false);
      const cn = await counts(c, sent.ids);
      Object.assign(observed, {
        ...sent,
        quitacao: settlement(cn),
        contagens: cn,
        referencia: ref,
      });
      assert.deepEqual(sent.http, [200, 200]);
      assert.deepEqual(sent.desfechos, ['processed', 'processed']);
      assert.equal(cn.processed_webhooks_por_id, 2, 'os dois ids ficam registrados');
      assertOneSettlement(cn, ref, 0, order);
    });

    for (const existing of [false, true]) {
      const invoice = existing ? 'fatura já aberta' : 'fatura nova';
      await scenario(`6 dois ids, ${order}, concorrentes, ${invoice}, 5x`, async (observed) => {
        const ref = await singleDelivery();
        const rounds: unknown[] = [];
        observed.rodadas = rounds;
        for (let round = 1; round <= 5; round++) {
          const c = await seedClinic('conc');
          const pay = addPayment(c, 'conc');
          if (existing) await openInvoice(c, pay);
          const sent = await deliverIds(c, pay, statuses, true);
          const cn = await counts(c, sent.ids);
          rounds.push({ http: sent.http, desfechos: sent.desfechos, quitacao: settlement(cn) });
          assert.deepEqual(sent.http, [200, 200]);
          assert.equal(cn.processed_webhooks_por_id, 2);
          assertOneSettlement(cn, ref, 0, `rodada ${round}`);
        }
      });
    }
  }

  await scenario('7 oito ids diferentes concorrentes, fatura já aberta', async (observed) => {
    const ref = await singleDelivery();
    const c = await seedClinic('oito');
    const pay = addPayment(c, 'oito');
    await openInvoice(c, pay);
    const ids = Array.from({ length: 8 }, () => `evt_oito_${randomUUID()}`);
    const results = await widenRace(c.clinicId, () =>
      Promise.all(ids.map((id) => deliver(id, 'PAYMENT_RECEIVED', pay))),
    );
    const cn = await counts(c, ids);
    Object.assign(observed, { http: results.map((r) => r.http), quitacao: settlement(cn) });
    assert.ok(results.every((r) => r.http === 200));
    assert.equal(cn.processed_webhooks_por_id, 8);
    assertOneSettlement(cn, ref, 0, 'oito ids');
  });

  // ── 8. Clínica realmente suspensa ───────────────────────────────────────────────────
  for (const parallel of [false, true]) {
    const mode = parallel ? 'concorrentes' : 'em sequência';
    await scenario(`8 clínica suspensa, dois ids ${mode}: 1 reativação`, async (observed) => {
      const ref = await singleDelivery({ clinicStatus: 'suspended' });
      const c = await seedClinic('susp', { clinicStatus: 'suspended' });
      const pay = addPayment(c, 'susp');
      if (parallel) await openInvoice(c, pay);
      const sent = await deliverIds(c, pay, ['RECEIVED', 'CONFIRMED'], parallel);
      const cn = await counts(c, sent.ids);
      Object.assign(observed, { ...sent, quitacao: settlement(cn), clinica: cn.clinica });
      assert.deepEqual(sent.http, [200, 200]);
      assert.equal(cn.processed_webhooks_por_id, 2);
      assert.equal(cn.clinica, 'active');
      assertOneSettlement(cn, ref, 1, mode);
    });
  }

  // ── 9-10. Pagamentos diferentes continuam contados ──────────────────────────────────
  await scenario('9 outro pagamento válido continua contabilizado', async (observed) => {
    const c = await seedClinic('dois');
    const first = addPayment(c, 'mes1');
    const second = addPayment(c, 'mes2', { dueDate: day(20) });
    await deliverIds(c, first, ['RECEIVED', 'CONFIRMED'], false);
    const sent = await deliverIds(c, second, ['RECEIVED', 'CONFIRMED'], false);
    const cn = await counts(c, sent.ids);
    observed.contagens = cn;
    assert.deepEqual(sent.http, [200, 200]);
    assert.deepEqual(settlement(cn), {
      faturas_pagas: 2,
      tentativas_confirmadas: 2,
      historico: 1,
      ativacoes: 1,
      reativacoes_timeline: 0,
      reativacoes_outbox: 0,
      avancos_de_periodo: 2,
    });
    assert.equal(n(cn.billing_events, 'invoice.paid'), 2);
    assert.equal(n(cn.outbox, 'billing.invoice.paid'), 2);
  });

  await scenario('10 dois pagamentos diferentes concorrentes: 1 ativação', async (observed) => {
    const c = await seedClinic('duplo');
    const pays = [addPayment(c, 'a'), addPayment(c, 'b', { dueDate: day(20) })];
    const ids = pays.map(() => `evt_duplo_${randomUUID()}`);
    const results = await widenRace(c.clinicId, () =>
      Promise.all(pays.map((pay, i) => deliver(ids[i]!, 'PAYMENT_RECEIVED', pay))),
    );
    const cn = await counts(c, ids);
    Object.assign(observed, { http: results.map((r) => r.http), contagens: cn });
    assert.ok(results.every((r) => r.http === 200));
    assert.equal(cn.invoices_pagas, 2);
    assert.equal(n(cn.tentativas, 'confirmed'), 2);
    assert.equal(cn.assinatura.historico, 1);
    assert.equal(n(cn.outbox, 'billing.subscription.activated'), 1);
    assert.equal(n(cn.outbox, 'billing.clinic.reactivated'), 0);
  });

  // ── 11-14. Estorno, atraso, cancelada e upgrade com dois ids ─────────────────────────
  for (const parallel of [false, true]) {
    const mode = parallel ? 'concorrentes' : 'em sequência';
    await scenario(`11 estorno posterior, dois ids ${mode}: uma vez`, async (observed) => {
      const c = await seedClinic('estorno');
      const pay = addPayment(c, 'estorno');
      await deliverIds(c, pay, ['RECEIVED'], false);
      const paid = await counts(c, []);
      const sent = await deliverIds(c, pay, ['REFUNDED', 'REFUNDED'], parallel);
      const cn = await counts(c, sent.ids);
      Object.assign(observed, { ...sent, contagens: cn });
      assert.deepEqual(sent.http, [200, 200]);
      assert.equal(cn.processed_webhooks_por_id, 2);
      assert.deepEqual(cn.tentativas, { confirmed: 1, refunded: 1 });
      assert.equal(n(cn.billing_events, 'invoice.refunded'), 1);
      assert.equal(n(cn.outbox, 'billing.invoice.refunded'), 1);
      assert.deepEqual(cn.assinatura, paid.assinatura);
    });

    await scenario(`12 atraso, dois ids ${mode}, e quitação depois`, async (observed) => {
      const c = await seedClinic('atraso', { billingStatus: 'active' });
      const pay = addPayment(c, 'atraso');
      const late = await deliverIds(c, pay, ['OVERDUE', 'OVERDUE'], parallel);
      const overdue = await counts(c, late.ids);
      observed.atraso = { ...late, contagens: overdue };
      assert.deepEqual(late.http, [200, 200]);
      assert.deepEqual(overdue.tentativas, { declined: 1 });
      assert.equal(n(overdue.billing_events, 'invoice.overdue'), 1);
      assert.equal(n(overdue.outbox, 'billing.invoice.overdue'), 1);
      assert.equal(n(overdue.outbox, 'billing.payment.failed'), 1);
      assert.equal(overdue.assinatura.status, 'past_due');
      assert.equal(overdue.assinatura.historico, 1);
      await deliverIds(c, pay, ['RECEIVED'], false);
      const cn = await counts(c, []);
      observed.depois_da_quitacao = cn;
      assert.deepEqual(cn.tentativas, { confirmed: 1, declined: 1 });
      assert.equal(cn.assinatura.status, 'active');
      assert.equal(cn.assinatura.historico, 2);
      assert.equal(n(cn.outbox, 'billing.subscription.activated'), 1);
    });

    await scenario(`13 assinatura cancelada, dois ids ${mode}`, async (observed) => {
      const c = await seedClinic('canc', { billingStatus: 'cancelled' });
      const pay = addPayment(c, 'canc');
      if (parallel) await openInvoice(c, pay);
      const sent = await deliverIds(c, pay, ['RECEIVED', 'CONFIRMED'], parallel);
      const cn = await counts(c, sent.ids);
      Object.assign(observed, { ...sent, contagens: cn });
      assert.deepEqual(sent.http, [200, 200]);
      assert.equal(cn.assinatura.status, 'cancelled');
      assert.deepEqual(cn.tentativas, { confirmed: 1 });
      assert.equal(n(cn.billing_events, 'invoice.paid_after_cancellation'), 1);
      assert.equal(n(cn.outbox, 'billing.subscription.activated'), 0);
      assert.equal(n(cn.outbox, 'billing.clinic.reactivated'), 0);
    });

    await scenario(`14 upgrade pago, dois ids ${mode}: aplicado uma vez`, async (observed) => {
      const solo = await seedUpgrade('upref');
      const soloId = `evt_upref_${randomUUID()}`;
      assert.equal((await deliver(soloId, 'PAYMENT_RECEIVED', solo.paymentId)).http, 200);
      const ref = await counts(solo.c, [soloId]);
      drainOutcomes();
      const up = await seedUpgrade('up');
      const before = await counts(up.c, []);
      const sent = await deliverIds(up.c, up.paymentId, ['RECEIVED', 'CONFIRMED'], parallel);
      const cn = await counts(up.c, sent.ids);
      Object.assign(observed, { ...sent, contagens: cn, referencia: ref });
      assert.deepEqual(sent.http, [200, 200]);
      assert.equal(cn.processed_webhooks_por_id, 2);
      assert.deepEqual(cn.tentativas, { confirmed: 1 });
      assert.equal(cn.assinatura.preco, up.targetPriceId);
      assert.equal(cn.assinatura.fim_do_periodo, before.assinatura.fim_do_periodo);
      assert.equal(n(cn.billing_events, 'subscription.change.applied'), 1);
      assert.equal(n(cn.outbox, 'billing.subscription.changed'), 1);
      assert.equal(n(cn.outbox, 'billing.subscription.activated'), 0);
      assert.deepEqual(effects(cn), effects(ref));
    });
  }

  // ── 15. Encontro com a reconciliação ───────────────────────────────────────────────
  await scenario('15 dois ids e reconciliação ao mesmo tempo, 3x', async (observed) => {
    const ref = await singleDelivery();
    const rounds: unknown[] = [];
    observed.rodadas = rounds;
    for (let round = 1; round <= 3; round++) {
      const c = await seedClinic('recon');
      const pay = addPayment(c, 'recon');
      await openInvoice(c, pay);
      listings.set(c.asaasSubscription, [pay]);
      const ids = [`evt_recA_${randomUUID()}`, `evt_recB_${randomUUID()}`];
      const results = await widenRace(c.clinicId, () =>
        Promise.all([
          reconcile(),
          deliver(ids[0]!, 'PAYMENT_RECEIVED', pay),
          deliver(ids[1]!, 'PAYMENT_CONFIRMED', pay),
        ]),
      );
      listings.clear();
      const cn = await counts(c, ids);
      rounds.push({ http: results.map((r) => r.http), quitacao: settlement(cn) });
      assert.ok(results.every((r) => r.http === 200));
      assertOneSettlement(cn, ref, 0, `rodada ${round}`);
    }
  });

  await scenario('16 reconciliação leu a fatura antes dos dois ids chegarem', async (observed) => {
    const ref = await singleDelivery();
    const c = await seedClinic('velho');
    const pay = addPayment(c, 'velho');
    await openInvoice(c, pay);
    const ids = [`evt_velhoA_${randomUUID()}`, `evt_velhoB_${randomUUID()}`];
    let interleaved = false;
    beforeGetPayment.set(pay, async () => {
      assert.equal((await deliver(ids[0]!, 'PAYMENT_RECEIVED', pay)).http, 200);
      assert.equal((await deliver(ids[1]!, 'PAYMENT_CONFIRMED', pay)).http, 200);
      interleaved = true;
    });
    const result = await reconcile();
    const cn = await counts(c, ids);
    Object.assign(observed, { reconciliacao: result, quitacao: settlement(cn) });
    assert.equal(result.http, 200);
    assert.equal(interleaved, true, 'a reconciliação não consultou a cobrança');
    assertOneSettlement(cn, ref, 0, 'leitura antiga');
  });

  // ── 18-19. Ordem invertida: leitura de atraso antes da quitação, gravação depois ───────
  function assertSettledOnly(cn: Counts, label: string) {
    assert.deepEqual(cn.tentativas, { confirmed: 1 }, `${label}: tentativas`);
    assert.equal(cn.invoices_pagas, 1, `${label}: fatura paga`);
    assert.equal(cn.assinatura.status, 'active', `${label}: assinatura`);
    assert.equal(n(cn.billing_events, 'subscription.period_advanced'), 1, `${label}: período`);
    assert.equal(n(cn.billing_events, 'invoice.overdue'), 0, `${label}: timeline de atraso`);
    assert.equal(n(cn.outbox, 'billing.invoice.overdue'), 0, `${label}: outbox de atraso`);
    assert.equal(n(cn.outbox, 'billing.payment.failed'), 0, `${label}: outbox de falha`);
  }
  for (const momento of ['quitação já confirmada', 'quitação em andamento'] as const) {
    await scenario(`18 atraso antigo gravado depois, ${momento}`, async (observed) => {
      const c = await seedClinic('inv', { billingStatus: 'past_due' });
      const pay = addPayment(c, 'inv');
      await openInvoice(c, pay);
      const late = `evt_invO_${randomUUID()}`;
      const paidId = `evt_invR_${randomUUID()}`;
      let paid: Promise<{ http: number }> | undefined;
      setStatus(pay, 'OVERDUE');
      afterRead.set(pay, async () => {
        setStatus(pay, 'RECEIVED');
        paid = deliver(paidId, 'PAYMENT_RECEIVED', pay);
        // Em andamento: o atraso segue enquanto a quitação ainda segura a trava.
        if (momento === 'quitação já confirmada') await paid;
        else await new Promise((resolve) => setTimeout(resolve, 100));
      });
      const overdue = await widenRace(c.clinicId, async () => {
        const result = await deliver(late, 'PAYMENT_OVERDUE', pay);
        assert.ok(paid, 'a barreira não foi atingida');
        assert.equal((await paid).http, 200);
        return result;
      });
      const cn = await counts(c, [late, paidId]);
      observed.contagens = cn;
      assert.equal(overdue.http, 200);
      assert.equal(cn.processed_webhooks_por_id, 2);
      assertSettledOnly(cn, momento);
      // A confirmação repetida não muda nada.
      const again = `evt_invC_${randomUUID()}`;
      setStatus(pay, 'CONFIRMED');
      assert.equal((await deliver(again, 'PAYMENT_CONFIRMED', pay)).http, 200);
      const after = await counts(c, [late, paidId, again]);
      observed.apos_repetir = after;
      assert.deepEqual(effects(after), effects(cn));
    });
  }

  await scenario('19 reconciliação leu o atraso antes da quitação', async (observed) => {
    const c = await seedClinic('invr', { billingStatus: 'past_due' });
    const pay = addPayment(c, 'invr');
    await openInvoice(c, pay);
    setStatus(pay, 'OVERDUE');
    listings.set(c.asaasSubscription, [pay]);
    const paidId = `evt_invrR_${randomUUID()}`;
    let interleaved = false;
    afterRead.set(c.asaasSubscription, async () => {
      setStatus(pay, 'RECEIVED');
      assert.equal((await deliver(paidId, 'PAYMENT_RECEIVED', pay)).http, 200);
      interleaved = true;
    });
    const result = await reconcile();
    const cn = await counts(c, [paidId]);
    Object.assign(observed, { reconciliacao: result, contagens: cn });
    assert.equal(result.http, 200);
    assert.equal(interleaved, true, 'a reconciliação não listou a cobrança');
    assertSettledOnly(cn, 'reconciliação');
  });

  await scenario('20 atraso abortado no meio não deixa efeito publicado', async (observed) => {
    const c = await seedClinic('abort', { billingStatus: 'active' });
    const pay = addPayment(c, 'abort');
    await openInvoice(c, pay);
    setStatus(pay, 'OVERDUE');
    const evt = `evt_abort_${randomUUID()}`;
    const before = await counts(c, [evt]);
    const result = await breakOutbox(c.clinicId, () => deliver(evt, 'PAYMENT_OVERDUE', pay));
    const after = await counts(c, [evt]);
    Object.assign(observed, { http: result.http, antes: before, depois: after });
    assert.equal(result.http, 500);
    assertSameEffects('atraso abortado', before, after);
  });

  // ── 21-23. Reativação: anuncia só a abertura confirmada ─────────────────────────────
  await scenario(
    '21 titular reativa: anúncio só quando a clínica abre, uma vez',
    async (observed) => {
      const c = await seedClinic('reat', { billingStatus: 'cancelled', clinicStatus: 'cancelled' });
      await reactivateAsOwner(c);
      const closed = await counts(c, []);
      observed.sob_rls = closed;
      assert.equal(closed.assinatura.status, 'active');
      assert.equal(closed.clinica, 'cancelled', 'o titular não deveria conseguir abrir a clínica');
      assert.deepEqual(reactivations(closed), [0, 0]);
      const opened = await Promise.all([
        reopenClinicAfterReactivation(c.clinicId),
        reopenClinicAfterReactivation(c.clinicId),
      ]);
      await reopenReactivatedClinics();
      const open = await counts(c, []);
      Object.assign(observed, { aberturas: opened, depois: open });
      assert.deepEqual(opened.sort(), [false, true]);
      assert.equal(open.clinica, 'active');
      assert.deepEqual(reactivations(open), [1, 1]);
    },
  );

  await scenario(
    '22 reparo posterior: abortado não publica, depois anuncia uma vez',
    async (observed) => {
      const c = await seedClinic('reparo', {
        billingStatus: 'cancelled',
        clinicStatus: 'cancelled',
      });
      await reactivateAsOwner(c);
      await breakOutbox(c.clinicId, () =>
        assert.rejects(reopenClinicAfterReactivation(c.clinicId)),
      );
      const aborted = await counts(c, []);
      observed.abortado = aborted;
      assert.equal(aborted.clinica, 'cancelled');
      assert.deepEqual(reactivations(aborted), [0, 0]);
      await Promise.all([reopenReactivatedClinics(), reopenReactivatedClinics()]);
      const repaired = await counts(c, []);
      observed.reparado = repaired;
      assert.equal(repaired.clinica, 'active');
      assert.deepEqual(reactivations(repaired), [1, 1]);
    },
  );

  await scenario('23 clínica continua suspensa: zero linhas, zero anúncio', async (observed) => {
    const c = await seedClinic('susp', { billingStatus: 'cancelled', clinicStatus: 'suspended' });
    await reactivateAsOwner(c);
    const opened = await reopenClinicAfterReactivation(c.clinicId);
    await reopenReactivatedClinics();
    const cn = await counts(c, []);
    Object.assign(observed, { abriu: opened, contagens: cn });
    assert.equal(opened, false);
    assert.equal(cn.clinica, 'suspended');
    assert.deepEqual(reactivations(cn), [0, 0]);
  });

  // ── 17. Controle negativo (fica por último: remove a chave de dedup): sem a chave de dedup, a MESMA checagem precisa falhar ──────────
  await scenario(
    '17 controle negativo: sem a chave de dedup a checagem reprova',
    async (observed) => {
      const c = await seedClinic('ctl');
      const pay = addPayment(c, 'ctl');
      const evt = `evt_ctl_${randomUUID()}`;
      const [pk] = await sql<{ conname: string }[]>`
      SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.processed_webhooks'::regclass AND contype = 'p'`;
      assert.ok(pk, 'processed_webhooks precisa ter chave primária (a dedup)');
      await sql.unsafe(`ALTER TABLE public.processed_webhooks DROP CONSTRAINT "${pk.conname}"`);
      await deliver(evt, 'PAYMENT_RECEIVED', pay);
      const after1 = await counts(c, [evt]);
      await deliver(evt, 'PAYMENT_RECEIVED', pay);
      const after2 = await counts(c, [evt]);
      let detected = false;
      try {
        assertSameEffects('controle negativo', after1, after2);
      } catch {
        detected = true;
      }
      Object.assign(observed, { primeira: after1, reentrega: after2, checagem_reprovou: detected });
      assert.equal(detected, true, 'a checagem deveria reprovar quando a dedup é removida');
      assert.ok(after2.processed_webhooks_por_id > 1, 'sem a chave, o id entra 2 vezes');
    },
  );

  const failed = log.filter((entry) => !entry.ok).length;
  console.error(`\n${log.length - failed} de ${log.length} cenários passaram.`);
  if (OUT)
    writeFileSync(
      OUT,
      JSON.stringify({ total: log.length, falhas: failed, cenarios: log }, null, 2),
    );
  process.exitCode = failed === 0 ? 0 : 1;
} finally {
  await cluster.stop();
}
process.exit(process.exitCode ?? 0);
