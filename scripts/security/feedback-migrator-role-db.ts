/**
 * 0176 (QORO-1202-07-FEEDBACK-PRIV-R2): aplicação por um migrador SEM superusuário, num PostgreSQL 17
 * descartável. A cadeia até a 0175 entra como `postgres` (como o ambiente já está); a 0176 entra pelo
 * migrador real do Drizzle (uma transação, mesmo ledger), conectado como `qoro_migrator`: CREATEROLE,
 * sem BYPASSRLS nem CREATEDB, dono do banco (logo, do schema public) e das tabelas que a 0176 altera.
 * Depois confere no catálogo dono, ACLs de schema e funções, vínculos de papel e ledger.
 *
 * Controle: `FEEDBACK_0176_SQL=<arquivo>` troca o corpo da 0176 (ex.: a de ff09be44) e
 * `FEEDBACK_0176_EXPECT=fail` exige a recusa, com o catálogo e o ledger intactos depois dela.
 * Dados fictícios. Não toca DEV nem produção. Uso:
 *   TSX_TSCONFIG_PATH=tsconfig.scripts.json node --import tsx scripts/security/feedback-migrator-role-db.ts
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { drizzle } from 'drizzle-orm/postgres-js';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { connectScratch, readMigrations, startScratchSchema } from './scratch-schema';

const TAG = '0176_feedback_least_privilege';
const MIGRATOR = 'qoro_migrator';
const override = process.env.FEEDBACK_0176_SQL;
const expectFailure = process.env.FEEDBACK_0176_EXPECT === 'fail';

/** Porta efêmera livre em 127.0.0.1 (nunca as reservadas de outros agentes). */
const port = await new Promise<number>((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address();
    probe.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject()));
  });
});
assert.ok(port !== 39276 && port !== 39277);

// Pasta de migrations própria: as do repositório, com a 0176 trocada só no controle.
const source = path.join(process.cwd(), 'drizzle/migrations');
const folder = await mkdtemp(path.join(os.tmpdir(), 'qoro-0176-migrator-'));
await mkdir(path.join(folder, 'meta'));
await copyFile(path.join(source, 'meta/_journal.json'), path.join(folder, 'meta/_journal.json'));
for (const file of (await readdir(source)).filter((f) => f.endsWith('.sql')))
  await copyFile(path.join(source, file), path.join(folder, file));
if (override) await writeFile(path.join(folder, `${TAG}.sql`), await readFile(override));
const body0176 = await readFile(path.join(folder, `${TAG}.sql`));
const plan = readMigrationFiles({ migrationsFolder: folder });
const last = plan.at(-1)!;
const journal = JSON.parse(await readFile(path.join(folder, 'meta/_journal.json'), 'utf8')) as {
  entries: { tag: string; when: number }[];
};
assert.equal(journal.entries.at(-1)!.tag, TAG, 'a 0176 precisa ser a última do journal');
assert.equal(last.folderMillis, journal.entries.at(-1)!.when);

const cluster = await startScratchSchema({
  port,
  migrations: (await readMigrations()).filter(({ file }) => file < TAG),
});
const { sql } = cluster;
let migratorSql: ReturnType<typeof connectScratch> | undefined;
let passed = 0;
const pass = (message: string) => {
  passed += 1;
  console.log(`PASS: ${message}`);
};
const record = (label: string, value: unknown) =>
  console.log(`REG ${label}: ${JSON.stringify(value)}`);
const sqlState = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return { code: 'aceito', message: '' };
  } catch (error) {
    const own = error as {
      code?: string;
      message?: string;
      cause?: { code?: string; message?: string };
    };
    return {
      code: own.cause?.code ?? own.code ?? 'sem-codigo',
      message: own.cause?.message ?? own.message ?? String(error),
    };
  }
};

