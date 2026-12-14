/**
 * Vagas de parceiro (T-ORI-03 e T-PAR-02, migration 0177) em PostgreSQL DESCARTÁVEL, com o schema real
 * e o código real (`partner-seats.ts`, `partner-accept.ts`). Só dados sintéticos; nada de DEV nem de
 * produção. O Resend é um dublê: nenhum e-mail sai.
 *
 * Cobre as verificações V01–V28 do protótipo ORI-PARCEIROS-VAGAS, o aceite (V07–V11) e a 0177
 * aplicada por um migrador sem superusuário (segundo cluster, em PORT+1). Nas seções de vaga, o
 * vínculo `ativo` ainda é montado pelo superusuário.
 *
 *   SECURITY_PG_BIN=... PORT=55655 NODE_OPTIONS=--conditions=react-server npx tsx scripts/security/partner-seats-db.ts
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { scramVerifier } from '../../src/lib/db/partner-credentials';
import { startScratchSchema, type ScratchTx } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55655);
const cluster = await startScratchSchema({ port: PORT, maxConnections: 32 });
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url)) {
  throw new Error('não é o cluster local');
}
process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';
process.env.CRYPTO_SECRET_BACKEND = 'env';
process.env.CRYPTO_MASTER_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
process.env.CRYPTO_LOOKUP_SALT = Buffer.alloc(32, 9).toString('base64');
process.env.APP_BASE_URL = 'http://localhost:3000';
process.env.RESEND_API_KEY = 're_scratch_ficticia';
process.env.EMAIL_FROM = 'Qoro <nao-responda@qoro.invalid>';

/** Dublê do Resend: guarda o que sairia e pode simular o provedor fora do ar. */
const outbox: Array<{ to: string; text: string; key: string }> = [];
let mailDown = false;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  assert.equal(String(input), 'https://api.resend.com/emails', 'rede não prevista');
  const body = JSON.parse(String(init?.body)) as { to: string[]; text: string };
  outbox.push({
    to: body.to[0]!,
    text: body.text,
    key: new Headers(init?.headers).get('idempotency-key') ?? '',
  });
  return mailDown
    ? Response.json({ name: 'application_error' }, { status: 500 })
    : Response.json({ id: `email_${outbox.length}` });
}) as typeof fetch;
const mailTo = (address: string) => outbox.filter((m) => m.to === address);
const tokenSentTo = (address: string): string => {
  const found = /\/parceiro\/convite#t=([a-f0-9]{64})/u.exec(mailTo(address).at(-1)?.text ?? '');
  assert.ok(found, `convite não enviado`);
  return found[1]!;
};

let passed = 0;
const pass = (msg: string) => {
  passed += 1;
  console.log(`PASS ${passed}: ${msg}`);
};

type Kind = 'contabil' | 'marketing';

function codeOf(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current && typeof current.code === 'string') return current.code;
    current = 'cause' in current ? current.cause : null;
  }
  return `sem código: ${String(error)}`;
}
async function refused(
  operation: () => Promise<unknown>,
  code: string,
  label: string,
): Promise<void> {
  await assert.rejects(operation, (error: unknown) => {
    assert.equal(codeOf(error), code, label);
    return true;
  });
}

/** Mesmo envelope do `withTenant`: papel `authenticated` e os dois GUCs do servidor. */
function asTenant<T>(
  clinic: string,
  actor: string,
  run: (tx: ScratchTx) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`SET LOCAL ROLE authenticated`;
    await tx`SELECT set_config('app.current_clinic', ${clinic}, true), set_config('app.current_user', ${actor}, true)`;
    return run(tx);
  }) as Promise<T>;
}
const token = () => randomBytes(32);
const email = (label: string) => `${label}.${randomUUID().slice(0, 8)}@parceiro.invalid`;

const invite = (
  clinic: string,
  actor: string,
  kind: Kind,
  to = email(kind),
  key = randomUUID(),
  hash = token(),
  history = 'doze_meses',
) =>
  asTenant(clinic, actor, async (tx) => {
    const [row] =
      await tx`SELECT public.parceiro_convite_criar(${clinic}::uuid, ${kind}, ${to}, ${hash},
      ${actor}::uuid, ${key}::uuid, ${history})::text AS id`;
    return row!.id as string;
  });
const change = (clinic: string, actor: string, link: string, action: string, key = randomUUID()) =>
  asTenant(clinic, actor, async (tx) => {
    await tx`SELECT public.parceiro_vaga_mudar(${clinic}::uuid, ${link}::uuid, ${action}, NULL, ${actor}::uuid, ${key}::uuid)`;
  });
const replace = (
  clinic: string,
  actor: string,
  link: string,
  to = email('novo'),
  key = randomUUID(),
  version?: number,
) =>
  asTenant(clinic, actor, async (tx) => {
    // Sem versão explícita, a que a tela mostraria agora.
    const [seen] = await tx`SELECT versao FROM public.parceiro_vagas(${clinic}::uuid)
      WHERE link_id = ${link}::uuid`;
    const [row] =
      await tx`SELECT public.parceiro_vaga_substituir(${clinic}::uuid, ${link}::uuid, ${to}, ${token()},
      ${actor}::uuid, ${key}::uuid, 'doze_meses', ${version ?? (seen?.versao as number) ?? 0}::integer)::text AS id`;
    return row!.id as string;
  });
const seats = (clinic: string, actor: string) =>
  asTenant(clinic, actor, async (tx) => {
    const rows = await tx`SELECT kind, estado, link_id::text AS link_id, elegivel, convidado_email
      FROM public.parceiro_vagas(${clinic}::uuid) ORDER BY kind`;
    return rows as unknown as Array<{
      kind: Kind;
      estado: string;
      link_id: string | null;
      elegivel: boolean;
      convidado_email: string | null;
    }>;
  });
const status = async (link: string) =>
  (await sql`SELECT status FROM public.clinic_partner_links WHERE id = ${link}::uuid`)[0]!
    .status as string;

async function authUser(address = `${randomUUID()}@example.invalid`): Promise<string> {
  const id = randomUUID();
  await sql`insert into auth.users (id, email) values (${id}::uuid, ${address})`;
  return id;
}
async function member(clinic: string, role: string, address?: string): Promise<string> {
  const id = await authUser(address);
  await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
    values (${id}::uuid, ${clinic}::uuid, ${`Sintético ${role}`}, ${role}::role_enum, true, now())`;
  return id;
}
async function clinic(): Promise<{ id: string; owner: string; subscription: string }> {
  const id = randomUUID();
  await sql`insert into public.clinics (id, slug, nome, status)
    values (${id}::uuid, ${`vaga-${id.slice(0, 12)}`}, 'Clínica sintética', 'active')`;
  const owner = await member(id, 'owner');
  const [catalog] = await sql`select p.id as plan_id, pr.id as price_id
    from public.plans p join public.prices pr on pr.plan_id = p.id
    where p.code = 'clinica_2026_2' and pr.billing_cycle = 'monthly' and pr.active_until is null
      and pr.campaign_code is null limit 1`;
  assert.ok(catalog, 'catálogo de planos ausente');
  const [subscription] = await sql`insert into public.subscriptions
    (clinic_id, plan_id, price_id, billing_status, current_period_end, billing_provider)
    values (${id}::uuid, ${catalog.plan_id}::uuid, ${catalog.price_id}::uuid, 'active',
      now() + interval '20 days', 'abacatepay') returning id::text`;
  return { id, owner, subscription: subscription!.id as string };
}
/** Atalho das seções de vaga: o superusuário ativa pela guarda de estados (o aceite é a seção 9). */
async function activate(link: string): Promise<string> {
  const user = await authUser();
  await sql.begin(async (tx) => {
    await tx`SELECT set_config('partner_internal.ator', ${user}, true)`;
    await tx`UPDATE public.clinic_partner_links SET status = 'ativo', user_id = ${user}::uuid, aceito_em = now()
      WHERE id = ${link}::uuid`;
  });
  return user;
}
async function expireInvite(link: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SET LOCAL session_replication_role = replica`;
    await tx`UPDATE public.clinic_partner_links SET convite_expira_em = now() - interval '1 minute' WHERE id = ${link}::uuid`;
  });
}
async function enterTrial(c: { id: string; owner: string; subscription: string }): Promise<void> {
  await sql`insert into public.trial_access_policies (clinic_id, subscription_id, owner_user_id)
    values (${c.id}::uuid, ${c.subscription}::uuid, ${c.owner}::uuid)`;
}

