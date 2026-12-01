// SOMENTE LEITURA na Production, depois da promoção: flags da plataforma (aquisição, checkout, Convênios), estado TISS,
// heartbeats dos crons desde a promoção e contagens financeiras. Só chaves de flag, booleanos, status e contagens.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes('shlcbxawrxuaebazuiue')) throw new Error('alvo inesperado');
u.searchParams.set('sslmode', 'require');
const since = process.argv[2] ?? '2026-12-01T09:51:23Z';
const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
try {
  const out = await sql.begin('READ ONLY', async (tx) => {
    const flags = await tx`select key, case when jsonb_typeof(value) in ('boolean','number') then value::text
                                        when jsonb_typeof(value) = 'string' and length(value #>> '{}') <= 20 then value #>> '{}'
                                        else '(' || jsonb_typeof(value) || ')' end v
                           from platform_settings order by key`;
    const beats = await tx`select job, last_status, last_run_at::text from cron_heartbeats where last_run_at >= ${since}::timestamptz order by job`;
    const [beatErr] = await tx`select count(*)::int n from cron_heartbeats where last_run_at >= ${since}::timestamptz and last_status = 'error'`;
    const [tiss] = await tx`select (select count(*)::int from hi_clinic_settings) modulo, (select count(*)::int from hi_guides) guias,
        (select count(*)::int from hi_batches) lotes, (select count(*)::int from hi_files) arquivos,
        (select count(*)::int from user_identity_documents) documentos_usuario,
        (select count(*)::int from auth_password_history) historico_senha`;
    const [fin] = await tx`select (select count(*)::int from subscriptions) assinaturas, (select count(*)::int from invoices) invoices,
        (select count(*)::int from lancamentos) lancamentos, (select count(*)::int from profiles) perfis`;
    const [ob] = await tx`select count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes')::int pendentes_velhos,
        count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz)::int falhas_desde,
        count(*) filter (where status = 'processed' and processed_at >= ${since}::timestamptz)::int processados_desde from outbox`;
    return { flags, heartbeats_desde: beats, heartbeats_com_erro: beatErr.n, tiss, fin, outbox: ob };
  });
  console.log(JSON.stringify({ lido_em: new Date().toISOString(), desde: since, ...out }, null, 1));
} finally {
  await sql.end();
}
