// SOMENTE LEITURA: definições de RESEND_* no .env.local (nomes, linhas, comprimentos) e GET /domains com cada valor
// distinto de RESEND_API_KEY_DEV/RESEND_API_KEY ali presente. Nada é enviado; nenhum valor é impresso.
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
const F = 'C:/dev/ClinicaOS_V2/.env.local';
const lines = readFileSync(F, 'utf8').split(/\r?\n/);
const defs = [];
lines.forEach((l, i) => {
  const m = l.match(/^\s*(#?)\s*(RESEND_API_KEY(?:_DEV)?)\s*=\s*(.*)$/);
  if (m) defs.push({ line: i + 1, commented: m[1] === '#', name: m[2], value: m[3].replace(/^['"]|['"]$/g, '').trim() });
});
const out = { mtime: statSync(F).mtime.toISOString(), defs: [] };
const seen = new Map();
for (const d of defs) {
  const h = createHash('sha256').update(d.value).digest('hex');
  if (!seen.has(h)) seen.set(h, String.fromCharCode(65 + seen.size));
  out.defs.push({ line: d.line, name: d.name, commented: d.commented, length: d.value.length, group: seen.get(h) });
}
const tested = new Set();
out.tests = [];
for (const d of defs.filter((x) => !x.commented)) {
  const g = seen.get(createHash('sha256').update(d.value).digest('hex'));
  if (tested.has(g)) continue;
  tested.add(g);
  const r = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${d.value}` } });
  const b = await r.json().catch(() => null);
  out.tests.push({ group: g, status: r.status, name: b?.name ?? null, message: b?.message ?? null });
}
console.log(JSON.stringify(out, null, 1));
