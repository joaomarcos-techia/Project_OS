// Smoke SÓ DE LEITURA (GET) num deployment da Vercel ou no domínio: tela de login, cadastro, health raso e profundo
// (Bearer CRON_SECRET), self-test do Auth Hook e rotas privadas sem sessão (devem negar). Nada é escrito; nenhum
// segredo é impresso (só status e campos de saúde).
//   node smoke-readonly.mjs <base-url> [--bypass]
import { readFileSync } from 'node:fs';
const base = process.argv[2]?.replace(/\/$/, '');
if (!base) throw new Error('base-url');
const env = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const pick = (k) => { const l = env.find((x) => new RegExp(`^\\s*${k}\\s*=`).test(x)); return l ? l.replace(new RegExp(`^\\s*${k}\\s*=\\s*`), '').replace(/^['"]|['"]$/g, '').trim() : null; };
const headers = {};
if (process.argv.includes('--bypass')) { headers['x-vercel-protection-bypass'] = pick('VERCEL_AUTOMATION_BYPASS_SECRET'); headers['x-vercel-skip-toolbar'] = '1'; }
const cron = pick('CRON_SECRET');
const get = async (path, extra = {}) => {
  const t = Date.now();
  const r = await fetch(base + path, { redirect: 'manual', headers: { ...headers, ...extra } });
  let body = null;
  const ct = r.headers.get('content-type') || '';
  if (ct.includes('json')) { try { body = await r.json(); } catch { body = null; } }
  return { path, status: r.status, ms: Date.now() - t, location: r.headers.get('location')?.replace(/\?.*$/, ''), body };
};
const out = [];
out.push(await get('/login'));
out.push(await get('/cadastro'));
out.push(await get('/dashboard'));
out.push(await get('/convenios'));
out.push(await get('/admin'));
out.push(await get('/api/health'));
const auth = { Authorization: `Bearer ${cron}` };
const shallow = await get('/api/health', auth);
const deep = await get('/api/health?deep=1', auth);
const hook = await get('/api/health/auth-hook', auth);
for (const r of [shallow, deep, hook]) {
  // Só o que importa para a saúde; nada de detalhe interno.
  if (r.body) r.body = { status: r.body.status, checks: r.body.checks, reasons: r.body.reasons, ok: r.body.ok };
  out.push(r);
}
console.log(JSON.stringify({ base: base.replace(/^https:\/\/([^.]+)\..*/, '$1…'), at: new Date().toISOString(), results: out }, null, 1));
