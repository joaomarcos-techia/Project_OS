/**
 * Leitura do parceiro por UM LOGIN DE BANCO POR CONTA (migration 0178, C9) em PostgreSQL DESCARTÁVEL, com o
 * schema real, autenticação por senha (SCRAM) e logins reais provisionados por `partner_internal.login_provisiona`
 * com o verificador derivado pelo mesmo código do servidor. Só dados sintéticos; nada de DEV nem de produção.
 *
 * Prova no banco: dois logins independentes (PA e PB) veem só os próprios vínculos; a senha de um não abre o
 * outro; um terceiro login (fora do mapa, fora do grupo, com BYPASSRLS) é recusado pela conferência de
 * identidade; um parceiro não cancela nem derruba a sessão do outro; GUC forjado não ganha nada; as funções
 * recusam vínculo alheio, não ativo, capacidade ausente, AAL1, flag desligada e limites alterados; o
 * desligamento encerra as sessões e bloqueia a conexão; a 0178 também aplica com migrador sem superusuário.
 *
 *   SECURITY_PG_BIN=... PORT=55690 npx tsx scripts/security/partner-api-db.ts
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

import {
  derivePartnerPassword,
  isPartnerLoginRole,
  partnerLoginUrl,
  scramVerifier,
} from '../../src/lib/db/partner-credentials';
import {
  PartnerIdentityError,
  verifyPartnerConnectionIdentity,
} from '../../src/lib/db/partner-identity';
import { connectScratch, startScratchSchema, type ScratchSql as Sql } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55690);
const cluster = await startScratchSchema({ port: PORT, maxConnections: 10, passwordAuth: true });
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url)) {
  throw new Error('não é o cluster local');
}

// Segredo SINTÉTICO só desta execução: nasce na memória e some com o processo.
const SECRET = randomBytes(32).toString('hex');
const TEMPLATE = cluster.url.replace('postgres@', 'qoro_partner@');

let passed = 0;
const pass = (msg: string) => {
  passed += 1;
  console.log(`PASS ${passed}: ${msg}`);
};
function codeOf(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && typeof current === 'object' && current !== null; depth += 1) {
    if ('code' in current && typeof current.code === 'string') return current.code;
    current = 'cause' in current ? current.cause : null;
  }
  return `sem código: ${String(error)}`;
}
async function refused(
  operation: () => PromiseLike<unknown>,
  code: string | string[],
  label: string,
) {
  const accepted = Array.isArray(code) ? code : [code];
  await assert.rejects(
    async () => operation(),
    (error: unknown) => {
      assert.ok(accepted.includes(codeOf(error)), `${label}: código ${codeOf(error)}`);
      return true;
    },
  );
}

const open: Sql[] = [];
const connect = (url: string, max = 1): Sql => {
  const client = connectScratch(url, max);
  open.push(client);
  return client;
};

try {
  // ── dados ──
  const clinic = async (nome: string): Promise<string> => {
    const id = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status)
      values (${id}::uuid, ${`pa-${id.slice(0, 12)}`}, ${nome}, 'active')`;
    return id;
  };
  const person = async (): Promise<string> => {
    const id = randomUUID();
    await sql`insert into auth.users (id, email) values (${id}::uuid, ${`${id}@example.invalid`})`;
    return id;
  };
  const link = async (o: {
    clinic: string;
    kind: 'contabil' | 'marketing';
    status: string;
    user?: string | null;
    capabilities?: string[];
    since?: string;
  }): Promise<string> => {
    const id = randomUUID();
    await sql.begin(async (tx) => {
      await tx`SET LOCAL session_replication_role = replica`;
      await tx`insert into public.clinic_partner_links
        (id, clinic_id, kind, status, user_id, convidado_email, convite_token_sha256, convite_expira_em,
         convidado_por, capabilities, acesso_desde, aceito_em, encerrado_em)
        values (${id}::uuid, ${o.clinic}::uuid, ${o.kind}, ${o.status}, ${o.user ?? null},
                ${`${id}@parceiro.invalid`}, decode(${randomBytes(32).toString('hex')}, 'hex'),
                ${new Date(Date.now() + 7 * 864e5).toISOString()}::timestamptz,
                ${randomUUID()}::uuid, ${o.capabilities ?? (o.kind === 'contabil' ? ['con:painel', 'con:lancamentos'] : ['mkt:painel'])}::text[],
                ${o.since ?? '1900-01-01'}::date,
                ${o.status === 'convidado' ? null : new Date().toISOString()}::timestamptz,
                ${['revogado', 'expirado', 'cancelado'].includes(o.status) ? new Date().toISOString() : null}::timestamptz)`;
    });
    return id;
  };
  const flag = (value: boolean | undefined) =>
    value === undefined
      ? sql`delete from public.platform_settings where key = 'parceiros'`
      : sql`insert into public.platform_settings (key, value) values ('parceiros', ${sql.json(value)})
          on conflict (key) do update set value = excluded.value`;

  /** Provisiona como o servidor: reserva sem verificador, deriva a senha, grava o verificador. */
  const provision = async (user: string) => {
    const [reserved] =
      await sql`select partner_internal.login_provisiona(${user}::uuid, null) as n`;
    const role = reserved!.n as string;
    assert.ok(isPartnerLoginRole(role), `nome fora do formato: ${role}`);
    const password = derivePartnerPassword(SECRET, role);
    const [on] =
      await sql`select partner_internal.login_provisiona(${user}::uuid, ${scramVerifier(password)}) as n`;
    assert.equal(on!.n, role);
    return { role, password, url: partnerLoginUrl(TEMPLATE, role, password) };
  };

  await flag(true);
  const A = await clinic('Alfa');
  const B = await clinic('Beta');
  const C = await clinic('Gama');
  const alice = await person();
  const bruno = await person();
  const carla = await person();
  const dora = await person();
  const aliceA = await link({ clinic: A, kind: 'contabil', status: 'ativo', user: alice });
  const aliceB = await link({
    clinic: B,
    kind: 'marketing',
    status: 'suspenso',
    user: alice,
    capabilities: ['mkt:painel'],
  });
  const brunoA = await link({
    clinic: A,
    kind: 'marketing',
    status: 'ativo',
    user: bruno,
    capabilities: ['mkt:painel'],
  });
  const brunoB = await link({ clinic: B, kind: 'contabil', status: 'ativo', user: bruno });
  await link({ clinic: B, kind: 'contabil', status: 'revogado', user: carla });
  const doraLate = await link({
    clinic: C,
    kind: 'contabil',
    status: 'ativo',
    user: dora,
    since: '2026-11-15',
  });

  // ── 1. provisionamento: dois logins independentes ──
  const PA = await provision(alice);
  const PB = await provision(bruno);
  assert.notEqual(PA.role, PB.role);
  assert.notEqual(PA.password, PB.password);
  const attrs =
    await sql`select r.rolname, r.rolcanlogin, r.rolsuper, r.rolcreaterole, r.rolcreatedb,
      r.rolbypassrls, r.rolreplication, r.rolinherit, r.rolconnlimit,
      pg_has_role(r.oid, 'qoro_partner', 'MEMBER') as in_group,
      pg_has_role(r.oid, 'qoro_partner', 'USAGE') as uses_group,
      (select setconfig from pg_db_role_setting s where s.setrole = r.oid and s.setdatabase = 0) as cfg
    from pg_roles r where r.rolname in (${PA.role}, ${PB.role})`;
  assert.equal(attrs.length, 2);
  for (const a of attrs) {
    assert.deepEqual(
      [a.rolcanlogin, a.rolsuper, a.rolcreaterole, a.rolcreatedb, a.rolbypassrls, a.rolreplication],
      [true, false, false, false, false, false],
    );
    assert.deepEqual(
      [a.rolinherit, a.rolconnlimit, a.in_group, a.uses_group],
      [false, 2, true, true],
    );
    assert.deepEqual(
      [...(a.cfg as string[])].sort(),
      [
        'idle_in_transaction_session_timeout=15s',
        'lock_timeout=2s',
        'search_path=""',
        'statement_timeout=5s',
        'transaction_timeout=10s',
      ].sort(),
    );
  }
  // Reservar de novo devolve o mesmo nome (idempotente) e não cria um segundo papel.
  const [again] = await sql`select partner_internal.login_provisiona(${alice}::uuid, null) as n`;
  assert.equal(again!.n, PA.role);
  assert.equal(
    (await sql`select count(*)::int as n from pg_roles where rolname like 'qoro\\_p\\_%'`)[0]!.n,
    2,
  );
  pass(
    'dois logins opacos qoro_p_<hex>, LOGIN, NOINHERIT, limite 2, no grupo, 5 limites por papel; repetir não cria outro',
  );

  // ── 2. cada login vê só os próprios vínculos ──
  // CONNECTION LIMIT 2 por login: cada teste abaixo mantém no máximo duas conexões abertas por conta.
  const ra = connect(PA.url);
  const rb = connect(PB.url, 1);
  const acessos = async (c: Sql) =>
    Array.from(await c`select id, "clinicName", kind, status from partner_api.acessos()`).map(
      (r) => [r.id, r.clinicName, r.kind, r.status],
    );
  const [whoA] =
    await ra`select session_user as su, current_user as cu, current_setting('is_superuser') as s`;
  assert.deepEqual([whoA!.su, whoA!.cu, whoA!.s], [PA.role, PA.role, 'off']);
  assert.deepEqual(await acessos(ra), [
    [aliceA, 'Alfa', 'contabil', 'ativo'],
    [aliceB, 'Beta', 'marketing', 'suspenso'],
  ]);
  assert.deepEqual(await acessos(rb), [
    [brunoA, 'Alfa', 'marketing', 'ativo'],
    [brunoB, 'Beta', 'contabil', 'ativo'],
  ]);
  assert.equal((await ra`select partner_api.identidade() as u`)[0]!.u, alice);
  assert.equal((await rb`select partner_api.identidade() as u`)[0]!.u, bruno);
  pass('PA e PB: cada um lê só os próprios vínculos e identidade() devolve a própria conta');

  // ── 3. a flag vale sem memória ──
  await flag(false);
  assert.deepEqual(await acessos(ra), []);
  await flag(undefined);
  assert.deepEqual(await acessos(ra), []);
  await flag(true);
  assert.equal((await acessos(ra)).length, 2);
  pass(
    'acessos: flag ausente ou desligada devolve vazio; religar vale na chamada seguinte (sem cache)',
  );

  // ── 4. a senha de um não abre o outro; login inexistente; o grupo ──
  const authFail = ['28P01', '28000'];
  await refused(
    () => connect(partnerLoginUrl(TEMPLATE, PA.role, PB.password))`select 1`,
    authFail,
    'senha de PB no login de PA',
  );
  await refused(
    () => connect(partnerLoginUrl(TEMPLATE, PB.role, PA.password))`select 1`,
    authFail,
    'senha de PA no login de PB',
  );
  const ghost = `qoro_p_${randomBytes(16).toString('hex')}`; // papel inexistente
  await refused(
    () => connect(partnerLoginUrl(TEMPLATE, ghost, derivePartnerPassword(SECRET, ghost)))`select 1`,
    authFail,
    'login inexistente',
  );
  await refused(
    () => connect(partnerLoginUrl(TEMPLATE, PA.role, 'senha-errada-qualquer'))`select 1`,
    authFail,
    'senha errada',
  );
  await refused(
    () => connect(cluster.url.replace('postgres@', `qoro_partner:${PA.password}@`))`select 1`,
    authFail,
    'o grupo qoro_partner não faz login',
  );
  pass(
    'a senha de PA não abre PB (e vice-versa); login inexistente, senha errada e o grupo qoro_partner não entram',
  );

  // ── 5. conferência de identidade da conexão (a do pool do aplicativo) ──
  const dialect = new PgDialect();
  const exec = (c: Sql) => (q: SQL) => {
    const { sql: text, params } = dialect.sqlToQuery(q);
    return c.unsafe(text, params as never[]);
  };
  const idA = await verifyPartnerConnectionIdentity(exec(ra), PA.role, alice);
  assert.deepEqual(
    [idA.accountId, idA.inGroup, idA.superuser, idA.bypassRls],
    [alice, true, false, false],
  );
  await verifyPartnerConnectionIdentity(exec(rb), PB.role, bruno);
  // conta errada para o login certo; login de outra conta para a conta certa
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(ra), PA.role, bruno),
    PartnerIdentityError,
  );
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(rb), PA.role, alice),
    PartnerIdentityError,
  );
  // terceiro login errado 1: no formato qoro_p_ e no grupo, mas FORA do mapa
  const outsider = `qoro_p_${randomBytes(16).toString('hex')}`;
  const outsiderPw = derivePartnerPassword(SECRET, outsider);
  await sql.unsafe(`CREATE ROLE ${outsider} LOGIN INHERIT PASSWORD '${outsiderPw}'`);
  await sql.unsafe(`GRANT qoro_partner TO ${outsider}`);
  const rOut = connect(partnerLoginUrl(TEMPLATE, outsider, outsiderPw));
  await refused(
    () => rOut`select partner_api.identidade()`,
    '42501',
    'login fora do mapa chama identidade()',
  );
  await refused(
    () => rOut`select * from partner_api.acessos()`,
    '42501',
    'login fora do mapa lê acessos',
  );
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(rOut), outsider, alice),
    PartnerIdentityError,
  );
  // terceiro login errado 2: o papel de runtime não vira parceiro, mesmo conhecendo o nome
  await sql.unsafe(`ALTER ROLE qoro_runtime LOGIN PASSWORD 'sintetica-runtime'`);
  const rRt = connect(cluster.url.replace('postgres@', 'qoro_runtime:sintetica-runtime@'));
  await refused(
    () => rRt`select partner_api.identidade()`,
    '42501',
    'qoro_runtime chama identidade()',
  );
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(rRt), PA.role, alice),
    PartnerIdentityError,
  );
  // terceiro login errado 3: papel com BYPASSRLS, no formato certo e no grupo
  const bypass = `qoro_p_${randomBytes(16).toString('hex')}`;
  const bypassPw = derivePartnerPassword(SECRET, bypass);
  await sql.unsafe(`CREATE ROLE ${bypass} LOGIN BYPASSRLS INHERIT PASSWORD '${bypassPw}'`);
  await sql.unsafe(`GRANT qoro_partner TO ${bypass}`);
  const rByp = connect(partnerLoginUrl(TEMPLATE, bypass, bypassPw));
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(rByp), bypass, alice),
    (error: unknown) =>
      error instanceof PartnerIdentityError && /privilegiado/u.test(error.message),
  );
  // o `postgres` do pool administrativo não passa como parceiro
  const rAdmin = connect(cluster.url);
  await assert.rejects(
    () => verifyPartnerConnectionIdentity(exec(rAdmin), PA.role, alice),
    PartnerIdentityError,
  );
  pass(
    'identidade: login certo passa; conta errada, login de outra conta, fora do mapa, qoro_runtime, BYPASSRLS e o admin são recusados',
  );

  // ── 6. o login não lê tabela nem assume papel ──
  for (const table of [
    'public.clinic_partner_links',
    'public.clinics',
    'public.platform_settings',
    'public.payment_transactions',
    'public.lancamentos',
    'public.profiles',
    'auth.users',
    'partner_internal.partner_logins',
  ]) {
    await refused(() => ra.unsafe(`select 1 from ${table} limit 1`), '42501', `login lê ${table}`);
  }
  for (const role of [
    'qoro_partner_definer',
    'qoro_partner',
    'qoro_partner_provisioner',
    PB.role,
  ]) {
    await refused(() => ra.unsafe(`set role ${role}`), '42501', `login assume ${role}`);
  }
  await refused(
    () => ra.unsafe(`set session authorization ${PB.role}`),
    '42501',
    'session authorization',
  );
  await refused(
    () => ra`select partner_internal.parceiro_da_sessao()`,
    '42501',
    'login chama partner_internal',
  );
  await refused(
    () => ra`select partner_internal.login_provisiona(${alice}::uuid, null)`,
    '42501',
    'login provisiona',
  );
  await refused(
    () => ra`select partner_internal.login_desliga(${bruno}::uuid)`,
    '42501',
    'login desliga outro',
  );
  await refused(
    () => ra`select * from partner_api._ctx(${aliceA}::uuid, 'aal2', 'con:painel')`,
    '42501',
    '_ctx',
  );
  await refused(() => ra`create table public.x (a int)`, '42501', 'DDL no public');
  await refused(() => ra`create table x (a int)`, ['42501', '3F000'], 'DDL sem schema');
  await refused(() => ra.unsafe(`select pg_reload_conf()`), '42501', 'recarregar configuração');
  pass(
    'login do parceiro: sem SELECT em nenhuma tabela, sem SET ROLE/SESSION AUTHORIZATION, sem partner_internal, sem _ctx, sem DDL',
  );

  // ── 7. um parceiro não alcança a sessão do outro ──
  const [pidRow] = await rb`select pg_backend_pid() as pid`;
  const pidB = pidRow!.pid as number;
  await refused(() => ra`select pg_terminate_backend(${pidB}::int)`, '42501', 'PA derruba PB');
  await refused(() => ra`select pg_cancel_backend(${pidB}::int)`, '42501', 'PA cancela PB');
  assert.equal((await rb`select 1 as ok`)[0]!.ok, 1);
  pass('PA não cancela nem derruba a sessão de PB (42501) e a sessão de PB segue viva');

  // ── 8. GUC forjado não ganha nada ──
  const one = connect(PA.url);
  await one`select set_config('app.partner_user', ${bruno}, false)`;
  await one`select set_config('app.current_clinic', ${B}, false)`;
  await one`select set_config('request.jwt.claims', ${JSON.stringify({ sub: bruno, role: 'service_role' })}, false)`;
  assert.deepEqual(await acessos(one), [
    [aliceA, 'Alfa', 'contabil', 'ativo'],
    [aliceB, 'Beta', 'marketing', 'suspenso'],
  ]);
  assert.equal((await one`select partner_api.identidade() as u`)[0]!.u, alice);
  await refused(
    () =>
      one`select * from partner_api.financeiro_mes(${brunoB}::uuid, 'aal2', '2026-11-01'::date, '2026-12-01'::date)`,
    '42501',
    'vínculo de PB com GUC forjado',
  );
  await one.end({ timeout: 2 });
  pass(
    'GUC forjado (app.partner_user, app.current_clinic, claims de JWT) não muda a identidade nem abre vínculo alheio',
  );

  // ── 9. o dono das funções: só as colunas e linhas do contrato ──
  for (const statement of [
    `select convite_token_sha256 from public.clinic_partner_links limit 1`,
    `select convidado_email from public.clinic_partner_links limit 1`,
    `update public.clinic_partner_links set status = 'ativo'`,
    `select nome from public.profiles limit 1`,
    `select role from public.profiles limit 1`,
  ]) {
    await refused(
      () =>
        sql.begin(async (tx) => {
          await tx.unsafe('set local role qoro_partner_definer');
          await tx.unsafe(statement);
        }),
      '42501',
      statement,
    );
  }
  await sql.begin(async (tx) => {
    await tx`set local role qoro_partner_definer`;
    // Sessão de superusuário não está no mapa: o dono não vê vínculo, clínica nem perfil de ninguém.
    assert.equal((await tx`select id from public.clinic_partner_links`).length, 0);
    assert.equal((await tx`select id from public.clinics`).length, 0);
    assert.equal((await tx`select id from public.profiles`).length, 0);
    assert.deepEqual(
      (await tx`select key from public.platform_settings`).map((r) => r.key),
      ['parceiros'],
    );
  });
  pass(
    'dono das funções: sem hash/e-mail do convite, sem nome/papel de perfil, sem escrita; sem identidade no mapa não vê linha de vínculo, clínica nem perfil',
  );

  // ── 10. financeiro_mes ──
  const day = (clinicId: string, valor: number, when: string) =>
    sql.begin(async (tx) => {
      const l = randomUUID();
      await tx`insert into public.lancamentos (id, clinic_id, tipo, descricao, valor, created_via, due_date)
        values (${l}::uuid, ${clinicId}::uuid, 'receber', 'Sintético', ${valor}, 'manual', ${when}::date)`;
      await tx`insert into public.payment_transactions (id, clinic_id, lancamento_id, kind, amount, payment_method, occurred_at)
        values (${randomUUID()}::uuid, ${clinicId}::uuid, ${l}::uuid, 'payment', ${valor}, 'pix', ${`${when} 12:00:00-03`}::timestamptz)`;
    });
  await day(A, 100, '2026-11-03');
  await day(A, 200, '2026-11-20');
  await day(A, 999, '2026-12-02'); // fora do período
  await day(B, 7, '2026-11-10'); // outra clínica
  const fin = (c: Sql, vinculo: string, aal = 'aal2') =>
    c`select * from partner_api.financeiro_mes(${vinculo}::uuid, ${aal}, '2026-11-01'::date, '2026-12-01'::date)`;
  const [ok] = await fin(ra, aliceA);
  assert.deepEqual(
    [ok!.lancamentos, ok!.pagamentos, ok!.vinculados, ok!.clinicas, Number(ok!.total)],
    [2, 2, 2, 1, 300],
  );
  const [okB] = await fin(rb, brunoB);
  assert.deepEqual([okB!.pagamentos, Number(okB!.total)], [1, 7]);
  const messages = new Set<string>();
  for (const attempt of [
    () => fin(ra, aliceA, 'aal1'),
    () => fin(rb, aliceA), // vínculo de outra conta
    () => fin(ra, aliceB), // suspenso
    () => fin(rb, brunoA), // sem a capacidade con:lancamentos
    () => fin(ra, randomUUID()),
    () => fin(ra, brunoB), // vínculo de PB visto por PA
  ]) {
    await attempt().then(
      () => assert.fail('devia recusar'),
      (error: unknown) => {
        assert.equal(codeOf(error), '42501');
        messages.add((error as Error).message);
      },
    );
  }
  await flag(false);
  await fin(ra, aliceA).then(
    () => assert.fail('flag desligada'),
    (error: unknown) => messages.add((error as Error).message),
  );
  await flag(true);
  assert.equal(messages.size, 1, `mensagens diferentes: ${[...messages].join(' | ')}`);
  // início do histórico do vínculo (DJ-21)
  await day(C, 100, '2026-11-03');
  await day(C, 200, '2026-11-20');
  const PD = await provision(dora);
  const rd = connect(PD.url);
  const [late] = await fin(rd, doraLate);
  assert.deepEqual([late!.pagamentos, Number(late!.total)], [1, 200]);
  pass(
    'financeiro_mes: lê só a clínica do vínculo do login e o período; AAL1, vínculo alheio, suspenso, sem capacidade, inexistente e flag desligada têm a mesma recusa; respeita acesso_desde',
  );

  // ── 11. perfil de equipe ──
  assert.equal((await ra`select partner_api.perfil_de_equipe() as v`)[0]!.v, false);
  await sql.begin(async (tx) => {
    await tx`SET LOCAL session_replication_role = replica`;
    await tx`insert into public.profiles (id, clinic_id, nome, role, ativo)
      values (${bruno}::uuid, ${A}::uuid, 'Sintético com perfil', 'attendant'::role_enum, true)`;
  });
  assert.equal((await rb`select partner_api.perfil_de_equipe() as v`)[0]!.v, true);
  assert.equal((await ra`select partner_api.perfil_de_equipe() as v`)[0]!.v, false);
  pass(
    'perfil_de_equipe: só a pessoa do login e só verdadeiro/falso (sem nome, papel nem clínica)',
  );

  // ── 12. limites da sessão ──
  const lim = connect(PA.url);
  assert.equal((await lim`select current_setting('statement_timeout') as v`)[0]!.v, '5s');
  assert.equal((await lim`select current_setting('search_path') as v`)[0]!.v, '""');
  await lim`set statement_timeout = '30s'`;
  await refused(
    () => lim`select * from partner_api.acessos()`,
    '42501',
    'statement_timeout elevado',
  );
  await lim`set statement_timeout = 0`;
  await refused(() => lim`select partner_api.identidade()`, '42501', 'statement_timeout zerado');
  await lim`reset statement_timeout`;
  await lim`set transaction_timeout = '60s'`;
  await refused(() => lim`select partner_api.identidade()`, '42501', 'transaction_timeout elevado');
  await lim`reset transaction_timeout`;
  await lim`set lock_timeout = 0`;
  await refused(() => lim`select partner_api.identidade()`, '42501', 'lock_timeout zerado');
  await lim`reset lock_timeout`;
  await lim`set idle_in_transaction_session_timeout = '1h'`;
  await refused(() => lim`select partner_api.identidade()`, '42501', 'idle elevado');
  await lim`reset idle_in_transaction_session_timeout`;
  // bordas exatas em outras unidades: no teto passa, 1 ms acima recusa, 1 ms (o mínimo) passa
  for (const [parametro, teto, acima] of [
    ['statement_timeout', '5000ms', '5001ms'],
    ['lock_timeout', '2000ms', '2001ms'],
    ['idle_in_transaction_session_timeout', '15000ms', '15001ms'],
    ['transaction_timeout', '10000ms', '10001ms'],
  ] as const) {
    await lim`select pg_catalog.set_config(${parametro}, ${teto}, false)`;
    await lim`select partner_api.identidade()`;
    await lim`select pg_catalog.set_config(${parametro}, ${acima}, false)`;
    await refused(() => lim`select partner_api.identidade()`, '42501', `${parametro} ${acima}`);
    await lim.unsafe(`reset ${parametro}`);
  }
  await lim`set lock_timeout = '1ms'`;
  await lim`select partner_api.identidade()`;
  await lim`reset lock_timeout`;
  await lim`set statement_timeout = '1s'`; // mais curto é permitido
  assert.equal((await lim`select partner_api.identidade() as u`)[0]!.u, alice);
  await lim`reset statement_timeout`;
  const started = Date.now();
  await refused(() => lim`select pg_sleep(8)`, '57014', 'statement_timeout do login');
  assert.ok(Date.now() - started < 7000, 'o limite de 5 s não cortou');
  await lim.end({ timeout: 2 });
  pass(
    'limites: os quatro vêm do papel; elevar ou zerar qualquer um faz as funções recusarem; 5 s corta de fato; baixar é permitido',
  );

  // ── 13. limite de conexões por login; conta sem vínculo ativo ──
  const denied = await provision(carla).catch((error: unknown) => error);
  assert.equal(codeOf(denied), '42501', 'conta só com vínculo revogado não ganha login');
  const many = connectScratch(PD.url, 3);
  open.push(many);
  const settled = await Promise.allSettled([
    many`select pg_sleep(1)`,
    many`select pg_sleep(1)`,
    many`select pg_sleep(1)`,
  ]);
  assert.ok(
    settled.some((r) => r.status === 'rejected' && codeOf(r.reason) === '53300'),
    `o limite de 2 conexões por login não valeu: ${settled.map((r) => r.status).join(',')}`,
  );
  await many.end({ timeout: 2 }).catch(() => undefined);
  pass(
    'CONNECTION LIMIT 2 por login (53300 na terceira); conta só com vínculo revogado não ganha login (42501)',
  );

  // ── 14. validação do provisionamento ──
  const eve = await person();
  await refused(
    () => sql`select partner_internal.login_provisiona(null, null)`,
    '22023',
    'usuário nulo',
  );
  await refused(
    () => sql`select partner_internal.login_provisiona(${alice}::uuid, 'senha-em-texto')`,
    '22023',
    'senha em texto',
  );
  await refused(
    () =>
      sql`select partner_internal.login_provisiona(${alice}::uuid, 'SCRAM-SHA-256$4096:AAAA$BBBB:CCCC')`,
    '22023',
    'verificador malformado',
  );
  await refused(
    () => sql`select partner_internal.login_provisiona(${eve}::uuid, null)`,
    '42501',
    'conta sem vínculo',
  );
  await refused(
    () =>
      sql`select partner_internal.login_provisiona(${eve}::uuid, ${scramVerifier('x'.repeat(32))})`,
    '42501',
    'conta sem vínculo com verificador',
  );
  const fresh = await person();
  await link({
    clinic: C,
    kind: 'marketing',
    status: 'ativo',
    user: fresh,
    capabilities: ['mkt:painel'],
  });
  await refused(
    () =>
      sql`select partner_internal.login_provisiona(${fresh}::uuid, ${scramVerifier('y'.repeat(32))})`,
    '55000',
    'verificador sem reserva prévia',
  );
  // Reserva simultânea da mesma conta: um papel só, o mesmo nome nas duas chamadas.
  const [r1, r2] = await Promise.all([
    sql`select partner_internal.login_provisiona(${fresh}::uuid, null) as n`,
    sql`select partner_internal.login_provisiona(${fresh}::uuid, null) as n`,
  ]);
  const reservedName = r1![0]!.n as string;
  assert.equal(reservedName, r2![0]!.n);
  assert.equal(
    (
      await sql`select count(*)::int as n from partner_internal.partner_logins where user_id = ${fresh}::uuid`
    )[0]!.n,
    1,
  );
  const [res] =
    await sql`select rolcanlogin, pg_has_role(oid, 'qoro_partner', 'MEMBER') as m from pg_roles where rolname = ${reservedName}`;
  assert.deepEqual([res!.rolcanlogin, res!.m], [false, false]);
  // Nenhum papel órfão: todo qoro_p_ do catálogo está no mapa, exceto os dois de teste criados à mão.
  const [orphans] = await sql`select count(*)::int as n from pg_roles r
    where r.rolname like 'qoro\\_p\\_%' and r.rolname not in (${outsider}, ${bypass})
      and not exists (select 1 from partner_internal.partner_logins m where m.role_oid = r.oid)`;
  assert.equal(orphans!.n, 0, 'papel órfão após a corrida de reserva');
  pass(
    'provisionamento: entrada inválida (22023), conta sem vínculo (42501), verificador sem reserva (55000); reserva simultânea gera um papel só, sem órfão; reservado não entra',
  );

  // ── 15. desligamento ──
  const live = connect(PB.url);
  assert.equal((await live`select 1 as ok`)[0]!.ok, 1);
  const [killedRow] = await sql`select partner_internal.login_desliga(${bruno}::uuid) as n`;
  assert.ok((killedRow!.n as number) >= 1, `sessões encerradas: ${String(killedRow!.n)}`);
  await assert.rejects(() => live`select 1`);
  await assert.rejects(() => rb`select 1`);
  await refused(() => connect(PB.url)`select 1`, ['28000', '28P01'], 'reconexão de PB desligado');
  const [off] =
    await sql`select m.estado, r.rolcanlogin, pg_has_role(r.oid, 'qoro_partner', 'MEMBER') as in_group
    from partner_internal.partner_logins m join pg_roles r on r.oid = m.role_oid where m.user_id = ${bruno}::uuid`;
  assert.deepEqual([off!.estado, off!.rolcanlogin, off!.in_group], ['desligado', false, false]);
  // Sem a senha, a recusa vem antes do NOLOGIN (28P01 no SCRAM) e o pooler para de tentar.
  const [secret] =
    await sql`select rolpassword is null as vazia from pg_authid where rolname = ${PB.role}`;
  assert.equal(secret!.vazia, true, 'login desligado sem senha');
  assert.equal((await ra`select partner_api.identidade() as u`)[0]!.u, alice); // PA segue
  assert.equal(
    (await sql`select partner_internal.login_desliga(${randomUUID()}::uuid) as n`)[0]!.n,
    0,
  );
  assert.equal((await sql`select partner_internal.login_desliga(${bruno}::uuid) as n`)[0]!.n, 0);
  // mapa 'desligado' com LOGIN, senha e grupo religados à mão: ainda assim a função recusa (a identidade vem do mapa)
  await sql.unsafe(`ALTER ROLE ${PB.role} LOGIN PASSWORD '${scramVerifier(PB.password)}'`);
  await sql.unsafe(`GRANT qoro_partner TO ${PB.role} WITH INHERIT TRUE, SET FALSE`);
  await refused(
    () => connect(PB.url)`select * from partner_api.acessos()`,
    '42501',
    'mapa desligado com login religado',
  );
  await sql.unsafe(`REVOKE qoro_partner FROM ${PB.role}`);
  await sql.unsafe(`ALTER ROLE ${PB.role} NOLOGIN PASSWORD NULL`);
  // reativação: reprovisionar com o verificador
  const [back] =
    await sql`select partner_internal.login_provisiona(${bruno}::uuid, ${scramVerifier(PB.password)}) as n`;
  assert.equal(back!.n, PB.role);
  const rb2 = connect(PB.url);
  assert.equal((await rb2`select partner_api.identidade() as u`)[0]!.u, bruno);
  pass(
    'login_desliga: encerra as sessões, bloqueia a reconexão, mapa desligado, idempotente; login religado à mão não vale sem o mapa; reprovisionar reativa',
  );

  // ── 15b. recolhimento: só a conta sem vínculo ativo ou suspenso perde o login ──
  const eva2 = await person();
  const [R1, R2, R3] = [await clinic('Delta'), await clinic('Epsilon'), await clinic('Zeta')];
  const evaA = await link({ clinic: R1, kind: 'contabil', status: 'ativo', user: eva2 });
  const evaB = await link({ clinic: R2, kind: 'contabil', status: 'suspenso', user: eva2 });
  const PE = await provision(eva2);
  const recolhe = async () =>
    (await sql`select partner_internal.login_recolhe() as n`)[0]!.n as number;
  const revoke = (id: string) =>
    sql.begin(async (tx) => {
      await tx`SET LOCAL session_replication_role = replica`;
      await tx`update public.clinic_partner_links set status = 'revogado', encerrado_em = now() where id = ${id}::uuid`;
    });
  const state = async (user: string) =>
    (
      await sql`select m.estado, r.rolcanlogin from partner_internal.partner_logins m
        join pg_roles r on r.oid = m.role_oid where m.user_id = ${user}::uuid`
    )[0]!;
  assert.equal(await recolhe(), 0, 'todas as contas provisionadas têm vínculo');
  await revoke(evaA);
  assert.equal(await recolhe(), 0, 'o vínculo suspenso de outra clínica mantém o login');
  await revoke(evaB);
  // Corrida com um aceite: o recolhimento escolhe a conta e espera a trava do mapa; o vínculo novo é confirmado
  // nesse intervalo; ao pegar a trava ele confere de novo e não desliga.
  let release!: () => void;
  const held = new Promise<void>((done) => (release = done));
  let locked!: () => void;
  const isLocked = new Promise<void>((done) => (locked = done));
  const holder = sql.begin(async (tx) => {
    await tx`select 1 from partner_internal.partner_logins where user_id = ${eva2}::uuid for update`;
    locked();
    await held;
  });
  await isLocked;
  const racing = recolhe();
  for (let attempt = 0; ; attempt += 1) {
    const [waiting] = await sql`select count(*)::int as n from pg_stat_activity
      where wait_event_type = 'Lock' and query like '%login_recolhe() as n%'`;
    if (waiting!.n === 1) break;
    assert.ok(attempt < 200, 'o recolhimento não chegou a esperar a trava do mapa');
    await new Promise((done) => setTimeout(done, 25));
  }
  const evaC = await link({ clinic: R3, kind: 'contabil', status: 'ativo', user: eva2 });
  release();
  await holder;
  assert.equal(await racing, 0, 'o vínculo aceito durante a espera mantém o login');
  assert.deepEqual([(await state(eva2)).estado, (await state(eva2)).rolcanlogin], ['ativo', true]);
  const evaSession = connect(PE.url, 1);
  assert.equal((await evaSession`select 1 as ok`)[0]!.ok, 1);
  await revoke(evaC);
  assert.equal(await recolhe(), 1);
  await assert.rejects(() => evaSession`select 1`);
  await refused(() => connect(PE.url)`select 1`, ['28000', '28P01'], 'login recolhido');
  assert.deepEqual(
    [(await state(eva2)).estado, (await state(eva2)).rolcanlogin],
    ['desligado', false],
  );
  assert.equal(await recolhe(), 0);
  // Sessão que sobrou de um login já desligado (reconexão antes do COMMIT): a chamada seguinte encerra.
  await sql.unsafe(`ALTER ROLE ${PE.role} LOGIN PASSWORD '${scramVerifier(PE.password)}'`);
  const survivor = connect(PE.url, 1);
  assert.equal((await survivor`select 1 as ok`)[0]!.ok, 1);
  await sql.unsafe(`ALTER ROLE ${PE.role} NOLOGIN PASSWORD NULL`);
  assert.equal(await recolhe(), 0, 'sobra encerrada não conta como novo desligamento');
  await assert.rejects(() => survivor`select 1`);
  assert.equal((await ra`select partner_api.identidade() as u`)[0]!.u, alice);
  pass(
    'login_recolhe: desliga só a conta sem vínculo ativo ou suspenso, encerra a sessão, não entra mais, idempotente; vínculo aceito durante a espera da trava mantém o login',
  );

  // ── 16. catálogo ──
  const [catalog] = await sql`select
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'partner_api' and p.prosecdef and p.proowner = 'qoro_partner_definer'::regrole) as funcs,
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'partner_api') as todas,
    has_function_privilege('authenticated', 'partner_api.acessos()', 'EXECUTE') as auth_exec,
    has_function_privilege('anon', 'partner_api.acessos()', 'EXECUTE') as anon_exec,
    has_function_privilege('service_role', 'partner_api.acessos()', 'EXECUTE') as svc_exec,
    has_function_privilege('qoro_runtime', 'partner_api.acessos()', 'EXECUTE') as runtime_exec,
    has_function_privilege('qoro_runtime', 'partner_internal.login_provisiona(uuid, text)', 'EXECUTE') as runtime_prov,
    has_function_privilege('authenticated', 'partner_internal.login_desliga(uuid)', 'EXECUTE') as auth_desl,
    has_function_privilege('qoro_runtime', 'partner_internal.login_recolhe()', 'EXECUTE') as runtime_recolhe,
    has_function_privilege('service_role', 'partner_internal.login_provisiona(uuid, text)', 'EXECUTE') as svc_prov,
    has_schema_privilege('authenticated', 'partner_api', 'USAGE') as auth_usage,
    has_schema_privilege('qoro_partner', 'partner_internal', 'USAGE') as partner_internal_usage,
    exists (select 1 from pg_proc where proname = 'convite_aberto' and pronamespace = 'partner_api'::regnamespace) as tem_convite`;
  assert.deepEqual(
    [
      catalog!.funcs,
      catalog!.todas,
      catalog!.auth_exec,
      catalog!.anon_exec,
      catalog!.svc_exec,
      catalog!.runtime_exec,
      catalog!.runtime_prov,
      catalog!.runtime_recolhe,
      catalog!.auth_desl,
      catalog!.svc_prov,
      catalog!.auth_usage,
      catalog!.partner_internal_usage,
      catalog!.tem_convite,
    ],
    [5, 5, false, false, false, false, false, false, false, false, false, false, false],
  );
  pass(
    'catálogo: cinco funções de partner_api com dono qoro_partner_definer; authenticated, anon, service_role e qoro_runtime não executam partner_api nem provisionam; sem convite_aberto',
  );
  for (const c of open) await c.end({ timeout: 2 }).catch(() => undefined);
} finally {
  await cluster.stop();
}

