/**
 * Vagas de parceiro (T-ORI-03, E-01 a E-04, migration 0177) em PostgreSQL DESCARTÁVEL, com o schema real
 * e o código real (`partner-seats.ts`). Só dados sintéticos; nada de DEV nem de produção.
 *
 * Cobre as verificações V01–V28 do protótipo ORI-PARCEIROS-VAGAS, menos o aceite (V07–V11, que é da
 * T-PAR-02): o vínculo `ativo` é montado aqui pelo superusuário.
 *
 *   SECURITY_PG_BIN=... PORT=55655 NODE_OPTIONS=--conditions=react-server npx tsx scripts/security/partner-seats-db.ts
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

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
async function refused(operation: () => Promise<unknown>, code: string, label: string): Promise<void> {
  await assert.rejects(operation, (error: unknown) => {
    assert.equal(codeOf(error), code, label);
    return true;
  });
}

/** Mesmo envelope do `withTenant`: papel `authenticated` e os dois GUCs do servidor. */
function asTenant<T>(clinic: string, actor: string, run: (tx: ScratchTx) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`SET LOCAL ROLE authenticated`;
    await tx`SELECT set_config('app.current_clinic', ${clinic}, true), set_config('app.current_user', ${actor}, true)`;
    return run(tx);
  }) as Promise<T>;
}
const token = () => randomBytes(32);
const email = (label: string) => `${label}.${randomUUID().slice(0, 8)}@parceiro.invalid`;

const invite = (clinic: string, actor: string, kind: Kind, to = email(kind), key = randomUUID(), hash = token()) =>
  asTenant(clinic, actor, async (tx) => {
    const [row] = await tx`SELECT public.parceiro_convite_criar(${clinic}::uuid, ${kind}, ${to}, ${hash},
      ${actor}::uuid, ${key}::uuid)::text AS id`;
    return row!.id as string;
  });
const change = (clinic: string, actor: string, link: string, action: string, key = randomUUID()) =>
  asTenant(clinic, actor, async (tx) => {
    await tx`SELECT public.parceiro_vaga_mudar(${clinic}::uuid, ${link}::uuid, ${action}, NULL, ${actor}::uuid, ${key}::uuid)`;
  });
const replace = (clinic: string, actor: string, link: string, to = email('novo'), key = randomUUID()) =>
  asTenant(clinic, actor, async (tx) => {
    const [row] = await tx`SELECT public.parceiro_vaga_substituir(${clinic}::uuid, ${link}::uuid, ${to}, ${token()},
      ${actor}::uuid, ${key}::uuid)::text AS id`;
    return row!.id as string;
  });
const seats = (clinic: string, actor: string) =>
  asTenant(clinic, actor, async (tx) => {
    const rows = await tx`SELECT kind, estado, link_id::text AS link_id, elegivel
      FROM public.parceiro_vagas(${clinic}::uuid) ORDER BY kind`;
    return rows as unknown as Array<{ kind: Kind; estado: string; link_id: string | null; elegivel: boolean }>;
  });
