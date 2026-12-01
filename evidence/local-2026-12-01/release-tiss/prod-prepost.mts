/* eslint-disable @typescript-eslint/no-explicit-any -- cópia do script executado no release; só esta linha foi acrescentada para o lint */
// Pré-voo final e pós-voo do release TISS 0169–0174 na PRODUCTION. SÓ LEITURA: toda consulta numa transação
// `READ ONLY`, sem SET de sessão e sem DML (nem revertida). Só números e metadados: nada de linha, nome, e-mail ou id.
//   npx tsx prod-prepost.mts pre|post
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const mode = process.argv[2];
if (mode !== 'pre' && mode !== 'post') throw new Error('pre | post');
const REPO = 'C:/dev/Qoro_convenios_tiss_20261110';
const PROD_REF = 'shlcbxawrxuaebazuiue';
const require = createRequire(`${REPO}/package.json`);
const postgres = require('postgres');
const barrier = await import(`file:///${REPO}/src/lib/db/append-only-barrier.ts`);
const sha = (b: string) => createHash('sha256').update(b).digest('hex');
const journal = JSON.parse(readFileSync(`${REPO}/drizzle/migrations/meta/_journal.json`, 'utf8')).entries as Array<{ idx: number; when: number; tag: string }>;
const release = journal.filter((e) => e.idx >= 169 && e.idx <= 174);
const fileSha = (tag: string) => sha(readFileSync(`${REPO}/drizzle/migrations/${tag}.sql`).toString());

const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l))!;
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes(PROD_REF)) throw new Error('alvo inesperado');
u.port = '5432';
u.searchParams.set('sslmode', 'require');
const sql = postgres(u.toString(), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });

