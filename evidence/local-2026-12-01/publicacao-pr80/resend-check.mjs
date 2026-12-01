// SOMENTE LEITURA, escopo restrito ao autorizado: a RESEND_API_KEY rotacionada no .env.local principal é testada
// com uma leitura (GET /domains). Nos outros worktrees do mesmo projeto, só se compara igualdade (nenhuma chamada
// com esses valores). Nunca imprime chave, prefixo ou hash.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const get = (file, name) => {
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => new RegExp(`^\\s*${name}\\s*=`).test(l));
  return line?.replace(new RegExp(`^\\s*${name}\\s*=\\s*`), '').replace(/^['"]|['"]$/g, '').trim() || undefined;
};
const h = (v) => createHash('sha256').update(v).digest('hex');
const MAIN = 'C:/dev/ClinicaOS_V2/.env.local';
const key = get(MAIN, 'RESEND_API_KEY_DEV');
const out = { main: { present: Boolean(key), length: key?.length ?? 0 } };

if (key) {
  const r = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${key}` } });
  let b = null;
  try {
    b = await r.json();
  } catch {}
  out.main.getDomains = {
    status: r.status,
    name: b?.name ?? null,
    message: b?.message ?? null,
    domains: Array.isArray(b?.data) ? b.data.map((d) => ({ name: d.name, status: d.status })) : null,
  };
}
out.otherWorktreesSameValue = {};
for (const f of ['C:/dev/Qoro_abacatepay_pix_release_20261124/.env.local', 'C:/dev/Qoro_ui_otimizacao_final_20261114/.env.local']) {
  const v = get(f, 'RESEND_API_KEY_DEV') ?? get(f, 'RESEND_API_KEY');
  out.otherWorktreesSameValue[f] = v ? (key && h(v) === h(key) ? 'igual à nova' : 'DIFERENTE da nova') : 'sem RESEND_API_KEY';
}
const from = get(MAIN, 'EMAIL_FROM_DEV');
out.emailFromDomain = from ? (from.match(/@([^>\s]+)/)?.[1] ?? 'sem domínio') : 'ausente';
console.log(JSON.stringify(out, null, 2));