const status = async (link: string) =>
  (await sql`SELECT status FROM public.clinic_partner_links WHERE id = ${link}::uuid`)[0]!.status as string;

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
/** O aceite é da T-PAR-02: aqui o superusuário faz o que ele fará, passando pela guarda de estados. */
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
  // ── 1. interruptor da plataforma: fechado por padrão, retirar acesso continua ──
  const mod = await import('../../src/contexts/identity/internal/partner-seats');
  const { TrialAccessError } = await import('../../src/lib/trial-access/policy');
  const A = await clinic();
  const cmd = (c: { id: string; owner: string }) => ({ clinicId: c.id, actorUserId: c.owner, idempotencyKey: randomUUID() });
  const closed = (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'closed';

  assert.equal(await mod.isPartnerManagementOpen(), false);
  await assert.rejects(mod.invitePartner({ ...cmd(A), kind: 'contabil', email: email('fechado') }), closed);
  const keptLink = await invite(A.id, A.owner, 'contabil');
  const keptInvite = await invite(A.id, A.owner, 'marketing');
  await activate(keptLink);
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'suspender' });
  await assert.rejects(mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'reativar' }), closed);
  await assert.rejects(mod.replacePartner({ ...cmd(A), linkId: keptLink, email: email('troca') }), closed);
  assert.equal((await mod.listPartnerSeats(A.id, A.owner)).length, 2);
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptLink, change: 'revogar' });
  await mod.changePartnerSeat({ ...cmd(A), linkId: keptInvite, change: 'cancelar' });
  assert.deepEqual([await status(keptLink), await status(keptInvite)], ['revogado', 'cancelado']);
  pass('sem as flags: convidar, substituir e reativar recusados; listar, suspender, revogar e cancelar funcionam');

  await sql`insert into public.platform_settings (key, value)
    values ('parceiros', 'true'::jsonb), ('parceiros_gestao', 'true'::jsonb)
    on conflict (key) do update set value = excluded.value`;
  await new Promise((resolve) => setTimeout(resolve, 31_000)); // o leitor de flags guarda o valor por 30 s
  assert.equal(await mod.isPartnerManagementOpen(), true);

  // ── 2. uma vaga de cada categoria, pelo código real ──
  const B = await clinic();
  await mod.invitePartner({ ...cmd(B), kind: 'contabil', email: '  Contador.Sintetico@Parceiro.INVALID ' });
  await mod.invitePartner({ ...cmd(B), kind: 'marketing', email: email('agencia') });
  const listed = await mod.listPartnerSeats(B.id, B.owner);
  assert.deepEqual(listed.map((s) => [s.kind, s.estado, s.elegivel]).sort(), [
    ['contabil', 'convite_pendente', true],
    ['marketing', 'convite_pendente', true],
  ]);
  const accountant = listed.find((s) => s.kind === 'contabil')!;
  assert.equal(accountant.convidado_email, 'contador.sintetico@parceiro.invalid');
  const [ttl] = await sql`select convite_expira_em - created_at between interval '6 days 23 hours 59 minutes'
    and interval '7 days 1 minute' as ok, capabilities, octet_length(convite_token_sha256) as n
    from public.clinic_partner_links where id = ${accountant.link_id}::uuid`;
  assert.deepEqual([ttl!.ok, ttl!.n], [true, 32]);
  assert.ok(!(ttl!.capabilities as string[]).includes('con:repasses'));
  pass('contador e agência: um convite de cada, e-mail normalizado, 7 dias, sem repasses no padrão');

  for (const kind of ['contabil', 'marketing'] as const) {
    await assert.rejects(
      mod.invitePartner({ ...cmd(B), kind, email: email('segundo') }),
      (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'QS001',
    );
  }
  pass('segundo contador e segunda agência recusados (QS001)');

  const staff = `equipe.${randomUUID().slice(0, 8)}@example.invalid`;
  await member(B.id, 'attendant', staff);
  const C = await clinic();
  await assert.rejects(
    mod.invitePartner({ ...cmd(C), kind: 'contabil', email: staff.toUpperCase() }),
    (e: unknown) => e instanceof mod.PartnerSeatError && e.code === 'email' && !e.message.includes(B.id),
  );
  assert.equal((await seats(C.id, C.owner)).filter((s) => s.link_id).length, 0);
  pass('e-mail de alguém da equipe (de qualquer clínica) não vira parceiro, sem dizer de onde é');

  // ── 3. concorrência ──
  const D = await clinic();
  const burst = await Promise.allSettled(Array.from({ length: 30 }, () => invite(D.id, D.owner, 'contabil')));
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
  pass('suspender mantém a vaga; cada ação só vale a partir do estado dela (QS004)');

  const second = await replace(F.id, F.owner, first);
  assert.deepEqual([await status(first), await status(second)], ['revogado', 'convidado']);
  const [swap] = await sql`select substitui_link_id::text as old from public.clinic_partner_links where id = ${second}::uuid`;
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
    () => sql`UPDATE public.clinic_partner_links SET status = 'cancelado' WHERE id = ${second}::uuid`,
    'QS003',
    'escrita fora das funções',
  );
  pass('substituição revoga o antigo e reserva para o novo; revogado não volta nem pelo superusuário');

  await change(F.id, F.owner, second, 'cancelar');
  assert.equal((await seats(F.id, F.owner)).find((s) => s.kind === 'contabil')!.estado, 'disponivel');
  const third = await invite(F.id, F.owner, 'contabil');
  await expireInvite(third);
  assert.equal((await seats(F.id, F.owner)).find((s) => s.kind === 'contabil')!.estado, 'convite_expirado');
  const fourth = await invite(F.id, F.owner, 'contabil');
  assert.deepEqual([await status(third), await status(fourth)], ['expirado', 'convidado']);
  await activate(fourth);
  await change(F.id, F.owner, fourth, 'revogar');
  await invite(F.id, F.owner, 'contabil');
  pass('cancelar, vencer em 7 dias e revogar liberam a vaga');

  // ── 5. trial e bloqueio comercial ──
  const T = await clinic();
  const before = await invite(T.id, T.owner, 'marketing');
  await enterTrial(T);
  await assert.rejects(mod.invitePartner({ ...cmd(T), kind: 'contabil', email: email('trial') }), TrialAccessError);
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
  pass('sem pagamento fora da carência ou com a clínica suspensa não abre acesso; retirar sempre funciona');

  // ── 6. isolamento e privilégio ──
  const H = await clinic();
  const I = await clinic();
  const hLink = await invite(H.id, H.owner, 'contabil');
  await refused(() => change(I.id, I.owner, hLink, 'cancelar'), 'QS004', 'vínculo de outra clínica');
  await refused(() => change(H.id, I.owner, hLink, 'cancelar'), 'QS003', 'ator de outra clínica');
  await refused(() => invite(H.id, I.owner, 'marketing'), 'QS003', 'convite por outra clínica');
  assert.equal((await asTenant(I.id, I.owner, (tx) => tx`SELECT 1 FROM public.parceiro_vagas(${H.id}::uuid)`)).length, 0);
  assert.equal((await asTenant(I.id, I.owner, (tx) => tx`SELECT id FROM public.clinic_partner_links`)).length, 0);
  assert.equal((await asTenant(H.id, H.owner, (tx) => tx`SELECT id FROM public.clinic_partner_links`)).length, 1);
  pass('uma clínica não lê nem altera o vínculo de outra');

  for (const [label, statement] of [
    ['insert', `INSERT INTO public.clinic_partner_links (clinic_id, kind, status, convidado_email, convite_token_sha256, convite_expira_em, convidado_por) VALUES ('${H.id}', 'marketing', 'convidado', 'a@b.invalid', decode(repeat('00', 32), 'hex'), now(), '${H.owner}')`],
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
  pass('sem escrita direta, sem token legível, sem execução por anon ou service_role; dono sem login nem bypass');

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
  await refused(() => invite(F.id, partner, 'marketing'), 'QS003', 'identidade de parceiro sem profile');
  pass('só o titular, ou o gestor delegado pelo titular, gere; recepção, parceiro e ator trocado são recusados');

  // ── 7. idempotência e invariantes ──
  const J = await clinic();
  const key = randomUUID();
  const hash = token();
  const to = email('idem');
  const one = await invite(J.id, J.owner, 'contabil', to, key, hash);
  assert.equal(await invite(J.id, J.owner, 'contabil', to, key, hash), one);
  await refused(() => invite(J.id, J.owner, 'contabil', email('outro'), key, hash), 'QS006', 'chave reutilizada');
  const key2 = randomUUID();
  const hash2 = token();
  const to2 = email('idem10');
  const repeated = await Promise.all(
    Array.from({ length: 10 }, () => invite(J.id, J.owner, 'marketing', to2, key2, hash2)),
  );
  assert.equal(new Set(repeated).size, 1);
  pass('repetir o mesmo pedido devolve o mesmo vínculo; a mesma chave com outros dados é recusada (QS006)');

  const K = await clinic();
  const unexpected = new Set<string>();
  for (let round = 0; round < 25; round += 1) {
    const current = (await seats(K.id, K.owner)).find((s) => s.kind === 'contabil')!;
    const link = current.link_id;
    if (link && current.estado === 'convite_pendente' && round % 3 === 0) await activate(link);
    const results = await Promise.allSettled([
      invite(K.id, K.owner, 'contabil'),
      invite(K.id, K.owner, 'contabil'),
      ...(link ? [change(K.id, K.owner, link, 'cancelar'), change(K.id, K.owner, link, 'revogar'), replace(K.id, K.owner, link)] : []),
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
    where resource_type = 'clinic_partner_link' and (coalesce(before::text, '') || coalesce(after::text, '')) like '%@%'`;
  assert.equal(leak!.n, 0);
  pass('25 rodadas concorrentes só recusam com QS001/QS004/QS005; nunca duas na mesma vaga; um evento por versão, sem e-mail');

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
  pass('catálogo de capacidades idêntico no código e no banco; capacidade de outra categoria é recusada');

  console.log(`\nOK — ${passed} provas das vagas de parceiro (0177) em Postgres descartável.`);
} finally {
  await cluster.stop();
}