// A-01. O dono das consultas avalia as políticas da 0006 sem permissão no esquema auth.
// Cada transação começa sem os valores do caso anterior. O primeiro caso não define nenhum.
async function checkClaims(db: Sql) {
  const [rights] =
    await db`select has_schema_privilege('qoro_partner_definer', 'auth', 'USAGE') as allowed`;
  assert.equal(rights!.allowed, false);
  const cases = [
    [null, null, ['', '']],
    ['', '', ['', '']],
    ['', '{"app_role":"super_admin","clinic_id":"a"}', ['super_admin', 'a']],
    [
      '{"app_role":"clinic_admin","clinic_id":"b"}',
      '{"app_role":"super_admin","clinic_id":"c"}',
      ['clinic_admin', 'b'],
    ],
    ['{"app_role":"super_admin"}', '', ['super_admin', '']],
    ['', '{}', ['', '']],
    ['', '{"app_role":null,"clinic_id":null}', ['', '']],
    ['', '{"app_role":123,"clinic_id":true}', ['123', 'true']],
    ['', '{"app_role":{"x":1},"clinic_id":[1]}', ['{"x": 1}', '[1]']],
    ['', '{"app_role":"SUPER_ADMIN"}', ['SUPER_ADMIN', '']],
    ['"texto"', '', ['', '']],
    ['', '[1,2]', ['', '']],
    ['', 'nao-e-json', null],
    ['   ', '{"app_role":"super_admin"}', null],
  ] as const;
  for (const [claim, claims, expected] of cases) {
    const read = () =>
      db.begin(async (tx) => {
        await tx`set local role qoro_partner_definer`;
        if (claim !== null) await tx`select set_config('request.jwt.claim', ${claim}, true)`;
        if (claims !== null) await tx`select set_config('request.jwt.claims', ${claims}, true)`;
        const [row] = await tx`select public.current_platform_role() as role,
        public.current_clinic_id() as clinic, public.is_super_admin() as admin`;
        return [row!.role, row!.clinic, row!.admin];
      });
    if (expected === null) {
      await assert.rejects(read, (error: unknown) => codeOf(error) === '22P02');
    } else {
      assert.deepEqual(await read(), [...expected, expected[0] === 'super_admin']);
    }
  }
  console.log(`A-01: ${cases.length} casos dos auxiliares sem USAGE em auth`);
}

