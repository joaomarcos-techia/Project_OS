// SOMENTE LEITURA na Production (BEGIN READ ONLY, sem SET de sessão): pré-voo do release TISS 0169–0174.
// Só números e metadados: ledger e hashes, objetos das migrations, sessões/locks, arquivamento de WAL, ritmo de
// gravação por hora (14 dias), estado TISS (módulo, guias, perfis) e contagens financeiras de referência.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = 'C:/dev/Qoro_convenios_tiss_20261110';
const require = createRequire(`${REPO}/package.json`);
const postgres = require('postgres');
const PROD_REF = 'shlcbxawrxuaebazuiue';
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes(PROD_REF)) throw new Error('alvo inesperado');
if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
const journal = JSON.parse(readFileSync(`${REPO}/drizzle/migrations/meta/_journal.json`, 'utf8')).entries;
const fileSha = (tag) => createHash('sha256').update(readFileSync(`${REPO}/drizzle/migrations/${tag}.sql`).toString()).digest('hex');
const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
try {
  const out = await sql.begin('READ ONLY', async (tx) => {
    const ledger = await tx`select hash, created_at::text from drizzle.__drizzle_migrations order by created_at`;
    const byWhen = new Map(ledger.map((r) => [r.created_at, r.hash]));
    const first169 = journal.filter((e) => e.idx <= 168);
    const mismatches = first169.filter((e) => byWhen.get(String(e.when)) !== fileSha(e.tag)).map((e) => e.tag);
    const [obj] = await tx`select to_regclass('public.hi_historical_coverages') is not null m169,
        to_regclass('public.auth_password_history') is not null m170,
        to_regprocedure('public.clinic_audit_append_only()') is not null m171,
        to_regprocedure('public.super_admin_actions_append_only()') is not null m172,
        to_regclass('public.user_identity_documents') is not null m173,
        to_regprocedure('public.hi_clinic_today(uuid, timestamptz)') is not null m174`;
    const [sess] = await tx`select count(*)::int sessoes,
        count(*) filter (where xact_start < now() - interval '30 seconds' and pid <> pg_backend_pid() and state <> 'idle')::int longas_30s,
        count(*) filter (where state = 'idle in transaction')::int idle_in_tx,
        count(*) filter (where application_name ilike '%migrat%')::int migradores
      from pg_stat_activity where datname = current_database()`;
    const [lk] = await tx`select count(*) filter (where not granted)::int esperando,
        count(*) filter (where c.relname like 'audit_events%' or c.relname in ('hi_account_events','super_admin_actions','hi_professional_profiles','hi_gloss_appeals'))::int nas_tabelas_alvo
      from pg_locks l left join pg_class c on c.oid = l.relation where l.pid <> pg_backend_pid()`;
    const [adv] = await tx`select count(*)::int n from pg_locks where locktype = 'advisory'`;
    const [arch] = await tx`select archived_count, last_archived_time::text, failed_count, last_failed_time::text from pg_stat_archiver`;
    const hours = await tx`select extract(hour from created_at at time zone 'America/Sao_Paulo')::int h, count(*)::int n
      from audit_events where created_at > now() - interval '14 days' group by 1 order by 1`;
    const logins = await tx`select extract(hour from attempted_at at time zone 'America/Sao_Paulo')::int h, count(*)::int n
      from login_attempts where attempted_at > now() - interval '14 days' group by 1 order by 1`;
    const [last] = await tx`select max(created_at)::text audit_ultima, (select max(attempted_at)::text from login_attempts) login_ultimo,
        (select count(*)::int from audit_events where created_at > now() - interval '60 minutes') audit_60min,
        (select count(*)::int from login_attempts where attempted_at > now() - interval '60 minutes') login_60min from audit_events`;
    const [tiss] = await tx`select (select count(*)::int from hi_clinic_settings) modulo_linhas,
        (select count(*)::int from hi_clinic_settings where enabled) modulo_ligado,
        (select count(*)::int from hi_guides) guias, (select count(*)::int from hi_professional_profiles) perfis_tiss,
        (select count(*)::int from hi_gloss_appeals) recursos,
        (select count(*)::int from platform_settings where key = 'convenios.available') disponibilidade`;
    const [fin] = await tx`select (select count(*)::int from subscriptions) assinaturas, (select count(*)::int from invoices) invoices,
        (select count(*)::int from lancamentos) lancamentos, (select count(*)::int from audit_events) audit_events,
        (select count(*)::int from super_admin_actions) super_admin_actions, (select count(*)::int from profiles) perfis`;
    const [v] = await tx`select current_setting('server_version') v, current_database() db`;
    return { postgres: v.v, ledger: { linhas: ledger.length, ultima: ledger.at(-1)?.created_at, hashes_0000_0168_divergentes: mismatches },
      objetos_0169_0174: obj, sessoes: sess, locks: lk, advisory_locks: adv.n, wal_archiver: arch, ritmo_14d_por_hora_sp: { audit_events: hours, login_attempts: logins }, recente: last, tiss, referencia_financeira: fin };
  });
  console.log(JSON.stringify({ lido_em: new Date().toISOString(), ...out }, null, 1));
} finally {
  await sql.end();
}