try {
  // Ambiente de partida: ledger até a 0175 e o migrador sintético, como o dono do schema no alvo.
  await sql.unsafe(`
    CREATE ROLE ${MIGRATOR} LOGIN NOSUPERUSER CREATEROLE NOBYPASSRLS NOCREATEDB NOREPLICATION INHERIT;
    ALTER DATABASE postgres OWNER TO ${MIGRATOR};
    -- As políticas citam auth.uid(); no Supabase o dono das migrations já tem USAGE em auth.
    GRANT USAGE ON SCHEMA auth TO ${MIGRATOR};
    ALTER TABLE public.feedback_suggestions OWNER TO ${MIGRATOR};
    ALTER TABLE public.feedback_history OWNER TO ${MIGRATOR};
    ALTER TABLE public._schema_version OWNER TO ${MIGRATOR};
    CREATE SCHEMA drizzle AUTHORIZATION ${MIGRATOR};
    CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint);
    ALTER TABLE drizzle.__drizzle_migrations OWNER TO ${MIGRATOR};
  `);
  for (const entry of plan.slice(0, -1))
    await sql`insert into drizzle.__drizzle_migrations (hash, created_at) values (${entry.hash}, ${entry.folderMillis})`;

  const [identity] =
    await sql`select version() server, r.rolname, r.rolsuper, r.rolcreaterole, r.rolbypassrls,
      r.rolcreatedb, r.rolinherit, has_schema_privilege(r.rolname, 'public', 'CREATE WITH GRANT OPTION') schema_grant
    from pg_roles r where r.rolname = ${MIGRATOR}`;
  record('migrador', identity);
  record('0176', {
    origem: override ?? 'repositório',
    sha256: createHash('sha256').update(body0176).digest('hex'),
    hashDrizzle: last.hash,
  });
  assert.equal(identity!.rolsuper, false);
  assert.equal(identity!.rolbypassrls, false);

  const fingerprint = async () =>
    (
      await sql`select
        (select count(*)::int from drizzle.__drizzle_migrations) ledger,
        (select max(created_at)::text from drizzle.__drizzle_migrations) ledger_last,
        (select count(*)::int from public._schema_version where version = '0176-feedback-least-privilege') marker,
        (select count(*)::int from pg_roles where rolname = 'feedback_command') command_role,
        (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'feedback\\_%') functions,
        (select string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, ',') || ':'
            || md5(coalesce(qual, '') || '/' || coalesce(with_check, '')), '|' order by tablename, policyname)
           from pg_policies where tablename in ('feedback_suggestions', 'feedback_history')) policies,
        (select string_agg(relname || '=' || coalesce(relacl::text, ''), '|' order by relname)
           from pg_class where oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) table_acl,
        (select string_agg(attrelid::regclass::text || '.' || attname || '=' || attacl::text, '|' order by attrelid, attnum)
           from pg_attribute where attacl is not null
            and attrelid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) column_acl,
        (select coalesce(nspacl::text, '') from pg_namespace where nspname = 'public') schema_acl,
        (select count(*)::int from pg_auth_members
           where member = ${MIGRATOR}::regrole or roleid = ${MIGRATOR}::regrole) migrator_links,
        (select row(rolsuper, rolcreaterole, rolbypassrls, rolcreatedb, rolinherit)::text
           from pg_roles where rolname = ${MIGRATOR}) migrator_attributes`
    )[0]!;
  const before = await fingerprint();
  record('antes', before);

  migratorSql = connectScratch(cluster.url.replace('postgres@', `${MIGRATOR}@`), 1, {
    prepare: false,
  });
  const [whoami] = await migratorSql`select current_user`;
  assert.equal(whoami!.current_user, MIGRATOR);
  const outcome = await sqlState(() =>
    migrate(drizzle(migratorSql!), { migrationsFolder: folder }),
  );
  record('aplicação', outcome);

  if (expectFailure) {
    assert.notEqual(outcome.code, 'aceito', 'o controle precisava ser recusado');
    pass(`controle recusado pelo motor: ${outcome.code}`);
    assert.deepEqual(await fingerprint(), before);
    pass(
      'recusa sem resto: ledger, marcador, papel, funções, políticas, ACLs e vínculos iguais aos de antes',
    );
  } else {
    assert.equal(outcome.code, 'aceito', `aplicação recusada: ${outcome.code} ${outcome.message}`);
    pass('migrador sem superusuário aplica a 0176 pelo Drizzle, numa transação');

    const after = await fingerprint();
    record('depois', after);
    assert.equal(after.ledger, before.ledger + 1);
    assert.equal(after.ledger_last, String(last.folderMillis));
    const [ledgerRow] =
      await sql`select hash from drizzle.__drizzle_migrations order by created_at desc limit 1`;
    assert.equal(ledgerRow!.hash, last.hash);
    assert.equal(after.marker, 1);
    assert.equal(after.migrator_attributes, before.migrator_attributes);
    pass(
      'ledger com a 0176 uma vez, hash conferido, marcador gravado uma vez, migrador sem atributo novo',
    );

    const [role] = await sql`select rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolinherit,
        rolreplication, rolbypassrls from pg_roles where rolname = 'feedback_command'`;
    assert.deepEqual(
      { ...role },
      {
        rolcanlogin: false,
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolinherit: false,
        rolreplication: false,
        rolbypassrls: false,
      },
    );
    pass(
      'feedback_command nasce sem login, superusuário, createdb, createrole, inherit, replication e bypass',
    );

    const links = await sql`select member::regrole::text member, grantor::regrole::text grantor,
        admin_option, inherit_option, set_option
      from pg_auth_members where roleid = 'feedback_command'::regrole order by 1, 2`;
    record('vínculos de feedback_command', links);
    assert.deepEqual(
      links.map((l) => ({ ...l })),
      [
        {
          member: MIGRATOR,
          grantor: 'postgres',
          admin_option: true,
          inherit_option: false,
          set_option: false,
        },
      ],
    );
    const [memberOf] =
      await sql`select count(*)::int n from pg_auth_members where member = 'feedback_command'::regrole`;
    assert.equal(memberOf!.n, 0);
    const reach = await sql`select r.rolname,
        pg_has_role(r.rolname, 'feedback_command', 'USAGE') usage, pg_has_role(r.rolname, 'feedback_command', 'SET') set
      from pg_roles r where r.rolname in (${MIGRATOR}, 'authenticated', 'anon', 'qoro_runtime', 'service_role')
      order by 1`;
    assert.equal(reach.length, 5);
    assert.ok(
      reach.every((r) => r.usage === false && r.set === false),
      JSON.stringify(reach),
    );
    assert.equal(
      (await sqlState(() => migratorSql!.begin((tx) => tx`set local role feedback_command`))).code,
      '42501',
    );
    pass(
      'vínculos: só o ADMIN automático do criador (sem SET/INHERIT); o vínculo temporário saiu; ninguém assume o comando',
    );

    const schema = await sql`select a.privilege_type
      from pg_namespace n, aclexplode(n.nspacl) a
      where n.nspname = 'public' and a.grantee = 'feedback_command'::regrole order by 1`;
    assert.deepEqual(
      schema.map((s) => s.privilege_type),
      ['USAGE'],
    );
    const [schemaEffective] =
      await sql`select has_schema_privilege('feedback_command', 'public', 'CREATE') c,
        has_schema_privilege('feedback_command', 'public', 'USAGE') u`;
    assert.deepEqual({ ...schemaEffective }, { c: false, u: true });
    pass('schema public: feedback_command só com USAGE; o CREATE temporário da troca de dono saiu');

    const functions =
      await sql`select p.proname, p.proowner::regrole::text owner, p.prosecdef, p.proacl::text acl,
        exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) public_exec,
        has_function_privilege('anon', p.oid, 'EXECUTE') anon,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') authenticated,
        has_function_privilege('feedback_command', p.oid, 'EXECUTE') command
      from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname in ('feedback_submit', 'feedback_submission_state', 'feedback_protocol', 'feedback_rate_limit')
      order by 1`;
    record('funções', functions);
    assert.deepEqual(
      functions.map(({ proname, owner, prosecdef, public_exec, anon, authenticated, command }) => ({
        proname,
        owner,
        prosecdef,
        public_exec,
        anon,
        authenticated,
        command,
      })),
      [
        {
          proname: 'feedback_protocol',
          owner: MIGRATOR,
          prosecdef: false,
          public_exec: false,
          anon: false,
          authenticated: false,
          command: true,
        },
        {
          proname: 'feedback_rate_limit',
          owner: MIGRATOR,
          prosecdef: false,
          public_exec: false,
          anon: false,
          authenticated: false,
          command: true,
        },
        {
          proname: 'feedback_submission_state',
          owner: 'feedback_command',
          prosecdef: true,
          public_exec: false,
          anon: false,
          authenticated: true,
          command: true,
        },
        {
          proname: 'feedback_submit',
          owner: 'feedback_command',
          prosecdef: true,
          public_exec: false,
          anon: false,
          authenticated: true,
          command: true,
        },
      ],
    );
    pass(
      'funções: comando com dono feedback_command; sem PUBLIC nem anon; authenticated só no envio e na repetição',
    );

    const [tables] = await sql`select
        has_table_privilege('authenticated', 'public.feedback_suggestions', 'INSERT') a_ins,
        has_table_privilege('authenticated', 'public.feedback_suggestions', 'UPDATE') a_upd,
        has_table_privilege('authenticated', 'public.feedback_history', 'INSERT') a_hist_ins,
        has_column_privilege('authenticated', 'public.feedback_suggestions', 'title', 'SELECT') a_title,
        has_column_privilege('authenticated', 'public.feedback_suggestions', 'admin_notes', 'SELECT') a_notes,
        has_column_privilege('authenticated', 'public.feedback_history', 'note', 'SELECT') a_note,
        has_table_privilege('feedback_command', 'public.feedback_suggestions', 'SELECT, INSERT') c_rw,
        has_table_privilege('feedback_command', 'public.feedback_suggestions', 'UPDATE') c_upd,
        has_table_privilege('feedback_command', 'public.feedback_history', 'DELETE') c_del`;
    assert.deepEqual(
      { ...tables },
      {
        a_ins: false,
        a_upd: false,
        a_hist_ins: false,
        a_title: true,
        a_notes: false,
        a_note: false,
        c_rw: true,
        c_upd: false,
        c_del: false,
      },
    );
    pass('tabelas: autor só lê o resumo; comando só SELECT/INSERT');

    // Contrato normal, com dados fictícios: envio pela sessão de withTenant e leitura do resumo.
    const clinicId = randomUUID();
    const userId = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status)
      values (${clinicId}::uuid, ${`fm-${clinicId.slice(0, 8)}`}, 'Clínica Fictícia Migrador', 'active')`;
    await sql`insert into auth.users (id, email) values (${userId}::uuid, ${`${userId}@example.invalid`})`;
    await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
      values (${userId}::uuid, ${clinicId}::uuid, 'Pessoa Fictícia', 'owner', true, now())`;
    const session = (run: (tx: typeof sql) => Promise<unknown>) =>
      sql.begin(async (tx) => {
        await tx`set local role authenticated`;
        await tx`select set_config('app.current_clinic', ${clinicId}, true), set_config('app.current_user', ${userId}, true)`;
        return run(tx as unknown as typeof sql);
      });
    const key = randomUUID();
    const submitted = (await session(
      (tx) =>
        tx`select * from public.feedback_submit(${key}::uuid, 'Relato fictício', 'Descrição fictícia.',
        'bug', 'high', null, null, null)`,
    )) as { outcome: string; protocol: string }[];
    assert.equal(submitted[0]!.outcome, 'created');
    const own = (await session(
      (tx) => tx`select id::text, title, status from public.feedback_suggestions`,
    )) as { id: string }[];
    assert.deepEqual(
      own.map((r) => r.id),
      [submitted[0]!.protocol],
    );
    assert.equal(
      (
        await sqlState(() =>
          session((tx) => tx`select admin_notes from public.feedback_suggestions`),
        )
      ).code,
      '42501',
    );
    pass('envio pela sessão normal cria o relato e o autor lê só o resumo dele');

    await migrate(drizzle(migratorSql), { migrationsFolder: folder });
    assert.deepEqual(await fingerprint(), after);
    pass('segunda execução do migrador não muda nada');
  }
  console.log(`\n${passed} provas aprovadas`);
} catch (error) {
  console.error('FALHOU:', error);
  process.exitCode = 1;
} finally {
  await migratorSql?.end({ timeout: 5 }).catch(() => {});
  await cluster.stop();
  await rm(folder, { recursive: true, force: true }).catch(() => {});
}
