// SOMENTE LEITURA (Production): logs da Vercel do deployment do domínio (contagens por filtro), NOMES das variáveis
// TISS_*/AUDIT_ANCHOR_* (sem valor), alias, bucket da S5, portão comercial de Convênios por motivo e uso dos webhooks.
// Nada de linha, nome, e-mail, id de clínica, valor de variável ou texto de mensagem de log.
//   node pos-release-extra-readonly.mjs <desde ISO> > saida.json
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const VC = 'C:/Users/joaom/AppData/Local/Temp/claude/347a669c89a168d1/001c561d-7275-4230-86f4-828cec82f47a/scratchpad/vercel-cli/node_modules/vercel/dist/vc.js';
const P = 'prj_GYB0Y9e02ka9jurpJvF6m0feH3eZ';
const since = process.argv[2] ?? '2026-12-01T09:51:00Z';
const vc = (args) => spawnSync(process.execPath, [VC, ...args], { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const api = (path) => {
  const r = vc(['api', path, '--raw']);
  if (r.status !== 0) throw new Error(`falha ${path.split('?')[0]}`);
  return JSON.parse(r.stdout);
};
const alias = api('/v4/aliases/app.qoro.dev');
const dep = alias.deploymentId;
const logCount = (extra) => {
  const r = vc(['logs', '-d', dep, '-p', P, '--since', since, '--limit', '1000', '--json', ...extra]);
  const lines = r.stdout.split(/\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return { linhas: lines.length, status_cli: r.status };
};
const logs = {
  status_5xx: logCount(['--status-code', '5xx']),
  nivel_error: logCount(['--level', 'error']),
  nivel_fatal: logCount(['--level', 'fatal']),
  nivel_warning: logCount(['--level', 'warning']),
};
const envs = api(`/v10/projects/${P}/env`).envs;
const envNames = envs.filter((v) => /^(TISS_|AUDIT_ANCHOR)/.test(v.key)).map((v) => ({ key: v.key, target: v.target, type: v.type }));

const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes('shlcbxawrxuaebazuiue')) throw new Error('alvo inesperado');
u.searchParams.set('sslmode', 'require');
const sql = postgres(u.toString(), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });
let db;
try {
  db = await sql.begin('READ ONLY', async (tx) => {
    const bucket = await tx`select name, public, created_at::date::text criado from storage.buckets where name = 'audit-seals'`;
    const [obj] = await tx`select count(*)::int n from storage.objects where bucket_id = 'audit-seals'`;
    const seal = await tx`select job, last_status, last_run_at::text from cron_heartbeats where job like 'audit-anchor%'`;
    const portao = await tx`select coalesce(public.qoro_premium_denial_for(id, 'health_insurance'), '(liberado)') motivo, count(*)::int n from clinics group by 1 order by 2 desc`;
    const [pc] = await tx`select (select count(*)::int from patient_charges) cobrancas_paciente_total, (select count(*)::int from patient_webhook_events) webhooks_paciente_total`;
    const [pw] = await tx`select count(*)::int total, count(*) filter (where processed_at >= now() - interval '30 days')::int ult_30d, max(processed_at)::date::text ultimo, count(*) filter (where processed_at >= ${since}::timestamptz)::int desde from processed_webhooks`;
    return { s5: { bucket, objetos: obj.n, heartbeat: seal }, portao_convenios_por_motivo: portao, paciente: pc, webhooks_assinatura: pw };
  });
} finally {
  await sql.end();
}
console.log(JSON.stringify({ lido_em: new Date().toISOString(), desde: since, dominio: { alias: alias.alias, deployment: dep, atualizado: new Date(alias.updatedAt ?? alias.createdAt).toISOString() }, logs_vercel: logs, variaveis_tiss_e_s5: envNames, total_variaveis: envs.length, ...db }, null, 1));
