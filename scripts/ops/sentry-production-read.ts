/**
 * Leitura SÓ DE LEITURA do Sentry para a P15.9 (e para o pós-voo de qualquer promoção): erros por ambiente numa
 * janela e issues de Production vistos nela. Sem títulos nem mensagens (podem ter dado pessoal): só ids curtos, nível,
 * contagens, datas e situação.
 *
 *   SENTRY_PERSONAL_TOKEN=... npx tsx scripts/ops/sentry-production-read.ts --since <ISO> [--until <ISO>]
 *
 * Token pessoal com `org:read`, `project:read` e `event:read`, só na variável do processo; nunca impresso, nunca em
 * arquivo do repositório. Saída 0 = nenhum erro de Production na janela; 2 = há erro de Production na janela (ler os
 * issues); 3 = leitura falhou (a janela fica "não observada").
 */
const ORG = 'qoro-1v';
const PROJECT_SLUG = 'qoro';
const BASE = 'https://sentry.io';

interface SentryIssue {
  shortId: string;
  level: string;
  status: string;
  count: string;
  firstSeen: string;
  lastSeen: string;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function call<T>(token: string, path: string): Promise<{ status: number; body: T | null }> {
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${token}` } });
  let body: T | null = null;
  try {
    body = (await res.json()) as T;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function main(): Promise<number> {
  const token = process.env.SENTRY_PERSONAL_TOKEN;
  const since = arg('since');
  const until = arg('until') ?? new Date().toISOString();
  if (!token) throw new Error('SENTRY_PERSONAL_TOKEN ausente na variável do processo');
  if (!since || Number.isNaN(Date.parse(since)) || Number.isNaN(Date.parse(until))) {
    throw new Error('--since <ISO> obrigatório (e --until, se informado, em ISO)');
  }

  const projects = await call<Array<{ id: string; slug: string }>>(token, `/api/0/organizations/${ORG}/projects/`);
  const project = projects.body?.find((p) => p.slug === PROJECT_SLUG);
  if (projects.status !== 200 || !project) {
    console.log(JSON.stringify({ resultado: 'falha', etapa: 'projeto', status: projects.status }));
    return 3;
  }

  const ev = new URLSearchParams({ project: project.id, start: since, end: until, query: 'event.type:error', per_page: '50' });
  ev.append('field', 'environment');
  ev.append('field', 'count()');
  const events = await call<{ data?: Array<{ environment?: string; 'count()': number }> }>(
    token,
    `/api/0/organizations/${ORG}/events/?${ev}`,
  );
  if (events.status !== 200) {
    console.log(JSON.stringify({ resultado: 'falha', etapa: 'eventos', status: events.status }));
    return 3;
  }
  const byEnv = Object.fromEntries((events.body?.data ?? []).map((d) => [d.environment ?? '(sem)', d['count()']]));

  const iq = new URLSearchParams({ project: project.id, environment: 'production', start: since, end: until, limit: '25' });
  const issues = await call<SentryIssue[]>(token, `/api/0/organizations/${ORG}/issues/?${iq}`);
  if (issues.status !== 200) {
    console.log(JSON.stringify({ resultado: 'falha', etapa: 'issues', status: issues.status }));
    return 3;
  }
  const productionIssues = (issues.body ?? []).map((i) => ({
    shortId: i.shortId,
    level: i.level,
    status: i.status,
    count: Number(i.count),
    firstSeen: i.firstSeen,
    lastSeen: i.lastSeen,
  }));

  const productionErrors = Number(byEnv.production ?? 0) + Number(byEnv['vercel-production'] ?? 0);
  console.log(
    JSON.stringify(
      {
        lido_em: new Date().toISOString(),
        janela: { desde: since, ate: until },
        erros_por_ambiente: byEnv,
        erros_production: productionErrors,
        issues_production: productionIssues,
        resultado: productionErrors === 0 ? 'ok' : 'erros_em_production',
      },
      null,
      1,
    ),
  );
  return productionErrors === 0 ? 0 : 2;
}

main()
  .then((code) => process.exit(code))
  .catch((e: unknown) => {
    console.error(`[sentry-production-read] ${e instanceof Error ? e.message : 'falha'}`);
    process.exit(3);
  });
