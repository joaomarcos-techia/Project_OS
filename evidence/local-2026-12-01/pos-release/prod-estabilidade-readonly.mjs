// SOMENTE LEITURA na Production (estabilização pós-release). Tudo numa transação READ ONLY, sem SET de sessão, sem DML.
// Só contagens, metadados, status e nomes de objeto: nada de linha, nome, e-mail ou id.
//   node prod-estabilidade-readonly.mjs [desde-ISO]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes('shlcbxawrxuaebazuiue')) throw new Error('alvo inesperado');
u.port = '5432';
u.searchParams.set('sslmode', 'require');
const since = process.argv[2] ?? '2026-12-01T09:51:23Z';
const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
try {
  const out = await sql.begin('READ ONLY', async (tx) => {
    const [ledger] = await tx`select count(*)::int linhas, max(created_at)::text ultimo_when from drizzle.__drizzle_migrations`;
    const [ver] = await tx`select current_setting('server_version_num') v`;
    const sess = await tx`select count(*)::int total,
        count(*) filter (where state <> 'idle' and xact_start < now() - interval '60 seconds')::int longas,
        count(*) filter (where state = 'idle in transaction' and state_change < now() - interval '30 seconds')::int paradas_em_tx,
        count(*) filter (where wait_event_type = 'Lock')::int esperando_lock
      from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`;
    const [locks] = await tx`select count(*) filter (where not granted)::int nao_concedidos,
        count(*) filter (where locktype = 'advisory')::int consultivos from pg_locks`;
    const [rls] = await tx`select count(*) filter (where c.relrowsecurity)::int com_rls,
        count(*) filter (where not c.relrowsecurity)::int sem_rls,
        count(*) filter (where c.relforcerowsecurity)::int forcada
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p') and not c.relispartition`;
    const semRls = await tx`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p') and not c.relispartition and not c.relrowsecurity order by 1`;
    const forcadas = await tx`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p') and c.relforcerowsecurity
        and c.relname in ('user_identity_documents','auth_password_history','hi_historical_coverages','audit_events','super_admin_actions') order by 1`;
    const trilhaGrants = await tx`select table_name, string_agg(privilege_type, ',' order by privilege_type) p
      from information_schema.role_table_grants where table_schema = 'public' and grantee = 'authenticated'
        and table_name in ('audit_events','super_admin_actions','user_identity_documents','auth_password_history') group by 1 order by 1`;
    const gatilhos = await tx`select c.relname tabela, count(*)::int n, bool_and(t.tgenabled <> 'D') todos_ativos
      from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
        and c.relname in ('audit_events','super_admin_actions','user_identity_documents','hi_gloss_appeals','hi_professional_profiles')
      group by 1 order by 1`;
    const [invalidos] = await tx`select count(*)::int n from pg_index where not indisvalid`;
    const [bypass] = await tx`select coalesce(bool_or(rolbypassrls), false) b from pg_roles where rolname = 'qoro_runtime'`;
    const flags = await tx`select key, case when jsonb_typeof(value) in ('boolean','number') then value::text
                                        when jsonb_typeof(value) = 'string' and length(value #>> '{}') <= 20 then value #>> '{}'
                                        else '(' || jsonb_typeof(value) || ')' end v
                           from platform_settings order by key`;
    const [tiss] = await tx`select (select count(*)::int from hi_clinic_settings) modulo_linhas,
        (select count(*)::int from hi_clinic_settings where enabled) modulo_ligado,
        (select count(*)::int from hi_professional_profiles) perfis_tiss,
        (select count(*)::int from hi_insurers) operadoras, (select count(*)::int from hi_guides) guias,
        (select count(*)::int from hi_batches) lotes, (select count(*)::int from hi_files) arquivos,
        (select count(*)::int from hi_gloss_appeals) recursos, (select count(*)::int from user_identity_documents) documentos_usuario`;
    const beats = await tx`select job, last_status, last_run_at::text from cron_heartbeats where last_run_at >= ${since}::timestamptz order by job`;
    const beatsAll = await tx`select job, last_status, last_run_at::text from cron_heartbeats order by job`;
    const [fin] = await tx`select (select count(*)::int from subscriptions) assinaturas, (select count(*)::int from invoices) invoices,
        (select count(*)::int from lancamentos) lancamentos, (select count(*)::int from profiles) perfis`;
    const subStatus = await tx`select billing_status status, count(*)::int n from subscriptions group by 1 order by 1`;
    const [subMudou] = await tx`select count(*)::int n from subscriptions where updated_at >= ${since}::timestamptz`;
    const [invMudou] = await tx`select count(*)::int n from invoices where updated_at >= ${since}::timestamptz`;
    const [invNova] = await tx`select count(*)::int n from invoices where created_at >= ${since}::timestamptz`;
    const [ob] = await tx`select count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes')::int pendentes_velhos,
        count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz)::int falhas_desde,
        count(*) filter (where status = 'processed' and processed_at >= ${since}::timestamptz)::int processados_desde,
        count(*) filter (where created_at >= ${since}::timestamptz)::int criados_desde from outbox`;
    const [aud] = await tx`select (select count(*)::int from audit_events) clinica, (select count(*)::int from super_admin_actions) plataforma,
        (select count(*)::int from audit_events where created_at >= ${since}::timestamptz) clinica_desde,
        (select count(*)::int from super_admin_actions where created_at >= ${since}::timestamptz) plataforma_desde`;
    const [pw] = await tx`select count(*)::int total, count(*) filter (where processed_at >= ${since}::timestamptz)::int desde, max(processed_at)::text ultimo from processed_webhooks`;
    const [pcw] = await tx`select (select count(*)::int from patient_charges) cobrancas_paciente, (select count(*)::int from patient_webhook_events) webhooks_paciente`;
    const [la] = await tx`select min(attempted_at)::date::text mais_antigo, count(*)::int total,
        count(*) filter (where attempted_at >= ${since}::timestamptz)::int desde from login_attempts`;
    return {
      ledger, pg: ver.v, sessoes: sess[0], locks, rls, sem_rls: semRls.map((r) => r.relname), forcadas: forcadas.map((r) => r.relname),
      authenticated_nas_trilhas: trilhaGrants, gatilhos, indices_invalidos: invalidos.n, runtime_bypassrls: bypass.b,
      flags, tiss, heartbeats_desde: beats, heartbeats_todos: beatsAll, fin, assinaturas_por_status: subStatus,
      assinaturas_alteradas_desde: subMudou.n, invoices_alteradas_desde: invMudou.n, invoices_criadas_desde: invNova.n,
      outbox: ob, trilhas: aud, login_attempts: la, webhooks_assinatura: pw, paciente: pcw,
    };
  });
  console.log(JSON.stringify({ lido_em: new Date().toISOString(), desde: since, ...out }, null, 1));
} finally {
  await sql.end();
}
