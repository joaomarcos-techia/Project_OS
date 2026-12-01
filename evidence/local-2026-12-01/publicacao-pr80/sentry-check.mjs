// Verificação SOMENTE LEITURA do SENTRY_AUTH_TOKEN do .env.local: nunca imprime o token, nenhum trecho dele, nem a
// chave do DSN. Imprime só classificação, status HTTP, escopos, organização/projeto e contagens.
import { readFileSync } from 'node:fs';

const envTxt = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8');
const read = (name) => {
  const line = envTxt.split(/\r?\n/).find((l) => new RegExp(`^\\s*${name}\\s*=`).test(l));
  if (!line) return undefined;
  return line.replace(new RegExp(`^\\s*${name}\\s*=\\s*`), '').replace(/^['"]|['"]$/g, '').trim();
};
const names = envTxt
  .split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Z0-9_]*SENTRY[A-Z0-9_]*)\s*=/)?.[1])
  .filter(Boolean);
const token = read('SENTRY_AUTH_TOKEN');
const dsn = read('SENTRY_DSN') || read('NEXT_PUBLIC_SENTRY_DSN');
const out = { sentryVarNames: [...new Set(names)], token: {}, dsn: {} };

let tokenOrg = null;
let regionUrl = 'https://sentry.io';
if (!token) out.token.present = false;
else {
  out.token.present = true;
  out.token.length = token.length;
  out.token.whitespace = /\s/.test(token);
  if (/^https?:\/\//.test(token) || token.includes('@') || token.includes('ingest')) out.token.kind = 'parece URL/DSN (não é token)';
  else if (token.startsWith('sntrys_')) {
    out.token.kind = 'token de organização';
    try {
      const body = token.slice(7).split('_')[0];
      const meta = JSON.parse(Buffer.from(body, 'base64').toString('utf8'));
      tokenOrg = meta.org ?? null;
      if (meta.region_url) regionUrl = meta.region_url;
      out.token.embedded = { org: meta.org, url: meta.url, region_url: meta.region_url, iat: meta.iat ? new Date(meta.iat * 1000).toISOString() : null };
    } catch {
      out.token.embedded = 'não decodificável';
    }
  } else if (token.startsWith('sntryu_')) out.token.kind = 'token pessoal (user auth token)';
  else if (/^[a-f0-9]{64}$/.test(token)) out.token.kind = 'token legado (64 hex: interno de integração ou pessoal antigo)';
  else out.token.kind = 'formato desconhecido';
}
if (!dsn) out.dsn.present = false;
else {
  try {
    const u = new URL(dsn);
    out.dsn = { present: true, host: u.hostname.replace(/^o\d+\./, 'o<org>.'), projectId: u.pathname.replace(/\//g, ''), hasKey: Boolean(u.username) };
  } catch {
    out.dsn = { present: true, parse: 'falhou' };
  }
}

async function call(path, base = regionUrl) {
  const res = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

if (token && out.token.kind && !out.token.kind.startsWith('parece')) {
  const root = await call('/api/0/', 'https://sentry.io');
  out.apiRoot = { status: root.status, scopes: root.body?.auth?.scopes ?? null, user: root.body?.user ? 'presente' : null, detail: root.body?.detail ?? null };
  const orgs = await call('/api/0/organizations/');
  out.organizations = { status: orgs.status, slugs: Array.isArray(orgs.body) ? orgs.body.map((o) => o.slug) : null, detail: orgs.body?.detail ?? null };
  const org = tokenOrg ?? (Array.isArray(orgs.body) ? orgs.body[0]?.slug : null);
  if (org) {
    const projects = await call(`/api/0/organizations/${org}/projects/`);
    out.projects = {
      status: projects.status,
      list: Array.isArray(projects.body) ? projects.body.map((p) => ({ slug: p.slug, id: p.id, platform: p.platform })) : null,
      detail: projects.body?.detail ?? null,
    };
    const proj = Array.isArray(projects.body) ? projects.body.find((p) => p.id === out.dsn.projectId) : null;
    out.dsnMatchesProject = proj ? proj.slug : false;
    const pid = out.dsn.projectId;
    if (pid) {
      const since = process.argv[2] ?? '2026-12-01T09:51:23Z';
      const until = new Date().toISOString();
      out.window = { since, until };
      const q = new URLSearchParams({ project: pid, environment: 'production', start: since, end: until, query: '', limit: '25' });
      const issues = await call(`/api/0/organizations/${org}/issues/?${q}`);
      out.productionIssues = {
        status: issues.status,
        count: Array.isArray(issues.body) ? issues.body.length : null,
        items: Array.isArray(issues.body)
          ? issues.body.map((i) => ({ shortId: i.shortId, level: i.level, count: i.count, firstSeen: i.firstSeen, lastSeen: i.lastSeen, status: i.status }))
          : null,
        detail: issues.body?.detail ?? null,
      };
      const ev = new URLSearchParams({ field: 'count()', project: pid, environment: 'production', start: since, end: until, query: 'event.type:error' });
      const events = await call(`/api/0/organizations/${org}/events/?${ev}`);
      out.productionErrorEvents = { status: events.status, count: events.body?.data?.[0]?.['count()'] ?? null, detail: events.body?.detail ?? null };
      const env7 = new URLSearchParams({ project: pid, statsPeriod: '7d', query: '', limit: '10' });
      const allEnv = await call(`/api/0/organizations/${org}/issues/?${env7}`);
      out.issuesAllEnvs7d = { status: allEnv.status, count: Array.isArray(allEnv.body) ? allEnv.body.length : null };
      const envs = await call(`/api/0/projects/${org}/${proj?.slug ?? ''}/environments/`);
      out.environments = { status: envs.status, names: Array.isArray(envs.body) ? envs.body.map((e) => e.name) : null };
    }
  }
}
console.log(JSON.stringify(out, null, 2));
