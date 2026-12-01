// Lançador do migrador OFICIAL da Production (`scripts/db-migrate-prod.ts`) num ambiente LIMPO: só PATH/sistema,
// SUPABASE_PROJECT_ENV=prod e DATABASE_URL_PROD (lida do .env.local, ref conferido, sslmode=require) e, no modo
// --apply, as variáveis da janela passadas explicitamente. Nunca imprime a URL nem segredo (o migrador já redige).
//   node run-migrate-prod.mjs --check-composition
//   node run-migrate-prod.mjs --apply   (exige TISS_PRODUCTION_DDL_GO e, para a B2, PROD_MIGRATION_BACKUP_MODE e
//                                        PROD_MANAGED_BACKUP_CONFIRMED_AT no ambiente deste processo)
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const REPO = 'C:/dev/Qoro_convenios_tiss_20261110';
const PROD_REF = 'shlcbxawrxuaebazuiue';
const mode = process.argv[2];
if (!['--check-composition', '--apply'].includes(mode)) throw new Error('--check-composition | --apply');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes(PROD_REF)) throw new Error('alvo inesperado');
u.searchParams.set('sslmode', 'require');

const keep = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS'];
const env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
env.SUPABASE_PROJECT_ENV = 'prod';
env.DATABASE_URL_PROD = u.toString();
env.NODE_OPTIONS = '--use-system-ca';
const args = [`${REPO}/node_modules/tsx/dist/cli.mjs`, 'scripts/db-migrate-prod.ts'];
if (mode === '--check-composition') args.push('--check-composition');
else {
  for (const k of ['TISS_PRODUCTION_DDL_GO', 'PROD_MIGRATION_BACKUP_MODE', 'PROD_MANAGED_BACKUP_CONFIRMED_AT']) {
    if (process.env[k]) env[k] = process.env[k];
  }
  args.push('--expect-to', '0174_hi_gloss_appeal_answer_date');
}
const log = new URL(`./migrate-prod-${mode.slice(2)}.log`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
writeFileSync(log, '');
const w = (s) => {
  appendFileSync(log, s);
  process.stdout.write(s);
};
const shown = Object.keys(env).sort().map((k) => (k === 'TISS_PRODUCTION_DDL_GO' || k === 'PROD_MIGRATION_BACKUP_MODE' || k === 'PROD_MANAGED_BACKUP_CONFIRMED_AT' ? `${k}=${env[k]}` : k));
w(`[launcher] ${new Date().toISOString()} modo ${mode}; variáveis: ${shown.join(', ')}\n`);

// Observador de esperas por lock (só pg_stat_activity, conexão separada) durante a aplicação.
const postgres = createRequire(`${REPO}/package.json`)('postgres');
let observer = null;
let stop = false;
const samples = [];
if (mode === '--apply') {
  observer = postgres(u.toString(), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 0, onnotice: () => {} });
  await observer`select 1`;
  (async () => {
    while (!stop) {
      try {
        const [r] = await observer`
          select count(*) filter (where wait_event_type = 'Lock')::int waiting,
                 coalesce(max(extract(epoch from now() - state_change)) filter (where wait_event_type = 'Lock'), 0)::numeric(8,2) max_wait_s,
                 count(*) filter (where application_name = 'qoro-migrate-prod' and state = 'active')::int migrator_active
            from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`;
        samples.push({ t: new Date().toISOString(), ...r });
      } catch (e) {
        samples.push({ t: new Date().toISOString(), error: String(e.message).slice(0, 80) });
      }
      await new Promise((res) => setTimeout(res, 1000));
    }
  })();
}

const t0 = Date.now();
const code = await new Promise((resolve) => {
  const child = spawn(process.execPath, args, { cwd: REPO, env, windowsHide: true });
  child.stdout.on('data', (d) => w(d.toString()));
  child.stderr.on('data', (d) => w(d.toString()));
  child.on('close', resolve);
});
w(`[launcher] ${new Date().toISOString()} migrador terminou com código ${code} em ${Date.now() - t0} ms\n`);
stop = true;
if (observer) {
  await new Promise((res) => setTimeout(res, 1500));
  await observer.end();
  const maxWaiting = Math.max(0, ...samples.map((s) => s.waiting ?? 0));
  const maxWait = Math.max(0, ...samples.map((s) => Number(s.max_wait_s ?? 0)));
  const active = samples.filter((s) => (s.migrator_active ?? 0) > 0).length;
  w(`[observador] ${samples.length} amostras (1 s); máx. sessões esperando lock: ${maxWaiting}; maior espera: ${maxWait} s; amostras com o migrador ativo: ${active}\n`);
  writeFileSync(log.replace(/\.log$/, '-observer.json'), JSON.stringify(samples, null, 1));
}
process.exit(code);
