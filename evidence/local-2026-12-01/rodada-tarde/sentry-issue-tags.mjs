// SOMENTE LEITURA: tags selecionadas do último evento de um issue (release, ambiente, caminho, navegador). Sem token na saída.
import { readFileSync } from 'node:fs';
const l = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((x) => /^\s*SENTRY_PERSONAL_TOKEN\s*=/.test(x));
const token = l.replace(/^\s*SENTRY_PERSONAL_TOKEN\s*=\s*/, '').replace(/^['"]|['"]$/g, '').trim();
const short = process.argv[2];
const H = { Authorization: `Bearer ${token}` };
const list = await (await fetch(`https://sentry.io/api/0/organizations/qoro-1v/issues/?query=${encodeURIComponent('issue:' + short)}&statsPeriod=14d`, { headers: H })).json();
const id = list?.[0]?.id;
if (!id) { console.log('issue não encontrado'); process.exit(0); }
const ev = await (await fetch(`https://sentry.io/api/0/organizations/qoro-1v/issues/${id}/events/latest/`, { headers: H })).json();
const want = ['environment', 'release', 'transaction', 'url', 'browser', 'handled', 'level', 'runtime', 'vercel.env'];
const tags = Object.fromEntries((ev.tags ?? []).filter((t) => want.includes(t.key)).map((t) => [t.key, t.key === 'url' ? String(t.value).replace(/^https?:\/\/[^/]+/, '<host>').replace(/\?.*$/, '') : t.value]));
const host = (ev.tags ?? []).find((t) => t.key === 'url')?.value?.match(/^https?:\/\/([^/]+)/)?.[1] ?? null;
console.log(JSON.stringify({ short, when: ev.dateCreated, hostKind: host ? (host === 'app.qoro.dev' ? 'domínio de produção' : host.endsWith('.vercel.app') ? 'deployment vercel.app' : 'outro') : null, tags }, null, 1));