// ── 17. a 0178 aplicada por um migrador sem superusuário (como o `postgres` do Supabase) ──
const limited = await startScratchSchema({
  port: PORT + 1,
  maxConnections: 1,
  beforeMigration: {
    file: '0178_partner_api.sql',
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
        ALTER SCHEMA partner_internal OWNER TO qoro_migrator;
        SET SESSION AUTHORIZATION qoro_migrator;`);
    },
  },
});
try {
  const [who] = await limited.sql`select current_user as name,
    (select rolsuper from pg_roles where rolname = current_user) as super`;
  assert.deepEqual([who!.name, who!.super], ['qoro_migrator', false]);
  const [state] = await limited.sql`select
      (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'partner_api' and p.proowner = 'qoro_partner_definer'::regrole) as funcs,
      (select count(*)::int from pg_auth_members where member = 'qoro_migrator'::regrole
         and roleid in ('qoro_partner_definer'::regrole, 'qoro_partner_guard'::regrole,
                        'qoro_partner_provisioner'::regrole) and (set_option or inherit_option)) as uso_possivel,
      has_function_privilege('qoro_migrator', 'partner_internal.login_provisiona(uuid, text)', 'EXECUTE') as prov,
      has_function_privilege('qoro_migrator', 'partner_internal.login_desliga(uuid)', 'EXECUTE') as desl`;
  // Sobra só o ADMIN OPTION que o PostgreSQL dá a quem cria o papel (sem SET nem herança): o migrador
  // não assume o papel nem herda seus direitos. E o papel que aplica é o que roda a saga (EXECUTE).
  assert.deepEqual(
    [state!.funcs, state!.uso_possivel, state!.prov, state!.desl],
    [5, 0, true, true],
  );
  // A saga (sem superusuário) reserva, provisiona e desliga de verdade.
  const owner = randomUUID();
  const cl = randomUUID();
  // Semeadura como o superusuário do harness (o migrador não escreve em auth.users); a saga volta ao migrador.
  await limited.sql`reset session authorization`;
  await checkClaims(limited.sql);
  await limited.sql`insert into auth.users (id, email) values (${owner}::uuid, 'sintetico@example.invalid')`;
  await limited.sql`insert into public.clinics (id, slug, nome, status) values (${cl}::uuid, ${`lim-${cl.slice(0, 8)}`}, 'Limitada', 'active')`;
  await limited.sql.begin(async (tx) => {
    await tx`SET LOCAL session_replication_role = replica`;
    await tx`insert into public.clinic_partner_links
      (id, clinic_id, kind, status, user_id, convidado_email, convite_token_sha256, convite_expira_em, convidado_por,
       capabilities, acesso_desde, aceito_em)
      values (${randomUUID()}::uuid, ${cl}::uuid, 'marketing', 'ativo', ${owner}::uuid, 'l@parceiro.invalid',
              decode(${randomBytes(32).toString('hex')}, 'hex'), now() + interval '7 days', ${randomUUID()}::uuid,
              array['mkt:painel'], '1900-01-01'::date, now())`;
  });
  await limited.sql`set session authorization qoro_migrator`;
  const [reserved] =
    await limited.sql`select partner_internal.login_provisiona(${owner}::uuid, null) as n`;
  const role = reserved!.n as string;
  assert.ok(isPartnerLoginRole(role));
  await limited.sql`select partner_internal.login_provisiona(${owner}::uuid, ${scramVerifier(derivePartnerPassword(SECRET, role))})`;
  assert.equal((await limited.sql`select partner_internal.login_recolhe() as n`)[0]!.n, 0);
  assert.equal(
    (await limited.sql`select partner_internal.login_desliga(${owner}::uuid) as n`)[0]!.n,
    0,
  );
  pass(
    '0178 aplica sem superusuário: dono das funções trocado, o migrador não fica com SET nem herança dos papéis e a saga sem superusuário provisiona e desliga',
  );
} finally {
  await limited.stop();
}
console.log(
  `\nOK — ${passed} provas da leitura do parceiro por login próprio (0178) em Postgres descartável.`,
);