try {
  // T-ORI-15. Consulta o catálogo após a cadeia inteira, inclusive funções
  // sem ACL explícita que herdam EXECUTE para PUBLIC por padrão.
  const publicDefiners = await sql`
    SELECT p.oid::regprocedure::text AS routine
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND EXISTS (
         SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
          WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
       )
     ORDER BY 1`;
  assert.deepEqual([...publicDefiners], [], 'T-ORI-15: SECURITY DEFINER com EXECUTE para PUBLIC');

  // ── 1. interruptor da plataforma: fechado por padrão, retirar acesso continua ──
  const seatsModule = await import('../../src/contexts/identity/internal/partner-seats');
  const { IDENTITY_EVENTS } = await import('../../src/contexts/identity/events');
  await import('../../src/contexts/identity/internal/handlers/partner-invite-requested');
  const { runOutboxEventsNow } = await import('../../src/lib/outbox/worker');
  /** O que a action faz depois do commit: roda na fila o pedido de e-mail deste comando. */
  const drain = (key: string) =>
    runOutboxEventsNow([
      { eventType: IDENTITY_EVENTS.PARTNER_INVITE_REQUESTED, idempotencyKeys: [key] },
    ]);
  const thenSend =
    <C extends { idempotencyKey: string }>(operation: (command: C) => Promise<void>) =>
    async (command: C) => {
      await operation(command);
      await drain(command.idempotencyKey);
    };
  const mod = {
    ...seatsModule,
    invitePartner: thenSend(seatsModule.invitePartner),
    replacePartner: thenSend(seatsModule.replacePartner),
    resendPartnerInvite: thenSend(seatsModule.resendPartnerInvite),
  };
  const queueOf = (key: string) =>
    sql`select status, attempts, next_attempt_at > now() as waiting, payload::text as payload,
      coalesce(last_error, '') as error from public.outbox where idempotency_key = ${key}`;
  /** Adianta o relógio do backoff, só no banco descartável. */
  const dueNow = (key: string) =>
    sql`update public.outbox set next_attempt_at = now() where idempotency_key = ${key}`;
  const { TrialAccessError } = await import('../../src/lib/trial-access/policy');
  const A = await clinic();
  const cmd = (c: { id: string; owner: string }) => ({
    clinicId: c.id,
    actorUserId: c.owner,
    idempotencyKey: randomUUID(),
  });
  const closed = (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'closed';

  assert.equal(await mod.isPartnerManagementOpen(), false);
  await assert.rejects(
    mod.invitePartner({
      ...cmd(A),
      kind: 'contabil',
      email: email('fechado'),
      history: 'doze_meses',
    }),
    closed,
  );
  const keptLink = await invite(A.id, A.owner, 'contabil');
  const keptInvite = await invite(A.id, A.owner, 'marketing');
  const keptUser = await activate(keptLink);
  // C9: a conta tem login de banco; suspender o mantém, revogar o último vínculo o recolhe.
  await sql`select partner_internal.login_provisiona(${keptUser}::uuid, null)`;
  await sql`select partner_internal.login_provisiona(${keptUser}::uuid, ${scramVerifier('s'.repeat(32))})`;
  const loginOf = async () =>
    (
      await sql`select m.estado, r.rolcanlogin from partner_internal.partner_logins m
        join pg_roles r on r.oid = m.role_oid where m.user_id = ${keptUser}::uuid`
    )[0]!;
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'suspender' });
  assert.deepEqual([(await loginOf()).estado, (await loginOf()).rolcanlogin], ['ativo', true]);
  await assert.rejects(
    mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'reativar' }),
    closed,
  );
  await assert.rejects(
    mod.replacePartner({
      ...cmd(A),
      linkId: keptLink,
      email: email('troca'),
      history: 'doze_meses',
      version: 1,
    }),
    closed,
  );
  assert.equal((await mod.listPartnerSeats(A.id, A.owner)).length, 2);
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'revogar' });
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptInvite, change: 'cancelar' });
  assert.deepEqual([await status(keptLink), await status(keptInvite)], ['revogado', 'cancelado']);
  assert.deepEqual([(await loginOf()).estado, (await loginOf()).rolcanlogin], ['desligado', false]);
  pass(
    'sem as flags: convidar, substituir e reativar recusados; listar, suspender, revogar e cancelar funcionam',
  );

  await sql`insert into public.platform_settings (key, value)
    values ('parceiros', 'true'::jsonb), ('parceiros_gestao', 'true'::jsonb)
    on conflict (key) do update set value = excluded.value`;
  await new Promise((resolve) => setTimeout(resolve, 31_000)); // o leitor de flags guarda o valor por 30 s
  assert.equal(await mod.isPartnerManagementOpen(), true);

  // ── 2. uma vaga de cada categoria, pelo código real ──
  const B = await clinic();
  await mod.invitePartner({
    ...cmd(B),
    kind: 'contabil',
    email: '  Contador.Sintetico@Parceiro.INVALID ',
    history: 'doze_meses',
  });
  await mod.invitePartner({
    ...cmd(B),
    kind: 'marketing',
    email: email('agencia'),
    history: 'mes_atual',
  });
  const listed = await mod.listPartnerSeats(B.id, B.owner);
  assert.deepEqual(listed.map((s) => [s.kind, s.estado, s.elegivel]).sort(), [
    ['contabil', 'convite_pendente', true],
    ['marketing', 'convite_pendente', true],
  ]);
  const accountant = listed.find((s) => s.kind === 'contabil')!;
  assert.equal(accountant.convidado_email, 'contador.sintetico@parceiro.invalid');
  const [ttl] =
    await sql`select convite_expira_em - created_at between interval '6 days 23 hours 59 minutes'
    and interval '7 days 1 minute' as ok, capabilities, octet_length(convite_token_sha256) as n
    from public.clinic_partner_links where id = ${accountant.link_id}::uuid`;
  assert.deepEqual([ttl!.ok, ttl!.n], [true, 32]);
  assert.ok(!(ttl!.capabilities as string[]).includes('con:repasses'));
  const accountantToken = tokenSentTo('contador.sintetico@parceiro.invalid');
  const [stored] = await sql`select encode(convite_token_sha256, 'hex') as h
    from public.clinic_partner_links where id = ${accountant.link_id}::uuid`;
  const { createHash } = await import('node:crypto');
  assert.equal(stored!.h, createHash('sha256').update(accountantToken, 'utf8').digest('hex'));
  assert.equal(outbox.length, 2);
  pass(
    'contador e agência: um convite de cada, e-mail normalizado, 7 dias, sem repasses no padrão; e-mail leva o token e o banco só o SHA-256',
  );

  for (const kind of ['contabil', 'marketing'] as const) {
    await assert.rejects(
      mod.invitePartner({ ...cmd(B), kind, email: email('segundo'), history: 'doze_meses' }),
      (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'QS001',
    );
  }
  pass('segundo contador e segunda agência recusados (QS001)');

  const staff = `equipe.${randomUUID().slice(0, 8)}@example.invalid`;
  await member(B.id, 'attendant', staff);
  const C = await clinic();
  await assert.rejects(
    mod.invitePartner({
      ...cmd(C),
      kind: 'contabil',
      email: staff.toUpperCase(),
      history: 'doze_meses',
    }),
    (e: unknown) =>
      e instanceof mod.PartnerSeatError && e.code === 'email' && !e.message.includes(B.id),
  );
  assert.equal((await seats(C.id, C.owner)).filter((s) => s.link_id).length, 0);
  pass('e-mail de alguém da equipe (de qualquer clínica) não vira parceiro, sem dizer de onde é');

  // ── 3. concorrência ──
  const D = await clinic();
  const burst = await Promise.allSettled(
    Array.from({ length: 30 }, () => invite(D.id, D.owner, 'contabil')),
  );
  assert.equal(burst.filter((r) => r.status === 'fulfilled').length, 1);
  assert.deepEqual(
    [...new Set(burst.flatMap((r) => (r.status === 'rejected' ? [codeOf(r.reason)] : [])))],
    ['QS001'],
  );
  const E = await clinic();
  const both = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) => invite(E.id, E.owner, i % 2 ? 'contabil' : 'marketing')),
  );
  assert.equal(both.filter((r) => r.status === 'fulfilled').length, 2);
  pass('30 convites simultâneos: 1 entra e 29 recebem QS001; com as duas categorias, 1 de cada');

  // ── 4. estados ──
  const F = await clinic();
  const first = await invite(F.id, F.owner, 'contabil');
  await refused(() => change(F.id, F.owner, first, 'revogar'), 'QS004', 'revogar convite');
  await refused(() => change(F.id, F.owner, first, 'reativar'), 'QS004', 'reativar não é aceite');
  const partner = await activate(first);
  await refused(() => change(F.id, F.owner, first, 'cancelar'), 'QS004', 'cancelar ativo');
  await change(F.id, F.owner, first, 'suspender');
  await refused(() => invite(F.id, F.owner, 'contabil'), 'QS001', 'suspenso segura a vaga');
  await change(F.id, F.owner, first, 'reativar');
  assert.equal(await status(first), 'ativo');
  const eventsOf = async (id: string) =>
    (
      await sql`select action, after->>'ator' as ator, user_id::text as actor_id
      from public.audit_events where resource_type = 'clinic_partner_link' and resource_id = ${id}
      order by (after->>'version')::int`
    ).map((row) => [row.action, row.ator, row.actor_id]);
  assert.deepEqual(await eventsOf(first), [
    ['partner.invite.created', 'staff', F.owner],
    ['partner.link.activated', 'partner', partner],
    ['partner.link.suspended', 'staff', F.owner],
    ['partner.link.resumed', 'staff', F.owner],
  ]);
  pass('suspender mantém a vaga; cada ação só vale a partir do estado dela (QS004)');

  const second = await replace(F.id, F.owner, first);
  assert.deepEqual([await status(first), await status(second)], ['revogado', 'convidado']);
  assert.deepEqual((await eventsOf(first)).at(-1), ['partner.link.revoked', 'staff', F.owner]);
  const [swap] =
    await sql`select substitui_link_id::text as old from public.clinic_partner_links where id = ${second}::uuid`;
  assert.equal(swap!.old, first);
  await refused(
    () =>
      sql.begin(async (tx) => {
        await tx`SELECT set_config('partner_internal.ator', ${F.owner}, true)`;
        await tx`UPDATE public.clinic_partner_links SET status = 'ativo' WHERE id = ${first}::uuid`;
      }),
    'QS004',
    'revogado não volta',
  );
  await refused(
    () =>
      sql`UPDATE public.clinic_partner_links SET status = 'cancelado' WHERE id = ${second}::uuid`,
    'QS003',
    'escrita fora das funções',
  );
  pass(
    'substituição revoga o antigo e reserva para o novo; revogado não volta nem pelo superusuário',
  );

  await change(F.id, F.owner, second, 'cancelar');
  assert.deepEqual((await eventsOf(second)).at(-1), ['partner.invite.revoked', 'staff', F.owner]);
  assert.equal(
    (await seats(F.id, F.owner)).find((s) => s.kind === 'contabil')!.estado,
    'disponivel',
  );
  const third = await invite(F.id, F.owner, 'contabil');
  await expireInvite(third);
  assert.equal(
    (await seats(F.id, F.owner)).find((s) => s.kind === 'contabil')!.estado,
    'convite_expirado',
  );
  const fourth = await invite(F.id, F.owner, 'contabil');
  assert.deepEqual([await status(third), await status(fourth)], ['expirado', 'convidado']);
  assert.deepEqual((await eventsOf(third)).at(-1), ['partner.invite.expired', 'system', null]);
  assert.deepEqual(await eventsOf(fourth), [['partner.invite.created', 'staff', F.owner]]);
  const [paired] =
    await sql`select count(*)::int as events, count(distinct request_id)::int as requests,
      count(*) filter (where request_id = correlation_id::text)::int as correlated
    from public.audit_events where resource_type='clinic_partner_link'
      and resource_id in (${third}, ${fourth}) and after->>'origem'='convite_criar'
      and ((resource_id=${third} and action='partner.invite.expired') or
           (resource_id=${fourth} and action='partner.invite.created'))`;
  assert.deepEqual([paired!.events, paired!.requests, paired!.correlated], [2, 1, 2]);
  await activate(fourth);
  await change(F.id, F.owner, fourth, 'revogar');
  await invite(F.id, F.owner, 'contabil');
  pass('cancelar, vencer em 7 dias e revogar liberam a vaga');

  // ── 5. trial e bloqueio comercial ──
  const T = await clinic();
  const before = await invite(T.id, T.owner, 'marketing');
  await enterTrial(T);
  await assert.rejects(
    mod.invitePartner({
      ...cmd(T),
      kind: 'contabil',
      email: email('trial'),
      history: 'doze_meses',
    }),
    TrialAccessError,
  );
  await refused(() => invite(T.id, T.owner, 'contabil'), 'QS002', 'função no trial');
  await refused(
    () =>
      sql.begin(async (tx) => {
        await tx`SELECT set_config('partner_internal.ator', ${T.owner}, true)`;
        await tx`INSERT INTO public.clinic_partner_links
          (clinic_id, kind, status, convidado_email, convite_token_sha256, convite_expira_em, convidado_por)
          VALUES (${T.id}::uuid, 'contabil', 'convidado', 'x@parceiro.invalid', ${token()}, now() + interval '7 days', ${T.owner}::uuid)`;
      }),
    '23514',
    'gatilho do trial',
  );
  await change(T.id, T.owner, before, 'cancelar');
  assert.equal(await status(before), 'cancelado');
  pass('clínica em teste grátis não convida (app, função e gatilho), mas retira o que já havia');

  const G = await clinic();
  const active = await invite(G.id, G.owner, 'contabil');
  await activate(active);
  await change(G.id, G.owner, active, 'suspender');
  await sql`update public.subscriptions set billing_status = 'past_due', grace_period_until = now() - interval '1 day'
    where clinic_id = ${G.id}::uuid`;
  await refused(() => invite(G.id, G.owner, 'marketing'), 'QS002', 'inadimplente fora da carência');
  await refused(() => change(G.id, G.owner, active, 'reativar'), 'QS002', 'reativar sem pagamento');
  await sql`update public.subscriptions set grace_period_until = now() + interval '3 days' where clinic_id = ${G.id}::uuid`;
  const inGrace = await invite(G.id, G.owner, 'marketing');
  await sql`update public.clinics set status = 'suspended' where id = ${G.id}::uuid`;
  await refused(() => replace(G.id, G.owner, active), 'QS002', 'clínica suspensa');
  await change(G.id, G.owner, inGrace, 'cancelar');
  await change(G.id, G.owner, active, 'revogar');
  pass(
    'sem pagamento fora da carência ou com a clínica suspensa não abre acesso; retirar sempre funciona',
  );

  // ── 5b. início do acesso e confirmação sobre o que a tela mostrou (DJ-21, X-03) ──
  {
    const S = await clinic();
    const sinceOf = async (link: string) =>
      (
        await sql`select acesso_desde::text as d from public.clinic_partner_links where id = ${link}::uuid`
      )[0]!.d as string;
    const [month] =
      await sql`select date_trunc('month', now() at time zone timezone)::date::text as atual,
        (date_trunc('month', now() at time zone timezone) - interval '12 months')::date::text as doze
        from public.clinics where id = ${S.id}::uuid`;
    const with_ = (history: string, key = randomUUID(), hash = token(), to = email('periodo')) =>
      invite(S.id, S.owner, 'contabil', to, key, hash, history);
    const found: string[] = [];
    for (const history of ['mes_atual', 'doze_meses', 'tudo']) {
      const link = await with_(history);
      found.push(await sinceOf(link));
      await change(S.id, S.owner, link, 'cancelar');
    }
    assert.deepEqual(found, [month!.atual, month!.doze, '1900-01-01']);
    await refused(() => with_('ano_que_vem'), '22023', 'período desconhecido');
    const key = randomUUID();
    const hash = token();
    const to = email('periodo');
    const current = await with_('mes_atual', key, hash, to);
    await refused(() => with_('tudo', key, hash, to), 'QS006', 'mesma chave, outro período');
    pass(
      'as três escolhas viram a data no fuso da clínica; outra é recusada e entra na idempotência',
    );

    await activate(current);
    const versionNow = async () =>
      (
        await asTenant(
          S.id,
          S.owner,
          (tx) => tx`SELECT versao FROM public.parceiro_vagas(${S.id}::uuid)
        WHERE link_id = ${current}::uuid`,
        )
      )[0]!.versao as number;
    const seen = await versionNow();
    await change(S.id, S.owner, current, 'suspender');
    await refused(
      () => replace(S.id, S.owner, current, email('tarde'), randomUUID(), seen),
      'QS008',
      'vínculo mudou depois da confirmação',
    );
    assert.equal(await status(current), 'suspenso');
    await assert.rejects(
      mod.replacePartner({
        ...cmd(S),
        linkId: current,
        email: email('tarde'),
        history: 'tudo',
        version: seen,
      }),
      (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'QS008',
    );
    const next = await replace(
      S.id,
      S.owner,
      current,
      email('novo'),
      randomUUID(),
      await versionNow(),
    );
    assert.deepEqual([await status(current), await sinceOf(next)], ['revogado', month!.doze]);
    await refused(
      () =>
        sql.begin(async (tx) => {
          await tx`SELECT set_config('partner_internal.ator', ${S.owner}, true)`;
          await tx`UPDATE public.clinic_partner_links SET acesso_desde = DATE '1900-01-01' WHERE id = ${next}::uuid`;
        }),
      'QS004',
      'início do acesso não se altera',
    );
    pass('substituição sobre tela desatualizada não muda nada; a data do vínculo é imutável');
  }

  // ── 6. isolamento e privilégio ──
  const H = await clinic();
  const I = await clinic();
  const hLink = await invite(H.id, H.owner, 'contabil');
  await refused(
    () => change(I.id, I.owner, hLink, 'cancelar'),
    'QS004',
    'vínculo de outra clínica',
  );
  await refused(() => change(H.id, I.owner, hLink, 'cancelar'), 'QS003', 'ator de outra clínica');
  await refused(() => invite(H.id, I.owner, 'marketing'), 'QS003', 'convite por outra clínica');
  assert.equal(
    (await asTenant(I.id, I.owner, (tx) => tx`SELECT 1 FROM public.parceiro_vagas(${H.id}::uuid)`))
      .length,
    0,
  );
  assert.equal(
    (await asTenant(I.id, I.owner, (tx) => tx`SELECT id FROM public.clinic_partner_links`)).length,
    0,
  );
  assert.equal(
    (await asTenant(H.id, H.owner, (tx) => tx`SELECT id FROM public.clinic_partner_links`)).length,
    1,
  );
  pass('uma clínica não lê nem altera o vínculo de outra');

  for (const [label, statement] of [
    [
      'insert',
      `INSERT INTO public.clinic_partner_links (clinic_id, kind, status, convidado_email, convite_token_sha256, convite_expira_em, convidado_por) VALUES ('${H.id}', 'marketing', 'convidado', 'a@b.invalid', decode(repeat('00', 32), 'hex'), now(), '${H.owner}')`,
    ],
    ['update', `UPDATE public.clinic_partner_links SET status = 'cancelado'`],
    ['delete', `DELETE FROM public.clinic_partner_links`],
    ['truncate', `TRUNCATE public.clinic_partner_links`],
    ['token', `SELECT convite_token_sha256 FROM public.clinic_partner_links`],
    ['ops', `SELECT * FROM partner_internal.seat_ops`],
    ['auxiliar', `SELECT partner_internal.vagas_expira('${H.id}', 'contabil')`],
  ] as const) {
    await refused(() => asTenant(H.id, H.owner, (tx) => tx.unsafe(statement)), '42501', label);
  }
  for (const role of ['anon', 'service_role'] as const) {
    await refused(
      () =>
        sql.begin(async (tx) => {
          await tx.unsafe(`SET LOCAL ROLE ${role}`);
          await tx`SELECT * FROM public.parceiro_vagas(${H.id}::uuid)`;
        }),
      '42501',
      role,
    );
  }
  const [catalog] = await sql`select
      (select rolcanlogin or rolbypassrls or rolsuper from pg_roles where rolname = 'qoro_seats_owner') as forte,
      (select count(*)::int from pg_auth_members where roleid = 'qoro_seats_owner'::regrole or member = 'qoro_seats_owner'::regrole) as membros`;
  assert.equal(catalog!.forte, false);
  console.log(`INFO: associações do papel qoro_seats_owner no catálogo: ${catalog!.membros}`);
  pass(
    'sem escrita direta, sem token legível, sem execução por anon ou service_role; dono sem login nem bypass',
  );

  const attendant = await member(H.id, 'attendant');
  const manager = await member(H.id, 'gestor');
  await refused(() => invite(H.id, attendant, 'marketing'), 'QS003', 'recepção');
  await refused(() => invite(H.id, manager, 'marketing'), 'QS003', 'gestor sem delegação');
  await sql`insert into public.user_permission_overrides (user_id, clinic_id, permission_code, granted, granted_by)
    values (${manager}::uuid, ${H.id}::uuid, 'manage:partners', true, ${manager}::uuid)`;
  await refused(() => invite(H.id, manager, 'marketing'), 'QS003', 'delegação feita por gestor');
  await sql`update public.user_permission_overrides set granted_by = ${H.owner}::uuid
    where user_id = ${manager}::uuid and permission_code = 'manage:partners'`;
  await invite(H.id, manager, 'marketing');
  await refused(
    () =>
      sql.begin(async (tx) => {
        await tx`SET LOCAL ROLE authenticated`;
        await tx`SELECT set_config('app.current_clinic', ${H.id}, true), set_config('app.current_user', ${attendant}, true)`;
        await tx`SELECT public.parceiro_vaga_mudar(${H.id}::uuid, ${hLink}::uuid, 'cancelar', NULL, ${H.owner}::uuid, ${randomUUID()}::uuid)`;
      }),
    'QS003',
    'ator diferente da sessão',
  );
  await refused(
    () => invite(F.id, partner, 'marketing'),
    'QS003',
    'identidade de parceiro sem profile',
  );
  pass(
    'só o titular, ou o gestor delegado pelo titular, gere; recepção, parceiro e ator trocado são recusados',
  );

  // ── 7. idempotência e invariantes ──
  const J = await clinic();
  const key = randomUUID();
  const hash = token();
  const to = email('idem');
  const one = await invite(J.id, J.owner, 'contabil', to, key, hash);
  assert.equal(await invite(J.id, J.owner, 'contabil', to, key, hash), one);
  await refused(
    () => invite(J.id, J.owner, 'contabil', email('outro'), key, hash),
    'QS006',
    'chave reutilizada',
  );
  const key2 = randomUUID();
  const hash2 = token();
  const to2 = email('idem10');
  const repeated = await Promise.all(
    Array.from({ length: 10 }, () => invite(J.id, J.owner, 'marketing', to2, key2, hash2)),
  );
  assert.equal(new Set(repeated).size, 1);
  pass(
    'repetir o mesmo pedido devolve o mesmo vínculo; a mesma chave com outros dados é recusada (QS006)',
  );

  const K = await clinic();
  const unexpected = new Set<string>();
  for (let round = 0; round < 25; round += 1) {
    const current = (await seats(K.id, K.owner)).find((s) => s.kind === 'contabil')!;
    const link = current.link_id;
    if (link && current.estado === 'convite_pendente' && round % 3 === 0) await activate(link);
    const results = await Promise.allSettled([
      invite(K.id, K.owner, 'contabil'),
      invite(K.id, K.owner, 'contabil'),
      ...(link
        ? [
            change(K.id, K.owner, link, 'cancelar'),
            change(K.id, K.owner, link, 'revogar'),
            replace(K.id, K.owner, link),
          ]
        : []),
    ]);
    for (const r of results) {
      if (r.status === 'rejected' && !['QS001', 'QS004', 'QS005'].includes(codeOf(r.reason))) {
        unexpected.add(`${codeOf(r.reason)} ${String(r.reason)}`);
      }
    }
  }
  assert.deepEqual([...unexpected], []);
  const [invariant] = await sql`select count(*)::int as n from (
      select 1 from public.clinic_partner_links where status in ('convidado', 'ativo', 'suspenso')
      group by clinic_id, kind having count(*) > 1) x`;
  assert.equal(invariant!.n, 0);
  const [trail] = await sql`select count(*)::int as n from public.clinic_partner_links l
    where l.version <> (select count(*) from public.audit_events a
      where a.resource_type = 'clinic_partner_link' and a.resource_id = l.id::text)`;
  assert.equal(trail!.n, 0);
  const [leak] = await sql`select count(*)::int as n from public.audit_events
    where resource_type = 'clinic_partner_link'
      and ((coalesce(before::text, '') || coalesce(after::text, '')) ~ '(@|[0-9a-f]{64})'
        or action not in ('partner.invite.created', 'partner.invite.resent', 'partner.invite.revoked',
          'partner.invite.expired', 'partner.link.activated', 'partner.link.suspended',
          'partner.link.resumed', 'partner.link.revoked') or after->>'ator' is null)`;
  assert.equal(leak!.n, 0);
  pass(
    '25 rodadas concorrentes só recusam com QS001/QS004/QS005; nunca duas na mesma vaga; um evento por versão, sem e-mail',
  );

  // ── 8. catálogo de capacidades: código e banco iguais ──
  const caps = await import('../../src/lib/auth/partner-capabilities');
  for (const kind of ['contabil', 'marketing'] as const) {
    const [row] = await sql`select partner_internal.vagas_capacidades(${kind}) as all_caps,
      partner_internal.vagas_capacidades_padrao(${kind}) as default_caps`;
    assert.deepEqual(row!.all_caps, [...caps.PARTNER_CAPABILITIES[kind]]);
    assert.deepEqual(row!.default_caps, caps.defaultPartnerCapabilities(kind));
  }
  await refused(
    () =>
      sql.begin(async (tx) => {
        await tx`SELECT set_config('partner_internal.ator', ${J.owner}, true)`;
        await tx`UPDATE public.clinic_partner_links SET status = 'cancelado', encerrado_em = now() WHERE id = ${one}::uuid`;
        await tx`SET LOCAL session_replication_role = replica`;
        await tx`UPDATE public.clinic_partner_links SET capabilities = ARRAY['mkt:painel'] WHERE id = ${one}::uuid`;
      }),
    '23514',
    'capacidade de outra categoria',
  );
  pass(
    'catálogo de capacidades idêntico no código e no banco; capacidade de outra categoria é recusada',
  );

  // ── 9. envio e aceite pelo código real (T-PAR-02) ──
  const accept = await import('../../src/contexts/identity/internal/partner-accept');
  const { lookupPartnerResume } = await import('../../src/lib/auth/partner-resume');
  const hashOf = (address: string) => accept.inviteTokenHashHex(tokenSentTo(address));
  // C9: a leitura do portal agora é pelo login de banco da própria conta (partner_api.acessos(), provada em
  // partner-api-db.ts). Aqui só conferimos o estado do vínculo que a vaga produz, pela mesma regra de filtro.
  const listPartnerAccess = async (userId: string) =>
    (await sql`
      select l.id::text as id, c.nome as "clinicName", l.kind, l.status
        from public.clinic_partner_links l join public.clinics c on c.id = l.clinic_id
       where l.user_id = ${userId}::uuid and l.status in ('ativo', 'suspenso')
       order by c.nome, l.kind`) as unknown as Array<{ kind: string; status: string }>;
  const confirmedUser = async (address: string) => {
    const id = await authUser(address);
    await sql`update auth.users set email_confirmed_at = now() where id = ${id}::uuid`;
    return id;
  };
  const versionOf = async (link: string) =>
    (await sql`select version from public.clinic_partner_links where id = ${link}::uuid`)[0]!
      .version as number;
  const send = async (c: { id: string; owner: string }, kind: Kind, address = email(kind)) => {
    await mod.invitePartner({ ...cmd(c), kind, email: address, history: 'doze_meses' });
    const link = (await seats(c.id, c.owner)).find((s) => s.kind === kind)!.link_id!;
    return { address, link, hash: hashOf(address) };
  };

  const L = await clinic();
  const lost = email('queda');
  const attempt = {
    ...cmd(L),
    kind: 'contabil' as const,
    email: lost,
    history: 'doze_meses' as const,
  };
  mailDown = true;
  await seatsModule.invitePartner(attempt);
  assert.equal(mailTo(lost).length, 0, 'nada sai antes do consumo da fila');
  const down = await drain(attempt.idempotencyKey);
  assert.deepEqual([down.processed, down.failed], [0, 1]);
  const reserved = (await seats(L.id, L.owner)).find((s) => s.kind === 'contabil')!;
  assert.equal(reserved.estado, 'convite_pendente');
  const request = { clinicId: L.id, requestKey: attempt.idempotencyKey };
  assert.equal(await seatsModule.isPartnerInviteSent(request), false);
  // 1ª falha: o outbox libera a nova tentativa na hora (atraso 0).
  const [retryNow] = await queueOf(attempt.idempotencyKey);
  assert.deepEqual(
    [retryNow!.status, retryNow!.attempts, retryNow!.waiting],
    ['pending', 1, false],
  );
  // Repetir a confirmação tenta de novo; com o envio ainda fora, o evento passa a esperar.
  await mod.invitePartner(attempt);
  assert.equal((await queueOf(attempt.idempotencyKey)).length, 1, 'um pedido, um evento');
  const [waiting] = await queueOf(attempt.idempotencyKey);
  assert.deepEqual([waiting!.status, waiting!.attempts, waiting!.waiting], ['pending', 2, true]);
  for (const secret of [lost, tokenSentTo(lost)]) {
    assert.ok(!String(waiting!.payload).includes(secret), 'payload sem e-mail nem token');
    assert.ok(!String(waiting!.error).includes(secret), 'erro gravado sem e-mail nem token');
  }
  mailDown = false;
  await mod.invitePartner(attempt);
  assert.equal(mailTo(lost).length, 2, 'repetir o pedido não fura a espera');
  assert.equal(await seatsModule.isPartnerInviteSent(request), false, 'em espera não é enviado');
  await dueNow(attempt.idempotencyKey);
  assert.equal((await drain(attempt.idempotencyKey)).processed, 1);
  assert.equal(
    (await seats(L.id, L.owner)).find((s) => s.kind === 'contabil')!.link_id,
    reserved.link_id,
  );
  const mails = mailTo(lost);
  assert.deepEqual(
    [mails.length, new Set(mails.map((m) => m.key)).size, new Set(mails.map((m) => m.text)).size],
    [3, 1, 1],
  );
  const [sent] = await queueOf(attempt.idempotencyKey);
  assert.deepEqual([sent!.status, sent!.attempts], ['processed', 3]);
  assert.equal(await seatsModule.isPartnerInviteSent(request), true);
  assert.equal(
    await seatsModule.isPartnerInviteSent({ ...request, clinicId: randomUUID() }),
    false,
    'outra clínica não enxerga o pedido',
  );
  await mod.invitePartner(attempt);
  assert.equal(mailTo(lost).length, 3, 'depois de processado, a mesma chave não reenvia');
  pass(
    'fila: e-mail que não sai mantém a vaga e fica pendente; a nova tentativa envia o mesmo link com a mesma chave; depois de processado nada se repete',
  );

  const invitedRow = await accept.readInviteRow(hashOf(lost));
  assert.deepEqual(
    [
      invitedRow?.status,
      invitedRow?.kind,
      invitedRow?.email,
      invitedRow?.expired,
      invitedRow?.userId,
      invitedRow?.eligible,
    ],
    ['convidado', 'contabil', lost, false, null, true],
  );
  assert.equal(await accept.readInviteRow('00'.repeat(32)), null);
  assert.equal(await lookupPartnerResume(randomUUID(), `  ${lost.toUpperCase()} `), 'pending');
  assert.equal(await lookupPartnerResume(randomUUID(), email('ninguem')), 'none');

  const stranger = await confirmedUser(email('outra-pessoa'));
  assert.equal(await accept.acceptInviteLink(hashOf(lost), stranger), 'invalid');
  const invitee = await authUser(lost);
  assert.equal(
    await accept.acceptInviteLink(hashOf(lost), invitee),
    'invalid',
    'e-mail não confirmado',
  );
  assert.equal(await accept.acceptInviteLink('00'.repeat(32), invitee), 'invalid');
  await sql`update auth.users set email_confirmed_at = now() where id = ${invitee}::uuid`;
  assert.equal(await status(reserved.link_id!), 'convidado');
  pass('outro e-mail, e-mail não confirmado e token desconhecido não aceitam e não mudam nada');

  assert.equal(await accept.acceptInviteLink(hashOf(lost), invitee), 'accepted');
  const [bound] = await sql`select status, user_id::text as user_id, aceito_em is not null as dated
    from public.clinic_partner_links where id = ${reserved.link_id}::uuid`;
  assert.deepEqual([bound!.status, bound!.user_id, bound!.dated], ['ativo', invitee, true]);
  const afterAccept = await versionOf(reserved.link_id!);
  const accepted = await eventsOf(reserved.link_id!);
  assert.deepEqual(
    accepted.filter(([action]) => action === 'partner.link.activated'),
    [['partner.link.activated', 'partner', invitee]],
  );
  assert.equal(await accept.acceptInviteLink(hashOf(lost), invitee), 'accepted');
  assert.deepEqual(await eventsOf(reserved.link_id!), accepted);
  assert.equal(await versionOf(reserved.link_id!), afterAccept);
  assert.equal(await accept.acceptInviteLink(hashOf(lost), stranger), 'invalid');
  assert.equal(await lookupPartnerResume(stranger, lost), 'none');
  // Retomada no login: o vínculo ativo é achado pela conta que aceitou, e só por ela.
  assert.equal(await lookupPartnerResume(invitee, email('ninguem')), 'pending');
  const [actor] = await sql`select count(*)::int as n from public.audit_events
    where resource_type = 'clinic_partner_link' and resource_id = ${reserved.link_id!}`;
  assert.equal(actor!.n, afterAccept);
  pass('o convidado aceita uma vez; repetir não grava de novo; outra pessoa não toma o vínculo');

  assert.deepEqual(
    (await listPartnerAccess(invitee)).map((a) => [a.kind, a.status]),
    [['contabil', 'ativo']],
  );
  assert.equal((await listPartnerAccess(stranger)).length, 0);
  await change(L.id, L.owner, reserved.link_id!, 'suspender');
  assert.equal(
    await lookupPartnerResume(invitee, email('ninguem')),
    'blocked',
    'suspenso não retoma nem abre cadastro',
  );
  assert.deepEqual(
    (await listPartnerAccess(invitee)).map((a) => a.status),
    ['suspenso'],
  );
  assert.equal(
    await accept.acceptInviteLink(hashOf(lost), invitee),
    'invalid',
    'suspenso não se reativa pelo link',
  );
  await change(L.id, L.owner, reserved.link_id!, 'revogar');
  assert.equal(await lookupPartnerResume(invitee, lost), 'none');
  assert.equal((await listPartnerAccess(invitee)).length, 0);
  assert.equal(
    await accept.acceptInviteLink(hashOf(lost), invitee),
    'invalid',
    'revogado não volta pelo link',
  );
  pass('a pessoa lista só os próprios vínculos; link antigo não reativa suspenso nem revogado');

  const M = await clinic();
  const stale = await send(M, 'contabil');
  const staleUser = await confirmedUser(stale.address);
  await expireInvite(stale.link);
  assert.equal(await lookupPartnerResume(staleUser, stale.address), 'none');
  assert.equal(await accept.acceptInviteLink(stale.hash, staleUser), 'expired');
  assert.equal(await status(stale.link), 'expirado');
  assert.equal(await accept.acceptInviteLink(stale.hash, staleUser), 'invalid');
  const cancelled = await send(M, 'marketing');
  await change(M.id, M.owner, cancelled.link, 'cancelar');
  assert.equal(
    await accept.acceptInviteLink(cancelled.hash, await confirmedUser(cancelled.address)),
    'invalid',
  );
  const swapped = await send(M, 'contabil');
  const nextAddress = email('substituto');
  const swappedUser = await confirmedUser(swapped.address);
  assert.equal(await accept.acceptInviteLink(swapped.hash, swappedUser), 'accepted');
  await mod.replacePartner({
    ...cmd(M),
    linkId: swapped.link,
    email: nextAddress,
    history: 'tudo',
    version: await versionOf(swapped.link),
  });
  assert.equal(await accept.acceptInviteLink(swapped.hash, swappedUser), 'invalid');
  assert.equal(
    await accept.acceptInviteLink(hashOf(nextAddress), await confirmedUser(nextAddress)),
    'accepted',
  );
  pass('convite vencido fica expirado; cancelado e substituído não aceitam; o novo link vale');

  // N-16: uma única conta preenche o critério; cada uma das outras falha em um só ponto.
  const reconcile = await import('../../src/contexts/identity/internal/partner-reconcile');
  const markedAccount = async (
    inviteId: string,
    options: { days?: number; confirmed?: boolean; entered?: boolean; address?: string } = {},
  ) => {
    const id = randomUUID();
    const days = options.days ?? 8;
    await sql`insert into auth.users (id, email, raw_app_meta_data, created_at, email_confirmed_at, last_sign_in_at)
      values (${id}::uuid, ${options.address ?? email('orfa')},
              ${sql.json({ qoro_partner: { password: 'pending', invite: inviteId } })},
              now() - make_interval(days => ${days}),
              ${options.confirmed ? new Date() : null}, ${options.entered ? new Date() : null})`;
    return id;
  };
  const orphan = await markedAccount(cancelled.link);
  await markedAccount(cancelled.link, { days: 6 });
  await markedAccount(cancelled.link, { confirmed: true });
  await markedAccount(cancelled.link, { entered: true });
  await markedAccount(randomUUID());
  const stillInvited = await send(await clinic(), 'contabil');
  await markedAccount(cancelled.link, { address: stillInvited.address });
  const employee = await markedAccount(cancelled.link);
  await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
    values (${employee}::uuid, ${M.id}::uuid, 'Sintético com perfil', 'attendant'::role_enum, true, now())`;
  assert.deepEqual(
    (await reconcile.findOrphanPartnerAccounts()).map((o) => [o.userId, o.inviteId, o.clinicId]),
    [[orphan, cancelled.link, M.id]],
  );
  pass('reconciliador: só a conta de convite encerrado, velha, nunca usada e sem perfil é órfã');

  // Conferência de uma conta só (recheque antes da exclusão): a mesma regra da seleção.
  assert.deepEqual(
    (await reconcile.findOrphanPartnerAccounts(orphan)).map((o) => o.userId),
    [orphan],
  );
  assert.equal((await reconcile.findOrphanPartnerAccounts(employee)).length, 0);
  assert.equal((await reconcile.findOrphanPartnerAccounts(randomUUID())).length, 0);
  // Corrida: um vínculo aparece para a conta depois da seleção e a conferência a exclui.
  const raced = await markedAccount(cancelled.link);
  assert.deepEqual(
    (await reconcile.findOrphanPartnerAccounts(raced)).map((o) => o.userId),
    [raced],
  );
  await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
    values (${raced}::uuid, ${M.id}::uuid, 'Sintético com perfil depois', 'attendant'::role_enum, true, now())`;
  assert.equal((await reconcile.findOrphanPartnerAccounts(raced)).length, 0);
  pass(
    'reconciliador: a conferência de uma conta só usa a regra da seleção e vê a mudança de elegibilidade',
  );

  // Intenção sem fim: só a última trilha do convite, com a conta já ausente do Auth e fora da carência.
  const orphanTrail = async (inviteId: string, action: string, user: string, minutesAgo: number) =>
    sql`insert into public.audit_events (clinic_id, user_id, action, resource_type, resource_id, after, created_at)
      values (${M.id}::uuid, null, ${action}, 'clinic_partner_link', ${inviteId},
              ${sql.json({ conta: user })}, now() - make_interval(mins => ${minutesAgo}))`;
  const goneUser = randomUUID();
  const intentOnly = randomUUID();
  const intentThenEnd = randomUUID();
  const intentRecent = randomUUID();
  const intentAlive = randomUUID();
  await orphanTrail(intentOnly, 'parceiro.conta.orfa_remocao_iniciada', goneUser, 30);
  await orphanTrail(intentThenEnd, 'parceiro.conta.orfa_remocao_iniciada', randomUUID(), 40);
  await orphanTrail(intentThenEnd, 'parceiro.conta.orfa_removida', randomUUID(), 30);
  await orphanTrail(intentRecent, 'parceiro.conta.orfa_remocao_iniciada', randomUUID(), 1);
  await orphanTrail(intentAlive, 'parceiro.conta.orfa_remocao_iniciada', orphan, 30);
  assert.deepEqual(
    (await reconcile.findUnfinishedRemovals()).map((o) => [o.inviteId, o.userId, o.clinicId]),
    [[intentOnly, goneUser, M.id]],
  );
  pass(
    'reconciliador: só a intenção sem fim, fora da carência e com a conta já ausente é recuperada',
  );

  const N = await clinic();
  const unpaid = await send(N, 'contabil');
  const unpaidUser = await confirmedUser(unpaid.address);
  await sql`update public.subscriptions set billing_status = 'past_due', grace_period_until = now() - interval '1 day'
    where clinic_id = ${N.id}::uuid`;
  assert.equal(await accept.acceptInviteLink(unpaid.hash, unpaidUser), 'unavailable');
  assert.equal((await accept.readInviteRow(unpaid.hash))?.eligible, false);
  const O = await clinic();
  const trialInvite = await send(O, 'marketing');
  await enterTrial(O);
  assert.equal(
    await accept.acceptInviteLink(trialInvite.hash, await confirmedUser(trialInvite.address)),
    'unavailable',
  );
  assert.deepEqual(
    [await status(unpaid.link), await status(trialInvite.link)],
    ['convidado', 'convidado'],
  );
  pass('sem pagamento ou em teste grátis, o aceite é recusado e o convite fica como estava');

  const P = await clinic();
  const later = await send(P, 'contabil');
  const laterUser = await confirmedUser(later.address);
  const addProfile = (clinicId: string, id: string) =>
    sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
      values (${id}::uuid, ${clinicId}::uuid, 'Sintético', 'attendant', true, now())`;
  await addProfile((await clinic()).id, laterUser);
  assert.equal(await accept.acceptInviteLink(later.hash, laterUser), 'staff');
  const Q = await clinic();
  const partnerFirst = await send(Q, 'contabil');
  const partnerUser = await confirmedUser(partnerFirst.address);
  assert.equal(await accept.acceptInviteLink(partnerFirst.hash, partnerUser), 'accepted');
  await refused(() => addProfile(P.id, partnerUser), 'QS007', 'parceiro não entra na equipe');
  await change(Q.id, Q.owner, partnerFirst.link, 'suspender');
  await refused(() => addProfile(P.id, partnerUser), 'QS007', 'suspenso continua parceiro');
  pass('equipe não aceita convite e parceiro ativo ou suspenso não ganha perfil de equipe (QS007)');

  const outcomes = { partner: 0, staff: 0 };
  for (let round = 0; round < 12; round += 1) {
    const raced = await send(await clinic(), 'contabil');
    const user = await confirmedUser(raced.address);
    // Clínica nova por rodada: reaproveitar uma só esgotava as vagas de equipe do plano
    // quando a equipe vencia várias vezes, e a recusa vinha do limite, não da identidade.
    const R = await clinic();
    const [joined, accepted] = await Promise.allSettled([
      addProfile(R.id, user),
      accept.acceptInviteLink(raced.hash, user),
    ]);
    assert.equal(accepted.status, 'fulfilled');
    const outcome = accepted.status === 'fulfilled' ? accepted.value : '';
    const [both] = await sql`select
        (select count(*)::int from public.profiles where id = ${user}::uuid) as staff,
        (select count(*)::int from public.clinic_partner_links where user_id = ${user}::uuid) as partner`;
    assert.equal(both!.staff + both!.partner, 1, 'nunca as duas identidades');
    if (outcome === 'accepted') {
      assert.equal(joined.status === 'rejected' ? codeOf(joined.reason) : '', 'QS007');
      outcomes.partner += 1;
    } else {
      assert.deepEqual([outcome, joined.status], ['staff', 'fulfilled']);
      outcomes.staff += 1;
    }
  }
  console.log(
    `INFO: corrida equipe x parceiro: ${outcomes.partner} parceiro, ${outcomes.staff} equipe`,
  );
  pass('12 corridas entre entrar na equipe e aceitar: sempre uma identidade só');

  const S = await clinic();
  const twice = await send(S, 'contabil');
  const twiceUser = await confirmedUser(twice.address);
  const burstAccept = await Promise.all(
    Array.from({ length: 10 }, () => accept.acceptInviteLink(twice.hash, twiceUser)),
  );
  assert.deepEqual([...new Set(burstAccept)], ['accepted']);
  assert.equal(await versionOf(twice.link), 2);
  pass('10 aceites simultâneos da mesma pessoa gravam uma vez');

  for (const role of ['anon', 'authenticated', 'service_role'] as const) {
    await refused(
      () =>
        sql.begin(async (tx) => {
          await tx.unsafe(`SET LOCAL ROLE ${role}`);
          await tx`SELECT public.parceiro_convite_aceitar(decode(${twice.hash}, 'hex'), ${twiceUser}::uuid)`;
        }),
      '42501',
      `aceite por ${role}`,
    );
  }
  pass('o aceite não roda por anon, authenticated nem service_role');

  // ── 9a. fila do e-mail (X-03) ──
  {
    const T = await clinic();
    const to = email('fila');
    await mod.invitePartner({ ...cmd(T), kind: 'contabil', email: to, history: 'doze_meses' });
    const link = (await seats(T.id, T.owner)).find((s) => s.kind === 'contabil')!.link_id!;
    const eventsOfT = async () =>
      (await sql`select count(*)::int as n from public.outbox where clinic_id = ${T.id}::uuid`)[0]!
        .n as number;
    const holder = await confirmedUser(to);
    assert.equal(await accept.acceptInviteLink(hashOf(to), holder), 'accepted');
    const before = await eventsOfT();

    const occupied = { ...cmd(T), kind: 'contabil' as const, email: email('ocupada') };
    await assert.rejects(
      seatsModule.invitePartner({ ...occupied, history: 'doze_meses' }),
      (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'QS001',
    );
    await assert.rejects(
      seatsModule.replacePartner({
        ...cmd(T),
        linkId: link,
        email: staff,
        history: 'doze_meses',
        version: await versionOf(link),
      }),
      (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'email',
    );
    assert.equal(await eventsOfT(), before);
    assert.equal(await status(link), 'ativo');
    pass('recusa (vaga ocupada ou e-mail de equipe) não muda a vaga nem enfileira e-mail');

    const next = email('fila-novo');
    const swap = {
      ...cmd(T),
      linkId: link,
      email: next,
      history: 'doze_meses' as const,
      version: await versionOf(link),
    };
    mailDown = true;
    await mod.replacePartner(swap);
    mailDown = false;
    const newLink = (await seats(T.id, T.owner)).find((s) => s.kind === 'contabil')!;
    assert.deepEqual(
      [newLink.convidado_email, newLink.estado, await status(link)],
      [next, 'convite_pendente', 'revogado'],
    );
    assert.equal((await queueOf(swap.idempotencyKey))[0]!.status, 'pending');
    await mod.resendPartnerInvite({ ...cmd(T), linkId: newLink.link_id! });
    assert.ok(await accept.readInviteRow(hashOf(next)));
    pass('substituição com falha de envio permanece e o reenvio entrega o link novo');

    const emailsBefore = mailTo(next).length;
    await dueNow(swap.idempotencyKey);
    assert.equal((await drain(swap.idempotencyKey)).processed, 1);
    assert.equal(mailTo(next).length, emailsBefore, 'link já trocado pelo reenvio não é enviado');

    const gone = email('fila-cancelado');
    await change(T.id, T.owner, newLink.link_id!, 'cancelar');
    const cancelledSend = { ...cmd(T), kind: 'contabil' as const, email: gone };
    await seatsModule.invitePartner({ ...cancelledSend, history: 'doze_meses' });
    const pendingLink = (await seats(T.id, T.owner)).find((s) => s.kind === 'contabil')!.link_id!;
    await change(T.id, T.owner, pendingLink, 'cancelar');
    assert.equal((await drain(cancelledSend.idempotencyKey)).processed, 1);
    assert.equal(mailTo(gone).length, 0);
    pass('convite reenviado ou cancelado antes do consumo não gera e-mail antigo');
  }

  // ── 9b. reenvio (V2 / TC-PAR-08) ──
  {
    const R = await clinic();
    const to = email('reenvio');
    await mod.invitePartner({ ...cmd(R), kind: 'contabil', email: to, history: 'doze_meses' });
    const linkId = (await seats(R.id, R.owner)).find((s) => s.kind === 'contabil')!.link_id!;
    const row = () =>
      sql`select encode(convite_token_sha256, 'hex') as hash, convite_expira_em::text as expira
              from public.clinic_partner_links where id = ${linkId}::uuid`;
    const [original] = await row();
    const oldToken = tokenSentTo(to);
    const again = { ...cmd(R), linkId };
    await mod.resendPartnerInvite(again);
    const newToken = tokenSentTo(to);
    const [renewed] = await row();
    assert.notEqual(newToken, oldToken);
    assert.notEqual(renewed!.hash, original!.hash);
    assert.equal(renewed!.expira, original!.expira);
    assert.equal(await accept.readInviteRow(accept.inviteTokenHashHex(oldToken)), null);
    assert.ok(await accept.readInviteRow(accept.inviteTokenHashHex(newToken)));

    const delivered = mailTo(to).length;
    await mod.resendPartnerInvite(again);
    assert.equal(mailTo(to).length, delivered, 'mesmo pedido já enviado não envia de novo');
    assert.equal(tokenSentTo(to), newToken);
    assert.deepEqual(await eventsOf(linkId), [
      ['partner.invite.created', 'staff', R.owner],
      ['partner.invite.resent', 'staff', R.owner],
    ]);
    pass(
      'reenvio troca o link no mesmo convite: o antigo morre, o prazo fica e a trilha registra uma vez',
    );

    const refusedAs = (code: string, command: Parameters<typeof mod.resendPartnerInvite>[0]) =>
      assert.rejects(
        mod.resendPartnerInvite(command),
        (e: unknown) => e instanceof mod.PartnerSeatError && e.code === code,
      );
    const Other = await clinic();
    await refusedAs('QS004', { ...cmd(Other), linkId });
    await expireInvite(linkId);
    await refusedAs('QS004', { ...cmd(R), linkId });
    await mod.invitePartner({ ...cmd(R), kind: 'contabil', email: to, history: 'doze_meses' });
    const live = (await seats(R.id, R.owner)).find((s) => s.kind === 'contabil')!.link_id!;
    await activate(live);
    await refusedAs('QS004', { ...cmd(R), linkId: live });
    pass('reenvio recusado para outra clínica, convite vencido e acesso já ativo');
  }
} finally {
  await cluster.stop();
}

// ── 10. a 0177 aplicada por um migrador sem superusuário (como o `postgres` do Supabase) ──
const limited = await startScratchSchema({
  port: PORT + 1,
  maxConnections: 1, // a troca de sessão tem de valer para a conexão que aplica a 0177
  beforeMigration: {
    file: '0177_partner_links.sql',
    run: async (admin) => {
      await admin.unsafe(`
        CREATE ROLE qoro_migrator NOLOGIN NOSUPERUSER CREATEROLE BYPASSRLS;
        GRANT anon, authenticated, service_role TO qoro_migrator;
        ALTER SCHEMA public OWNER TO qoro_migrator;
        GRANT CREATE ON DATABASE postgres TO qoro_migrator;
        GRANT USAGE ON SCHEMA auth TO qoro_migrator;
        GRANT SELECT, REFERENCES ON auth.users TO qoro_migrator;
        DO $$ DECLARE r record; BEGIN
          FOR r IN SELECT c.oid::regclass AS rel FROM pg_class c
                    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') LOOP
            EXECUTE format('ALTER TABLE %s OWNER TO qoro_migrator', r.rel);
          END LOOP;
          FOR r IN SELECT p.oid::regprocedure AS fn FROM pg_proc p
                    WHERE p.pronamespace = 'public'::regnamespace
                      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
            EXECUTE format('ALTER FUNCTION %s OWNER TO qoro_migrator', r.fn);
          END LOOP;
        END $$;
        SET SESSION AUTHORIZATION qoro_migrator;`);
    },
  },
});
try {
  const [who] = await limited.sql`select current_user as name,
    (select rolsuper from pg_roles where rolname = current_user) as super`;
  assert.deepEqual([who!.name, who!.super], ['qoro_migrator', false]);
  // S2-12. O banco hospedado pode apenas emitir um aviso ao recusar o GRANT.
  // A prova usa a mesma sessão do aplicador e confere o privilégio efetivo antes do recuo.
  const rollback = new Error('recuar prova de USAGE');
  await assert.rejects(
    limited.sql.begin(async (tx) => {
      const [applicator] = await tx`select session_user as login, current_user as role,
      (select rolsuper from pg_roles where rolname=current_user) as super,
      has_schema_privilege(current_user, 'auth', 'USAGE') as allowed,
      has_schema_privilege(current_user, 'auth', 'USAGE WITH GRANT OPTION') as delegable,
      has_schema_privilege('qoro_partner_definer','auth','USAGE') as initial`;
      assert.deepEqual(
        [
          applicator!.login,
          applicator!.role,
          applicator!.super,
          applicator!.allowed,
          applicator!.delegable,
          applicator!.initial,
        ],
        ['qoro_migrator', 'qoro_migrator', false, true, false, false],
      );
      try {
        await tx.savepoint(async (sp) => {
          await sp`grant usage on schema auth to qoro_partner_definer`;
        });
      } catch (error) {
        if (codeOf(error) !== '42501') throw error;
      }
      const [after] =
        await tx`select has_schema_privilege('qoro_partner_definer','auth','USAGE') as allowed`;
      assert.equal(after!.allowed, false);
      throw rollback;
    }),
    (error: unknown) => error === rollback,
  );
  const [rolledBack] =
    await limited.sql`select current_user as role, has_schema_privilege('qoro_partner_definer','auth','USAGE') as allowed`;
  assert.deepEqual([rolledBack!.role, rolledBack!.allowed], ['qoro_migrator', false]);
  pass(
    'S2-12: qoro_migrator sem superusuário não delega USAGE em auth ao qoro_partner_definer, antes, depois do GRANT e após ROLLBACK',
  );

  const [grants] = await limited.sql`select
      has_function_privilege('qoro_migrator', 'public.parceiro_convite_aceitar(bytea, uuid)', 'EXECUTE') as server,
      has_function_privilege('authenticated', 'public.parceiro_convite_aceitar(bytea, uuid)', 'EXECUTE') as tenant,
      (select count(*)::int from pg_auth_members where member = 'qoro_seats_owner'::regrole) as member_of,
      (select bool_or(set_option or inherit_option) from pg_auth_members
        where roleid = 'qoro_seats_owner'::regrole and member = 'qoro_migrator'::regrole) as usable`;
  assert.deepEqual(
    [grants!.server, grants!.tenant, grants!.member_of, grants!.usable ?? false],
    [true, false, 0, false],
  );
  await assert.rejects(
    limited.sql`select public.parceiro_convite_aceitar(decode(repeat('00', 32), 'hex'), gen_random_uuid())`,
    (e: unknown) => codeOf(e) === 'QS005',
  );
  pass(
    '0177 aplica sem superusuário: o servidor executa o aceite, a Data API não, e o migrador não fica usando o papel dono',
  );
  console.log(`\nOK — ${passed} provas das vagas e do aceite (0177) em Postgres descartável.`);
} finally {
  await limited.stop();
}
