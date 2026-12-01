// SOMENTE LEITURA na Production (BEGIN READ ONLY, sem SET de sessão): estado do interruptor de Convênios e do TISS,
// ações da plataforma sobre Convênios, crons, financeiro e outbox desde um instante. Só chaves, booleanos, status e
// contagens. Uso: node prod-pr80-readonly.mjs <desde ISO>
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes('shlcbxawrxuaebazuiue')) throw new Error('alvo inesperado');
u.searchParams.set('sslmode', 'require');
const since = process.argv[2];
if (!since) throw new Error('informe o instante (ISO)');
const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
try {
  const out = await sql.begin('READ ONLY', async (tx) => {
    const [ledger] = await tx`select count(*)::int linhas, max(created_at)::text ultima from drizzle.__drizzle_migrations`;
    const flags = await tx`select key, jsonb_typeof(value) tipo,
                             case when jsonb_typeof(value) = 'boolean' then value::text else '(' || jsonb_typeof(value) || ')' end v
                           from platform_settings order by key`;
    const [conv] = await tx`select
        (select count(*)::int from platform_settings where key = 'convenios.available') flag_linhas,
        (select count(*)::int from hi_clinic_settings) modulo_linhas,
        (select count(*)::int from hi_clinic_settings where enabled) modulo_ligado,
        (select count(*)::int from hi_guides) guias, (select count(*)::int from hi_batches) lotes,
        (select count(*)::int from user_identity_documents) documentos_usuario`;
    const acoes = await tx`select action, count(*)::int n from super_admin_actions
                            where action like 'health_insurance.%' and created_at >= ${since}::timestamptz group by action order by action`;
    const [acoesTotal] = await tx`select count(*)::int n from super_admin_actions where created_at >= ${since}::timestamptz`;
    const beats = await tx`select job, last_status, last_run_at::text from cron_heartbeats where last_run_at >= ${since}::timestamptz order by job`;
    const [fin] = await tx`select (select count(*)::int from subscriptions) assinaturas, (select count(*)::int from invoices) invoices,
        (select count(*)::int from lancamentos) lancamentos, (select count(*)::int from profiles) perfis,
        (select count(*)::int from subscriptions where updated_at >= ${since}::timestamptz) assinaturas_alteradas_desde,
        (select count(*)::int from invoices where updated_at >= ${since}::timestamptz) invoices_alteradas_desde`;
    const [ob] = await tx`select count(*) filter (where status = 'pending' and created_at < now() - interval '5 minutes')::int pendentes_velhos,
        count(*) filter (where status = 'failed' and last_failed_at >= ${since}::timestamptz)::int falhas_desde,
        count(*) filter (where status = 'processed' and processed_at >= ${since}::timestamptz)::int processados_desde from outbox`;
    const [locks] = await tx`select count(*)::int n from pg_locks where not granted`;
    return { ledger, flags, convenios: conv, acoes_convenios_desde: acoes, acoes_super_admin_desde: acoesTotal.n, heartbeats_desde: beats, fin, outbox: ob, locks_esperando: locks.n };
  });
  console.log(JSON.stringify({ lido_em: new Date().toISOString(), desde: since, ...out }, null, 1));
} finally {
  await sql.end();
}
