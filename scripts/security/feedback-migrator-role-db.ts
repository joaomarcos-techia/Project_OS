/**
 * 0176 (QORO-1202-07-FEEDBACK-PRIV-R2): aplicação por um migrador SEM superusuário, num PostgreSQL 17
 * descartável. A cadeia até a 0175 entra como `postgres` (como o ambiente já está); a 0176 entra pelo
 * migrador real do Drizzle (uma transação, mesmo ledger), conectado como `qoro_migrator`: CREATEROLE,
 * sem BYPASSRLS nem CREATEDB, dono do banco (logo, do schema public) e das tabelas que a 0176 altera.
 * Depois confere no catálogo dono, ACLs de schema e funções, vínculos de papel e ledger.
 *
 * Modos (`FEEDBACK_0176_MODE`), um cluster por rodada:
 *   corrigido              a 0176 da árvore aplica e passa a conferência completa do catálogo;
 *   controle               `FEEDBACK_0176_SQL=<arquivo>` (a 0176 de ff09be44): recusa ESPECÍFICA do
 *                          `ALTER ROLE feedback_command` (42501, atributo BYPASSRLS/CREATEDB), sem resto;
 *   preexistente:<caso>    `feedback_command` criado antes da 0176 (compativel, sem-autoridade,
 *                          atributo-proibido, admin-adicional): recusa explícita da 0176 (42501), sem resto;
 *   controle-paridade      `FEEDBACK_0176_SQL=<arquivo>` (a 0176 de 67fd1e65, 8313e847…) no ponto de partida
 *                          do Supabase: aplica, mas o `qoro_runtime` continua lendo `admin_notes` e inserindo
 *                          direto (o defeito que a 0176 corrigida fecha);
 *   rollback               paridade → 0176 → recuo (`feedback-0176-rollback.ts`) → igual ao antes e o
 *                          INSERT direto da `main` volta a funcionar → reaplicar → igual à primeira aplicação.
 * Ponto de partida (`FEEDBACK_0176_PRE`): `atual` (padrão, ACL que as migrations deixam) ou `supabase`
 * (ACL de DEV/PROD: `authenticated` arwdm, `qoro_runtime` arwd e membro de `authenticated` com SET e
 * INHERIT; a impressão digital de antes tem de bater com a do pré-voo de PROD, com o dono normalizado).
 * `controle-paridade` e `rollback` exigem `supabase`.
 * Dados fictícios. Não toca DEV nem produção. Uso:
 *   FEEDBACK_0176_MODE=corrigido TSX_TSCONFIG_PATH=tsconfig.scripts.json node --import tsx scripts/security/feedback-migrator-role-db.ts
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

import {
  SUPABASE_BEFORE_0176,
  SUPABASE_PARITY_GRANTS,
  fingerprint0176,
  fingerprintDiff,
  normalizeOwner,
} from './feedback-0176-state';
import { RollbackRefused, rollback0176 } from './feedback-0176-rollback';
import { connectScratch, readMigrations, startScratchSchema } from './scratch-schema';

const TAG = '0176_feedback_least_privilege';
const MIGRATOR = 'qoro_migrator';
const override = process.env.FEEDBACK_0176_SQL;
const MODE = process.env.FEEDBACK_0176_MODE ?? 'corrigido';
const PREEXISTING = [
  'compativel',
  'sem-autoridade',
  'atributo-proibido',
  'admin-adicional',
] as const;
const PRE = process.env.FEEDBACK_0176_PRE ?? 'atual';
const preexisting = MODE.startsWith('preexistente:') ? MODE.slice('preexistente:'.length) : null;
const isControl = MODE === 'controle' || MODE === 'controle-paridade';
assert.ok(PRE === 'atual' || PRE === 'supabase', `ponto de partida inválido: ${PRE}`);
assert.ok(
  MODE === 'corrigido' ||
    MODE === 'rollback' ||
    (isControl && override) ||
    (preexisting !== null && (PREEXISTING as readonly string[]).includes(preexisting)),
  `modo inválido: ${MODE}`,
);
assert.ok(isControl || !override, 'FEEDBACK_0176_SQL só nos controles');
assert.ok(
  (MODE !== 'controle-paridade' && MODE !== 'rollback') || PRE === 'supabase',
  `${MODE} exige FEEDBACK_0176_PRE=supabase`,
);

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
/** Recusa do banco com o que identifica a causa: SQLSTATE, mensagem, detalhe e o comando (Drizzle). */
const sqlState = async (run: () => Promise<unknown>) => {
  try {
    await run();
    return { code: 'aceito', message: '', detail: '', query: '' };
  } catch (error) {
    type PgError = { code?: string; message?: string; detail?: string; query?: string };
    const own = error as PgError & { cause?: PgError };
    return {
      code: own.cause?.code ?? own.code ?? 'sem-codigo',
      message: own.cause?.message ?? own.message ?? String(error),
      detail: own.cause?.detail ?? own.detail ?? '',
      query: own.query ?? own.cause?.query ?? '',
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

  if (PRE === 'supabase') {
    // ACL de DEV/PROD, concedido pelo dono das tabelas (como lá, onde o concedente é o dono).
    await sql.unsafe(`SET ROLE ${MIGRATOR}; ${SUPABASE_PARITY_GRANTS} RESET ROLE;`);
    const [link] = await sql`select set_option, inherit_option from pg_auth_members
      where roleid = 'authenticated'::regrole and member = 'qoro_runtime'::regrole`;
    assert.deepEqual({ ...link }, { set_option: true, inherit_option: true });
    const start = await fingerprint0176(sql);
    record('paridade (antes da 0176)', start);
    const reference = {
      ...SUPABASE_BEFORE_0176,
      table_acl: normalizeOwner(SUPABASE_BEFORE_0176.table_acl, SUPABASE_BEFORE_0176.owner),
    };
    assert.deepEqual(
      {
        ledger: start.ledger,
        ledger_last: start.ledger_last,
        ledger_last_hash: start.ledger_last_hash,
        marker: start.marker,
        command_role: start.command_role,
        functions: start.functions,
        policies: start.policies,
        table_acl: normalizeOwner(start.table_acl, MIGRATOR),
        column_acl: start.column_acl,
      },
      {
        ledger: reference.ledger,
        ledger_last: reference.ledger_last,
        ledger_last_hash: reference.ledger_last_hash,
        marker: reference.marker,
        command_role: reference.command_role,
        functions: reference.functions,
        policies: reference.policies,
        table_acl: reference.table_acl,
        column_acl: reference.column_acl,
      },
    );
    pass(
      'paridade: ledger, políticas, ACL de tabela e de coluna iguais ao pré-voo de PROD (dono normalizado); qoro_runtime membro de authenticated com SET e INHERIT',
    );
  }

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
           from pg_roles where rolname = ${MIGRATOR}) migrator_attributes,
        (select row(rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolinherit, rolreplication, rolbypassrls)::text
           from pg_roles where rolname = 'feedback_command') command_attributes,
        (select coalesce(string_agg(format('%s<-%s por %s admin=%s set=%s inherit=%s', m.roleid::regrole,
              m.member::regrole, m.grantor::regrole, m.admin_option, m.set_option, m.inherit_option),
              '|' order by m.roleid, m.member, m.grantor), '')
           from pg_auth_members m join pg_roles r on r.rolname = 'feedback_command'
          where m.roleid = r.oid or m.member = r.oid) command_links,
        (select string_agg(rolname, ',' order by rolname) from pg_roles where rolname !~ '^pg_') roles`
    )[0]!;

  // Papel criado antes da 0176, conforme o caso (todos fora da cadeia: a 0176 precisa recusar).
  if (preexisting) {
    const safe = 'NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS';
    if (preexisting === 'compativel' || preexisting === 'admin-adicional')
      // Criado pelo próprio migrador: recebe o ADMIN automático, como na 0176.
      await sql.unsafe(`SET ROLE ${MIGRATOR}; CREATE ROLE feedback_command ${safe}; RESET ROLE;`);
    if (preexisting === 'sem-autoridade') await sql.unsafe(`CREATE ROLE feedback_command ${safe}`);
    if (preexisting === 'atributo-proibido')
      await sql.unsafe(
        `CREATE ROLE feedback_command LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`,
      );
    if (preexisting === 'admin-adicional')
      await sql.unsafe(`CREATE ROLE qoro_outro NOLOGIN;
        GRANT feedback_command TO qoro_outro WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;`);
  }
  const before = await fingerprint();
  record('antes', before);
  // Impressão digital no formato do recuo (entrada de `feedback-0176-rollback.ts`).
  const beforePrint = await fingerprint0176(sql);

  migratorSql = connectScratch(cluster.url.replace('postgres@', `${MIGRATOR}@`), 1, {
    prepare: false,
  });
  const [whoami] = await migratorSql`select current_user`;
  assert.equal(whoami!.current_user, MIGRATOR);
  const outcome = await sqlState(() =>
    migrate(drizzle(migratorSql!), { migrationsFolder: folder }),
  );
  record('aplicação', outcome);

  if (MODE === 'controle-paridade') {
    // A 0176 antiga só revogava de PUBLIC, anon e authenticated: no ponto de partida do Supabase ela
    // aplica, mas o runtime segue com o grant direto.
    assert.equal(
      outcome.code,
      'aceito',
      `0176 antiga recusada: ${outcome.code} ${outcome.message}`,
    );
    const [runtime] = await sql`select
        has_column_privilege('qoro_runtime', 'public.feedback_suggestions', 'admin_notes', 'SELECT') runtime_notes,
        has_table_privilege('qoro_runtime', 'public.feedback_suggestions', 'INSERT') runtime_insert,
        has_column_privilege('qoro_runtime', 'public.feedback_history', 'note', 'SELECT') runtime_history_note,
        has_table_privilege('authenticated', 'public.feedback_suggestions', 'INSERT') authenticated_insert`;
    record('controle-paridade', runtime);
    assert.deepEqual(
      { ...runtime },
      {
        runtime_notes: true,
        runtime_insert: true,
        runtime_history_note: true,
        authenticated_insert: false,
      },
    );
    pass(
      'controle-paridade: a 0176 antiga aplica no ponto de partida do Supabase, mas o qoro_runtime segue lendo admin_notes/note e inserindo direto (runtime_notes e runtime_insert reprovariam)',
    );
  } else if (MODE === 'controle') {
    // Só vale a falha prevista da 0176 antiga: o ALTER ROLE incondicional sem BYPASSRLS/CREATEDB.
    assert.equal(outcome.code, '42501', `recusa diferente da prevista: ${JSON.stringify(outcome)}`);
    assert.match(
      outcome.query,
      /ALTER ROLE feedback_command\b/u,
      'a recusa precisa vir do ALTER ROLE',
    );
    assert.match(outcome.message, /permission denied to alter role/u);
    assert.match(outcome.detail, /\b(BYPASSRLS|CREATEDB)\b/u);
    pass(
      `controle: 0176 antiga recusada no ALTER ROLE feedback_command (42501, ${outcome.detail})`,
    );
    assert.deepEqual(await fingerprint(), before);
    pass(
      'recusa sem resto: ledger, marcador, papel, funções, políticas, ACLs e vínculos iguais aos de antes',
    );
  } else if (preexisting) {
    assert.equal(outcome.code, '42501', `recusa diferente da prevista: ${JSON.stringify(outcome)}`);
    assert.match(outcome.message, /0176: o papel feedback_command já existe fora da cadeia/u);
    pass(
      `papel preexistente (${preexisting}) recusado pela 0176 antes de qualquer mudança (42501)`,
    );
    assert.deepEqual(await fingerprint(), before);
    pass(
      `recusa sem resto (${preexisting}): papel, atributos e vínculos dele, ledger, funções, políticas e ACLs iguais`,
    );
  } else if (MODE === 'rollback') {
    assert.equal(outcome.code, 'aceito', `aplicação recusada: ${outcome.code} ${outcome.message}`);
    const applied = await fingerprint0176(sql);
    assert.equal(applied.marker, 1);
    pass('rollback: 0176 aplicada pelo migrador sem superusuário no ponto de partida do Supabase');
    const mainInsert = (label: string) =>
      sqlState(() =>
        sql.begin(async (tx) => {
          const clinicId = randomUUID();
          const userId = randomUUID();
          await tx`insert into public.clinics (id, slug, nome, status)
            values (${clinicId}::uuid, ${`rb-${clinicId.slice(0, 8)}`}, ${`Clínica Fictícia ${label}`}, 'active')`;
          await tx`insert into auth.users (id, email) values (${userId}::uuid, ${`${userId}@example.invalid`})`;
          await tx`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
            values (${userId}::uuid, ${clinicId}::uuid, 'Pessoa Fictícia', 'owner', true, now())`;
          await tx`set local role authenticated`;
          await tx`select set_config('app.current_clinic', ${clinicId}, true), set_config('app.current_user', ${userId}, true)`;
          // Mesmo INSERT direto que o envio da `main` faz pela sessão de withTenant.
          await tx`insert into public.feedback_suggestions (clinic_id, user_id, title, description, category, priority)
            values (${clinicId}::uuid, ${userId}::uuid, 'Relato fictício', 'Descrição fictícia.', 'bug', 'low')`;
        }),
      );
    assert.equal((await mainInsert('Com 0176')).code, '42501');

    // Recusas antes de qualquer mudança.
    await assert.rejects(
      rollback0176(
        migratorSql!,
        { ...beforePrint, ledger: beforePrint.ledger + 5 },
        { commit: true },
      ),
      RollbackRefused,
    );
    await assert.rejects(
      rollback0176(migratorSql!, { ...beforePrint, marker: 1 }, { commit: true }),
      RollbackRefused,
    );
    assert.deepEqual(fingerprintDiff(await fingerprint0176(sql), applied), []);
    pass('rollback: impressão de outro alvo ou de estado com a 0176 é recusada sem mudar nada');

    const dry = await rollback0176(migratorSql!, beforePrint, { commit: false });
    assert.equal(dry.committed, false);
    assert.deepEqual(fingerprintDiff(dry.after, beforePrint), []);
    assert.deepEqual(fingerprintDiff(await fingerprint0176(sql), applied), []);
    pass('rollback: o ensaio sem --commit chega ao estado de antes e desfaz tudo (0176 intacta)');

    const done = await rollback0176(migratorSql!, beforePrint, { commit: true });
    assert.equal(done.committed, true);
    const reverted = await fingerprint0176(sql);
    record('depois do recuo', reverted);
    assert.deepEqual(fingerprintDiff(reverted, beforePrint), []);
    const [noRole] =
      await sql`select count(*)::int n from pg_roles where rolname = 'feedback_command'`;
    assert.equal(noRole!.n, 0);
    pass(
      'rollback: com o migrador sem superusuário, o estado final é igual à impressão de antes (ACL exato, 4 políticas da 0072, sem papel, sem funções, ledger e marcador)',
    );
    assert.equal((await mainInsert('Depois do recuo')).code, 'aceito');
    pass('rollback: o INSERT direto como authenticated (envio da main) volta a funcionar');

    const reapply = await sqlState(() =>
      migrate(drizzle(migratorSql!), { migrationsFolder: folder }),
    );
    assert.equal(
      reapply.code,
      'aceito',
      `reaplicação recusada: ${reapply.code} ${reapply.message}`,
    );
    assert.deepEqual(fingerprintDiff(await fingerprint0176(sql), applied), []);
    assert.equal((await mainInsert('Reaplicada')).code, '42501');
    pass('rollback: reaplicar a 0176 chega à mesma impressão da primeira aplicação');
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

    // Contrato exato: beneficiário, concedente (superusuário de bootstrap, oid 10) e as três opções.
    const links = await sql`select member::regrole::text member, grantor::oid::int grantor_oid,
        grantor::regrole::text grantor, admin_option, inherit_option, set_option
      from pg_auth_members where roleid = 'feedback_command'::regrole order by 1, 2`;
    record('vínculos de feedback_command', links);
    assert.deepEqual(
      links.map((l) => ({ ...l })),
      [
        {
          member: MIGRATOR,
          grantor_oid: 10,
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

    // Matriz completa, um privilégio por chamada (a lista 'A, B' testaria QUALQUER um deles).
    const SUMMARY: Record<string, string[]> = {
      feedback_suggestions: [
        'id',
        'clinic_id',
        'user_id',
        'title',
        'category',
        'priority',
        'status',
        'created_at',
        'updated_at',
        'deleted_at',
      ],
      feedback_history: [
        'id',
        'clinic_id',
        'feedback_id',
        'action',
        'from_status',
        'to_status',
        'created_at',
      ],
    };
    const ROLES = ['authenticated', 'qoro_runtime', 'anon', 'feedback_command'];
    const tableGrid =
      await sql`select r.role, c.relname, p.priv, has_table_privilege(r.role, c.oid, p.priv) ok
      from unnest(${ROLES}::text[]) r(role)
      cross join pg_class c
      cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(priv)
      where c.oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)`;
    const columnGrid = await sql`select r.role, c.relname, a.attname, p.priv,
        has_column_privilege(r.role, c.oid, a.attname, p.priv) ok
      from unnest(${ROLES}::text[]) r(role)
      cross join pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      cross join unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) p(priv)
      where c.oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)`;
    const commandRw = (role: string, priv: string) =>
      role === 'feedback_command' && (priv === 'SELECT' || priv === 'INSERT');
    const tableWrong = tableGrid.filter((g) => g.ok !== commandRw(g.role, g.priv));
    const columnWrong = columnGrid.filter(
      (g) =>
        g.ok !==
        (commandRw(g.role, g.priv) ||
          ((g.role === 'authenticated' || g.role === 'qoro_runtime') &&
            g.priv === 'SELECT' &&
            SUMMARY[g.relname]!.includes(g.attname))),
    );
    record('matriz de tabelas', { tabela: tableGrid.length, coluna: columnGrid.length });
    assert.equal(tableGrid.length, ROLES.length * 2 * 7);
    assert.deepEqual(
      [...tableWrong, ...columnWrong].map((g) => ({ ...g })),
      [],
    );
    pass(
      'tabelas, privilégio a privilégio: autor (e runtime) só SELECT nas colunas do resumo; anon nada; comando só SELECT e INSERT',
    );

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
