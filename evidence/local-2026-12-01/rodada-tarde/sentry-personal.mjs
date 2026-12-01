// SOMENTE LEITURA na API do Sentry com SENTRY_PERSONAL_TOKEN (.env.local). Nunca imprime o token nem trecho dele.
// Saída: escopos, organização, projeto, ambientes, issues e contagens por janela. Títulos ficam fora da saída padrão
// (podem conter dado pessoal); com --titles, imprime títulos com dígitos e e-mails mascarados, só para triagem local.
import { readFileSync } from 'node:fs';

const lines = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const get = (n) =>
  lines
    .find((l) => new RegExp(`^\\s*${n}\\s*=`).test(l))
    ?.replace(new RegExp(`^\\s*${n}\\s*=\\s*`), '')
    .replace(/^['"]|['"]$/g, '')
    .trim();
const token = get('SENTRY_PERSONAL_TOKEN');
const dsn = get('SENTRY_DSN');
const showTitles = process.argv.includes('--titles');
const mask = (t) => String(t ?? '').replace(/[\w.+-]+@[\w.-]+/g, '<email>').replace(/\d{3,}/g, '<n>').slice(0, 140);
const out = { token: {} };
if (!token) {
  out.token.present = false;
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}
out.token.present = true;
out.token.length = token.length;
out.token.kind = /^https?:/.test(token)
  ? 'URL (não é token)'
  : token.startsWith('sntryu_')
    ? 'token pessoal'
    : token.startsWith('sntrys_')
      ? 'token de organização'
      : /^[a-f0-9]{64}$/.test(token)
        ? 'token legado de 64 hex'
        : 'formato desconhecido';
let projectId = null;
try {
  projectId = new URL(dsn).pathname.replace(/\//g, '');
} catch {}
out.dsnProjectId = projectId;

const BASE = 'https://sentry.io';
async function call(path) {
  const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}` } });
  let body = null;
  try {
    body = await r.json();
  } catch {}
  return { status: r.status, body, link: r.headers.get('link') };
}
const root = await call('/api/0/');
out.auth = { status: root.status, scopes: root.body?.auth?.scopes ?? null, user: root.body?.user ? 'presente' : null, detail: root.body?.detail ?? null };
const orgs = await call('/api/0/organizations/');
out.organizations = { status: orgs.status, slugs: Array.isArray(orgs.body) ? orgs.body.map((o) => o.slug) : null, detail: orgs.body?.detail ?? null };
const ORG = 'qoro-1v';
const projects = await call(`/api/0/organizations/${ORG}/projects/`);
out.projects = {
  status: projects.status,
  list: Array.isArray(projects.body) ? projects.body.map((p) => ({ slug: p.slug, id: p.id, platform: p.platform })) : null,
  detail: projects.body?.detail ?? null,
};
const proj = Array.isArray(projects.body) ? projects.body.find((p) => p.id === projectId) : null;
out.dsnProject = proj ? proj.slug : null;
if (proj) {
  const envs = await call(`/api/0/projects/${ORG}/${proj.slug}/environments/`);
  out.environments = { status: envs.status, names: Array.isArray(envs.body) ? envs.body.map((e) => e.name) : null };
  const now = new Date().toISOString();
  const windows = {
    desde_promocao_pr80: ['2026-12-01T13:49:10Z', now],
    desde_release_tiss: ['2026-12-01T09:51:23Z', now],
    ultimos_7d: [new Date(Date.now() - 7 * 864e5).toISOString(), now],
  };
  out.windows = {};
  for (const [name, [start, end]] of Object.entries(windows)) {
    const q = new URLSearchParams({ field: 'environment', project: proj.id, start, end, query: 'event.type:error', per_page: '50' });
    q.append('field', 'count()');
    const ev = await call(`/api/0/organizations/${ORG}/events/?${q}`);
    out.windows[name] = {
      start,
      end,
      status: ev.status,
      errorsByEnvironment: Array.isArray(ev.body?.data) ? Object.fromEntries(ev.body.data.map((d) => [d.environment ?? '(sem)', d['count()']])) : null,
      detail: ev.body?.detail ?? null,
    };
  }
  // Issues por ambiente nos últimos 14 dias (até 25 por ambiente).
  out.issues = {};
  for (const env of out.environments.names ?? []) {
    const q = new URLSearchParams({ project: proj.id, environment: env, statsPeriod: '14d', query: '', limit: '25', sort: 'date' });
    const is = await call(`/api/0/organizations/${ORG}/issues/?${q}`);
    out.issues[env] = {
      status: is.status,
      count: Array.isArray(is.body) ? is.body.length : null,
      items: Array.isArray(is.body)
        ? is.body.map((i) => ({
            shortId: i.shortId,
            level: i.level,
            status: i.status,
            count: i.count,
            users: i.userCount,
            firstSeen: i.firstSeen,
            lastSeen: i.lastSeen,
            type: i.metadata?.type ?? null,
            ...(showTitles ? { title: mask(i.title), culprit: mask(i.culprit) } : {}),
          }))
        : null,
      detail: is.body?.detail ?? null,
    };
  }
}
console.log(JSON.stringify(out, null, 1));
