// SOMENTE LEITURA: alertas (workflows) do projeto: nome, ligado, ambiente, gatilhos e tipos de ação. Sem token na saída.
import { readFileSync } from 'node:fs';
const l = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((x) => /^\s*SENTRY_PERSONAL_TOKEN\s*=/.test(x));
const token = l.replace(/^\s*SENTRY_PERSONAL_TOKEN\s*=\s*/, '').replace(/^['"]|['"]$/g, '').trim();
const r = await fetch('https://sentry.io/api/0/organizations/qoro-1v/workflows/?project=4511646341726208', { headers: { Authorization: `Bearer ${token}` } });
const b = await r.json();
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));
console.log(JSON.stringify({ status: r.status, count: Array.isArray(b) ? b.length : null, workflows: (Array.isArray(b) ? b : []).map((w) => ({
  ...pick(w, ['name', 'enabled', 'environment', 'lastTriggered', 'dateCreated']),
  triggers: (w.triggers?.conditions ?? []).map((c) => c.type),
  actions: (w.actionFilters ?? []).flatMap((f) => (f.actions ?? []).map((a) => a.type)),
  filters: (w.actionFilters ?? []).flatMap((f) => (f.conditions ?? []).map((c) => c.type)),
})) }, null, 1));