const out: Record<string, unknown> = { mode, at: new Date().toISOString() };
const checks: Record<string, boolean> = {};
const ok = (name: string, value: boolean) => (checks[name] = value);
try {
  const cat = await sql.begin('read only', async (tx: any) => {
    const [ledger] = await tx`select count(*)::int n, max(created_at)::text last from drizzle.__drizzle_migrations`;
    const tail = await tx`select hash, created_at::text from drizzle.__drizzle_migrations order by created_at desc limit 6`;
    const versions = await tx`select version from public._schema_version where version in
      ('0171-audit-trails-append-only', 'super-admin-actions-append-only', '0173-user-identity-documents', '0174-hi-gloss-appeal-answer-date')`;
    const [obj] = await tx`select to_regclass('public.hi_historical_coverages') is not null t169,
        to_regclass('public.auth_password_history') is not null t170,
        to_regprocedure('public.clinic_audit_append_only()') is not null f171,
        to_regprocedure('public.super_admin_actions_append_only()') is not null f172,
        to_regclass('public.user_identity_documents') is not null t173,
        to_regprocedure('public.hi_clinic_today(uuid, timestamptz)') is not null f174,
        exists (select 1 from pg_trigger where tgname = 'hi_gloss_appeals_answer_date_guard' and not tgisinternal) g174,
        exists (select 1 from pg_trigger where tgname = 'user_identity_documents_guard' and not tgisinternal) g173,
        coalesce((select i.indisvalid from pg_index i join pg_class c on c.oid = i.indexrelid
                   where c.relname = 'hi_professional_profiles_council_key_uniq'), false) i173`;
    const rls = await tx`select c.relname, c.relrowsecurity rls, c.relforcerowsecurity force
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`;
    const policies = await tx`select tablename, count(*)::int n from pg_policies where schemaname = 'public' group by 1 order by 1`;
    const fns = await tx`select p.proname fn, md5(p.prosrc) m, p.prosrc src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('clinic_audit_append_only', 'clinic_audit_seal_partitions', 'super_admin_actions_append_only')`;
    const priv = await tx`select t.tbl, r.rolname,
        string_agg(p.priv, ',' order by p.priv) filter (where has_table_privilege(r.rolname, t.tbl, p.priv)) privs
      from (values ('public.audit_events'), ('public.hi_account_events'), ('public.super_admin_actions'),
                   ('public.user_identity_documents'), ('public.auth_password_history'), ('public.hi_historical_coverages')) t(tbl)
      cross join (select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role', 'qoro_runtime')) r
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) p(priv)
      where to_regclass(t.tbl) is not null
      group by 1, 2 order by 1, 2`;
    const [roles] = await tx`select bool_or(rolbypassrls) filter (where rolname = 'qoro_runtime') runtime_bypass,
        bool_or(rolbypassrls) filter (where rolname = 'authenticated') auth_bypass from pg_roles`;
    const [rows] = await tx`select (select count(*)::int from subscriptions) subscriptions, (select count(*)::int from invoices) invoices,
        (select count(*)::int from lancamentos) lancamentos, (select count(*)::int from profiles) profiles,
        (select count(*)::int from clinics) clinics, (select count(*)::int from audit_events) audit_events,
        (select count(*)::int from hi_account_events) hi_account_events, (select count(*)::int from super_admin_actions) super_admin_actions,
        (select count(*)::int from hi_clinic_settings) hi_modulo, (select count(*)::int from hi_guides) hi_guias,
        (select count(*)::int from hi_professional_profiles) hi_perfis, (select count(*)::int from hi_gloss_appeals) hi_recursos,
        (select count(*)::int from platform_settings where key = 'convenios.available') disponibilidade`;
    const [idx] = await tx`select count(*)::int invalidos from pg_index where not indisvalid`;
    const [sess] = await tx`select count(*) filter (where xact_start < now() - interval '30 seconds' and pid <> pg_backend_pid() and state <> 'idle')::int longas,
        count(*) filter (where state = 'idle in transaction')::int idle_tx,
        count(*) filter (where wait_event_type = 'Lock')::int esperando_lock,
        count(*) filter (where application_name ilike '%migrat%')::int migradores from pg_stat_activity where datname = current_database()`;
    const [parts] = await tx`select count(*)::int n from pg_inherits i join pg_class p on p.oid = i.inhparent where p.relname = 'audit_events'`;
    return { ledger, tail, versions: versions.map((v: any) => v.version), obj, rls, policies, fns, priv, roles, rows, idx, sess, parts };
  });
  out.catalog = { ...cat, fns: (cat.fns as any[]).map((f) => ({ fn: f.fn, md5: f.m })) };

  if (mode === 'pre') {
    ok('ledger 169 (última 0168)', cat.ledger.n === 169);
    ok('0169–0174 ausentes', !Object.values(cat.obj).some(Boolean));
    ok('nenhuma transação longa, parada ou esperando lock; nenhum migrador', cat.sess.longas === 0 && cat.sess.idle_tx === 0 && cat.sess.esperando_lock === 0 && cat.sess.migradores === 0);
    ok('nenhum índice inválido', cat.idx.invalidos === 0);
    ok('TISS sem dado nem módulo', cat.rows.hi_modulo === 0 && cat.rows.hi_guias === 0 && cat.rows.hi_perfis === 0 && cat.rows.hi_recursos === 0 && cat.rows.disponibilidade === 0);
  } else {
    const pre = JSON.parse(readFileSync(new URL('./prod-pre.json', import.meta.url), 'utf8')).catalog;
    ok('ledger 175, última 0174', cat.ledger.n === 175 && cat.ledger.last === String(release.at(-1)!.when));
    ok('as 6 linhas novas do ledger com o hash e o when dos arquivos 0169–0174',
      release.every((e) => (cat.tail as any[]).some((r) => r.created_at === String(e.when) && r.hash === fileSha(e.tag))));
    ok('versões 0171, 0172, 0173 e 0174 em _schema_version', (cat.versions as string[]).length === 4);
    ok('objetos de 0169–0174 presentes (tabelas, funções, gatilhos, índice válido)', Object.values(cat.obj).every(Boolean));
    const fn = Object.fromEntries((cat.fns as any[]).map((f) => [`public.${f.fn}`, sha(f.src)]));
    ok('corpos das funções das trilhas iguais aos fixados no verificador',
      fn['public.clinic_audit_append_only'] === barrier.CLINIC_AUDIT_FUNCTION_SHA256['public.clinic_audit_append_only'] &&
        fn['public.clinic_audit_seal_partitions'] === barrier.CLINIC_AUDIT_FUNCTION_SHA256['public.clinic_audit_seal_partitions'] &&
        fn['public.super_admin_actions_append_only'] === barrier.PLATFORM_AUDIT_FUNCTION_SHA256['public.super_admin_actions_append_only']);
    const q = async (text: string, params: unknown[]) => (await sql.begin('read only', (tx: any) => tx.unsafe(text, params as never[]))) as never;
    const reports = [];
    for (const spec of barrier.APPEND_ONLY_BARRIERS) reports.push(await barrier.inspectAppendOnlyBarrier(q, spec, new Date()));
    out.verifier = reports;
    ok('verificador único: trilha da clínica e da plataforma instaladas e íntegras', reports.every((r: any) => r.installed && r.ok));
    out.health = await barrier.appendOnlyHealth(q);
    ok('saúde das trilhas (como no /api/health?deep=1): ok, sem motivo', (out.health as any).status === 'ok' && Object.keys((out.health as any).reasons).length === 0);
    const before = new Map((pre.rls as any[]).map((r) => [r.relname, r]));
    const lost = (cat.rls as any[]).filter((r) => before.get(r.relname) && ((before.get(r.relname).rls && !r.rls) || (before.get(r.relname).force && !r.force))).map((r) => r.relname);
    out.rls_lost = lost;
    ok('nenhuma tabela perdeu RLS nem RLS forçada', lost.length === 0);
    const byName = new Map((cat.rls as any[]).map((r) => [r.relname, r]));
    ok('tabelas novas com RLS habilitada e forçada', ['hi_historical_coverages', 'auth_password_history', 'user_identity_documents'].every((t) => byName.get(t)?.rls && byName.get(t)?.force));
    const pol = Object.fromEntries((cat.policies as any[]).map((p) => [p.tablename, p.n]));
    ok('documento do usuário e histórico de senha sem política (nenhum papel de aplicação lê)', !pol.user_identity_documents && !pol.auth_password_history);
    const privOf = (tbl: string, role: string) => ((cat.priv as any[]).find((p) => p.tbl === tbl && p.rolname === role)?.privs ?? '') as string;
    ok('anon e authenticated sem privilégio no documento do usuário e no histórico de senha',
      ['public.user_identity_documents', 'public.auth_password_history'].every((t) => privOf(t, 'anon') === '' && privOf(t, 'authenticated') === ''));
    ok('trilha da clínica: authenticated mantém SELECT e INSERT e perde UPDATE/DELETE/TRUNCATE',
      ['SELECT', 'INSERT'].every((x) => privOf('public.audit_events', 'authenticated').includes(x)) &&
        !/UPDATE|DELETE|TRUNCATE/u.test(privOf('public.audit_events', 'authenticated')));
    ok('qoro_runtime e authenticated sem BYPASSRLS', cat.roles.runtime_bypass !== true && cat.roles.auth_bypass !== true);
    ok('dados financeiros e de identidade intactos (contagens iguais ao pré-voo)',
      ['subscriptions', 'invoices', 'lancamentos', 'profiles', 'clinics'].every((k) => cat.rows[k] === pre.rows[k]));
    ok('nenhuma linha das trilhas sumiu', cat.rows.audit_events >= pre.rows.audit_events && cat.rows.hi_account_events >= pre.rows.hi_account_events && cat.rows.super_admin_actions >= pre.rows.super_admin_actions);
    ok('TISS continua sem dado nem módulo', cat.rows.hi_modulo === 0 && cat.rows.hi_guias === 0 && cat.rows.hi_perfis === 0 && cat.rows.hi_recursos === 0 && cat.rows.disponibilidade === 0);
    ok('nenhum índice inválido; nada esperando lock; nenhum migrador', cat.idx.invalidos === 0 && cat.sess.esperando_lock === 0 && cat.sess.migradores === 0);
  }
} finally {
  await sql.end();
}
out.checks = checks;
out.ok = Object.values(checks).every(Boolean);
writeFileSync(new URL(`./prod-${mode}.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ mode, ok: out.ok, checks, rls_lost: out.rls_lost }, null, 1));
process.exitCode = out.ok ? 0 : 1;
