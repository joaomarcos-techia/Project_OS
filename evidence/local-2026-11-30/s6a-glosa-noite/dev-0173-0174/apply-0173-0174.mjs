// Lançador da aplicação das 0173 e 0174 no DEV: ambiente LIMPO (só PATH/sistema + DATABASE_URL do DEV na 5432),
// aplicador guardado do repositório, observador de esperas por lock em conexão separada (só pg_stat_activity).
//   node apply.mjs --dry-run | node apply.mjs --apply
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { appendFileSync, writeFileSync } from 'node:fs';
import { devUrl, DEV_REF } from './_dev-url.mjs';

const mode = process.argv[2];
if (!['--dry-run', '--apply'].includes(mode)) throw new Error('--dry-run ou --apply');
const url = devUrl({ limits: false });
const log = new URL(`./apply-0173-0174-${mode.slice(2)}.log`, import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
writeFileSync(log, '');
const w = (s) => { appendFileSync(log, s); process.stdout.write(s); };

const keep = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ComSpec', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS'];
const env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
env.DATABASE_URL = url;
env.NODE_ENV = 'development';
w(`[launcher] variáveis no ambiente do aplicador: ${Object.keys(env).sort().join(', ')}\n`);

// Observador (só durante --apply).
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
let observer = null;
let stop = false;
const samples = [];
if (mode === '--apply') {
  observer = postgres(url, { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 0, onnotice: () => {} });
  await observer`select 1`;
  (async () => {
    while (!stop) {
      try {
        const [r] = await observer`
          select count(*) filter (where wait_event_type = 'Lock')::int waiting,
                 coalesce(max(extract(epoch from now() - state_change)) filter (where wait_event_type = 'Lock'), 0)::numeric(8,2) max_wait_s,
                 count(*) filter (where application_name = 'qoro-migrate-dev-limited' and state = 'active')::int migrator_active,
                 (select count(*)::int from pg_locks l join pg_stat_activity a on a.pid = l.pid where a.application_name = 'qoro-migrate-dev-limited' and l.mode = 'AccessExclusiveLock' and l.locktype = 'relation') migrator_access_exclusive
            from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`;
        samples.push({ t: new Date().toISOString(), ...r });
      } catch (e) { samples.push({ t: new Date().toISOString(), error: e.message.slice(0, 80) }); }
      await new Promise((res) => setTimeout(res, 2000));
    }
  })();
}

const args = ['C:/dev/Qoro_convenios_tiss_20261110/node_modules/tsx/dist/cli.mjs', 'scripts/db-migrate-dev-limited.ts', '--expected-ref', DEV_REF, '--expect-from', '0172_super_admin_actions_append_only', '--expect-to', '0174_hi_gloss_appeal_answer_date'];
if (mode === '--dry-run') args.push('--dry-run');
const t0 = Date.now();
const code = await new Promise((resolve) => {
  const child = spawn(process.execPath, args, { cwd: 'C:/dev/Qoro_convenios_tiss_20261110', env, windowsHide: true });
  child.stdout.on('data', (d) => w(d.toString()));
  child.stderr.on('data', (d) => w(d.toString()));
  child.on('close', resolve);
});
stop = true;
w(`[launcher] aplicador terminou com código ${code} em ${Date.now() - t0} ms\n`);
if (observer) {
  await new Promise((res) => setTimeout(res, 2500));
  await observer.end();
  const maxWaiting = Math.max(0, ...samples.map((s) => s.waiting ?? 0));
  const maxWait = Math.max(0, ...samples.map((s) => Number(s.max_wait_s ?? 0)));
  const aeSamples = samples.filter((s) => (s.migrator_access_exclusive ?? 0) > 0).length;
  w(`[observador] ${samples.length} amostras (2 s); máx. sessões esperando lock: ${maxWaiting}; maior espera: ${maxWait} s; amostras com AccessExclusive do migrador: ${aeSamples}\n`);
  writeFileSync(log.replace(/\.log$/, '-observer.json'), JSON.stringify(samples, null, 1));
}
process.exit(code);
