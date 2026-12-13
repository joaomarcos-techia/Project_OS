/**
 * C10: massa MS-EVOL-2 (Orion) + vínculos de parceiro, plano de execução e comparação por papel,
 * medidos pelo LOGIN PRÓPRIO DE CADA PARCEIRO (`qoro_p_<hex>`, 0178), como o portal faz.
 *
 * Carrega a MESMA semente `ms-evol-2.sql` (SHA-256 conferido) em PostgreSQL descartável com todas as
 * migrations do repositório (inclui a 0178), cria um vínculo de contabilidade ativo por clínica
 * (CV, volume; CT, uma ocorrência), provisiona um login por conta (reserva, SCRAM derivado, verificador)
 * e conecta COMO esse login. Confere:
 *   1. `partner_api.financeiro_mes` (pelo login) devolve o mesmo que a leitura da equipe (como `authenticated`,
 *      `app.current_clinic` da clínica), por clínica; o login de CT não lê CV;
 *   2. amostras de tempo (aquecimento descartado) da equipe, do parceiro e do PAINEL (a sequência que a rota
 *      faz: perfil de equipe + acessos + financeiro do mês), medidas da aplicação;
 *   3. planos REAIS das consultas aninhadas, capturados com `auto_explain` (ANALYZE, BUFFERS, nested) NA
 *      sessão do próprio login (`session_preload_libraries` por papel, só neste cluster descartável): quais
 *      nós varrem tabela em sequência, inclusive as políticas de RLS que valem para o login.
 *
 *   MS_EVOL_2_SEED=<caminho do ms-evol-2.sql> SECURITY_PG_BIN=... PORT=55691 \
 *     npx tsx scripts/security/partner-api-plan.ts <saida.json> [--ruido] [--vinculos] [--indice-cobertura]
 *
 * Sem opção, é a massa PURA da Orion (2 clínicas; CV com 12.000 lançamentos e 12.000 pagamentos).
 * `--vinculos` acrescenta 2.000 clínicas com um vínculo cada (sensibilidade dos índices de vínculo).
 * `--ruido` acrescenta 100 clínicas x 1.000 pagamentos (sensibilidade; não substitui a massa pura).
 * `--indice-cobertura` cria, SÓ neste banco descartável, os índices que o plano pode precisar, para
 * medir o efeito. Não é parte da migration 0178.
 *
 * O segredo de derivação das senhas é sintético, nasce na memória e some com o processo.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

import {
  derivePartnerPassword,
  isPartnerLoginRole,
  partnerLoginUrl,
  scramVerifier,
} from '../../src/lib/db/partner-credentials';
import { connectScratch, startScratchSchema, type ScratchSql as Sql } from './scratch-schema';

const [output] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const withCoverage = process.argv.includes('--indice-cobertura');
const withNoise = process.argv.includes('--ruido');
const withManyLinks = process.argv.includes('--vinculos');
assert.ok(output, 'informe o arquivo de saída');

const seedPath = process.env.MS_EVOL_2_SEED?.trim();
assert.ok(seedPath, 'informe MS_EVOL_2_SEED com o caminho da massa de referência');
const SEED_SHA256 = '167ce6b261031bee65e52543ff93cceb91358e4480ab03e78e53afd596cb57cb';
const seed = readFileSync(seedPath, 'utf8');
const seedSha256 = createHash('sha256').update(seed).digest('hex');
assert.equal(seedSha256, SEED_SHA256, 'a semente não é a MS-EVOL-2 de referência');

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sha = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain') !== '';

const CV = '00000000-0000-4000-8000-000000000777';
const CT = '00000000-0000-4000-8000-000000000778';
const NOVEMBRO = ['2026-11-01', '2026-12-01'] as const;
const WARMUP = 5;
const SAMPLES = 30;
/** Tabelas de clínica que a matriz da Íris proíbe varrer em sequência (sem exceção de tamanho). */
const COVERED_TABLES = new Set([
  'lancamentos',
  'payment_transactions',
  'clinic_partner_links',
  'clinics',
]);

const PORT = Number(process.env.PORT ?? 55691);
const cluster = await startScratchSchema({ port: PORT, maxConnections: 6, passwordAuth: true });
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url)) {
  throw new Error('não é o cluster local');
}
const SECRET = randomBytes(32).toString('hex');
const TEMPLATE = cluster.url.replace('postgres@', 'qoro_partner@');

const report: Record<string, unknown> = {
  sha,
  worktreeLimpa: !dirty,
  seedSha256,
  indiceCobertura: withCoverage,
  ruido: withNoise,
  muitosVinculos: withManyLinks,
  started: new Date().toISOString(),
};

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Actual Total Time'?: number;
  Plans?: PlanNode[];
}
function nodes(node: PlanNode): PlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap(nodes)];
}
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!;
};
const stats = (v: number[]) => ({
  amostras: v.length,
  p50: percentile(v, 0.5),
  p95: percentile(v, 0.95),
  max: Math.max(...v),
});
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Extrai os objetos JSON de `plan:` do log do servidor (continuações vêm com tabulação). */
function plansFromLog(log: string): Array<{ 'Query Text'?: string; Plan: PlanNode }> {
  const found: Array<{ 'Query Text'?: string; Plan: PlanNode }> = [];
  const marker = 'plan:\n';
  let from = 0;
  for (;;) {
    const at = log.indexOf(marker, from);
    if (at < 0) break;
    const start = log.indexOf('{', at + marker.length);
    if (start < 0) break;
    let depth = 0;
    let inString = false;
    let end = -1;
    for (let i = start; i < log.length; i += 1) {
      const ch = log[i]!;
      if (inString) {
        if (ch === '\\') i += 1;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) break;
    found.push(JSON.parse(log.slice(start, end + 1).replaceAll('\t', '')));
    from = end + 1;
  }
  return found;
}

let open: Sql[] = [];
const connect = (url: string): Sql => {
  const client = connectScratch(url, 1);
  open.push(client);
  return client;
};

try {
  const [db] = await sql`select current_setting('server_version') as version,
    to_regnamespace('partner_api') is not null as partner_api`;
  assert.equal(db!.partner_api, true);
  report.database = db;

  await sql.begin(async (tx) => {
    await tx.unsafe(seed).simple();
  });

  // Vínculos, flag e um login por conta.
  const users: Record<string, string> = {};
  for (const [sigla, clinic] of [
    ['CV', CV],
    ['CT', CT],
  ] as const) {
    const [u] =
      await sql`insert into auth.users (id, email) values (gen_random_uuid(), ${`contador-${sigla}@example.invalid`}) returning id`;
    users[sigla] = u!.id as string;
    await sql.begin(async (tx) => {
      await tx`SET LOCAL session_replication_role = replica`;
      await tx`insert into public.clinic_partner_links
        (id, clinic_id, kind, status, user_id, convidado_email, convite_token_sha256, convite_expira_em,
         convidado_por, capabilities, acesso_desde, aceito_em)
        values (gen_random_uuid(), ${clinic}::uuid, 'contabil', 'ativo', ${users[sigla]!}::uuid,
                ${`contador-${sigla}@example.invalid`}, decode(${randomBytes(32).toString('hex')}, 'hex'),
                now() + interval '7 days', gen_random_uuid(), array['con:painel','con:lancamentos'],
                date '1900-01-01', now())`;
    });
  }
  await sql`insert into public.platform_settings (key, value) values ('parceiros', 'true'::jsonb)
    on conflict (key) do update set value = excluded.value`;
  const links = Object.fromEntries(
    (
      await sql`select clinic_id::text as clinic, id::text as id from public.clinic_partner_links`
    ).map((r) => [r.clinic as string, r.id as string]),
  );

  const provision = async (user: string) => {
    const [reserved] =
      await sql`select partner_internal.login_provisiona(${user}::uuid, null) as n`;
    const role = reserved!.n as string;
    assert.ok(isPartnerLoginRole(role), `nome fora do formato: ${role}`);
    const password = derivePartnerPassword(SECRET, role);
    await sql`select partner_internal.login_provisiona(${user}::uuid, ${scramVerifier(password)}) as n`;
    return { role, url: partnerLoginUrl(TEMPLATE, role, password) };
  };
  const logins = { CV: await provision(users.CV!), CT: await provision(users.CT!) };
  assert.notEqual(logins.CV.role, logins.CT.role);
  report.logins = {
    umLoginPorConta: logins.CV.role !== logins.CT.role,
    formatoValido: isPartnerLoginRole(logins.CV.role) && isPartnerLoginRole(logins.CT.role),
  };

  if (withNoise) {
    // Distribuição realista: 100 outras clínicas com 1.000 pagamentos cada (CV passa a ser ~11% da
    // tabela, e não 99,99%). Mesmo formato da semente; não altera CV nem CT.
    await sql`insert into public.clinics (id, slug, nome, status)
      select md5('N-' || g)::uuid, 'e0-n' || g, 'Clínica ruído ' || g, 'active' from generate_series(1, 100) g`;
    await sql`insert into public.lancamentos (id, clinic_id, tipo, descricao, valor, created_via, due_date)
      select md5('N-' || g || '-l-' || i)::uuid, md5('N-' || g)::uuid, 'receber', 'Sintético', 50, 'manual',
             date '2026-11-01' + ((i - 1) % 30)
        from generate_series(1, 100) g cross join generate_series(1, 1000) i`;
    await sql`insert into public.payment_transactions (id, clinic_id, lancamento_id, kind, amount, payment_method, occurred_at)
      select md5('N-' || g || '-p-' || i)::uuid, md5('N-' || g)::uuid, md5('N-' || g || '-l-' || i)::uuid,
             'payment', 50, 'pix', timestamptz '2026-11-01 00:00:00-03' + (i - 1) * interval '3 minutes'
        from generate_series(1, 100) g cross join generate_series(1, 1000) i`;
  }
  if (withManyLinks) {
    // Sensibilidade do C10: 2.000 clínicas com um vínculo cada, de outras contas, para as tabelas de
    // vínculo e de clínica deixarem de caber numa página. Mostra se os índices que já existem são usados.
    await sql`insert into public.clinics (id, slug, nome, status)
      select md5('V-' || g)::uuid, 'e0-v' || g, 'Clínica vínculo ' || g, 'active' from generate_series(1, 2000) g`;
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.clinic_partner_links
        (id, clinic_id, kind, status, user_id, convidado_email, convite_token_sha256, convite_expira_em,
         convidado_por, capabilities, acesso_desde, aceito_em)
        select gen_random_uuid(), md5('V-' || g)::uuid, 'contabil', 'ativo', gen_random_uuid(), 'v' || g || '@example.invalid',
               decode(md5('V-' || g) || md5('W-' || g), 'hex'), now() + interval '7 days', gen_random_uuid(),
               array['con:painel','con:lancamentos'], date '1900-01-01', now()
          from generate_series(1, 2000) g`;
    });
  }
  if (withCoverage) {
    await sql`create index plan_lanc_clinic_due on public.lancamentos (clinic_id, due_date)`;
    await sql`create index plan_pay_cobertura on public.payment_transactions (clinic_id, occurred_at)
      include (lancamento_id, amount)`;
  }
  await sql`vacuum (analyze) public.payment_transactions`;
  await sql`vacuum (analyze) public.lancamentos`;
  await sql`vacuum (analyze) public.clinic_partner_links`;
  await sql`vacuum (analyze) public.clinics`;
  const [sizes] = await sql`select
    (select count(*)::int from public.clinics) as clinicas,
    (select count(*)::int from public.clinic_partner_links) as vinculos,
    (select count(*)::int from public.lancamentos) as lancamentos,
    (select count(*)::int from public.payment_transactions) as pagamentos`;
  report.tamanhos = sizes;

  let rtCV = connect(logins.CV.url);
  let rtCT = connect(logins.CT.url);
  const [who] = await rtCV`select partner_api.identidade() as u, session_user as s`;
  assert.equal(who!.u, users.CV);
  assert.equal(who!.s, logins.CV.role);

  // ── 1. equivalência por papel ──
  const teamRead = (clinic: string) =>
    sql.begin(async (tx) => {
      await tx`SET LOCAL TIME ZONE 'America/Sao_Paulo'`;
      await tx`SET LOCAL ROLE authenticated`;
      await tx`select set_config('app.current_clinic', ${clinic}, true)`;
      const [r] = await tx`SELECT
        (SELECT count(*)::int FROM public.lancamentos WHERE due_date >= ${NOVEMBRO[0]}::date AND due_date < ${NOVEMBRO[1]}::date) AS lancamentos,
        count(*)::int AS pagamentos, count(DISTINCT lancamento_id)::int AS vinculados,
        count(DISTINCT clinic_id)::int AS clinicas, sum(amount) AS total
        FROM public.payment_transactions
        WHERE occurred_at >= ${NOVEMBRO[0]}::date AND occurred_at < ${NOVEMBRO[1]}::date`;
      return r!;
    });
  const financeiro = (client: Sql, link: string) =>
    client`select * from partner_api.financeiro_mes(${link}::uuid, 'aal2', ${NOVEMBRO[0]}::date, ${NOVEMBRO[1]}::date)`;
  const partnerRead = async (sigla: 'CV' | 'CT') => {
    const [r] = await financeiro(sigla === 'CV' ? rtCV : rtCT, links[sigla === 'CV' ? CV : CT]!);
    return r!;
  };
  const panelRead = async (sigla: 'CV' | 'CT') => {
    const client = sigla === 'CV' ? rtCV : rtCT;
    await client`SELECT partner_api.perfil_de_equipe() AS equipe`;
    await client`SELECT id, "clinicName", kind, status FROM partner_api.acessos()`;
    await partnerRead(sigla);
  };

  const equivalence: unknown[] = [];
  const pick = (r: Record<string, unknown>) =>
    [r.lancamentos, r.pagamentos, r.vinculados, r.clinicas, Number(r.total)] as const;
  for (const [sigla, clinic] of [
    ['CV', CV],
    ['CT', CT],
  ] as const) {
    const team = await teamRead(clinic);
    const partner = await partnerRead(sigla);
    assert.deepEqual(pick(partner), pick(team), `${sigla}: parceiro difere da equipe`);
    equivalence.push({ sigla, equipe: pick(team), parceiro: pick(partner) });
  }
  assert.deepEqual(
    equivalence.map((e) => (e as { parceiro: unknown[] }).parceiro),
    [
      [12000, 12000, 12000, 1, 1_200_000],
      [1, 1, 1, 1, 7],
    ],
  );
  report.equivalencia = equivalence;
  // O login de CT não lê CV (mesma recusa, 42501).
  await assert.rejects(financeiro(rtCT, links[CV]!), (e: unknown) => {
    assert.equal((e as { code?: string }).code, '42501');
    return true;
  });

  // ── 2. amostras de tempo (sem auto_explain: ele distorceria) ──
  const timed = async (fn: () => Promise<unknown>) => {
    const t0 = performance.now();
    await fn();
    return performance.now() - t0;
  };
  const series: Record<string, number[]> = {
    equipeCV: [],
    parceiroCV: [],
    painelCV: [],
    equipeCT: [],
    parceiroCT: [],
    painelCT: [],
    acessosCV: [],
  };
  for (let i = 0; i < WARMUP + SAMPLES; i += 1) {
    const point = {
      equipeCV: await timed(() => teamRead(CV)),
      parceiroCV: await timed(() => partnerRead('CV')),
      painelCV: await timed(() => panelRead('CV')),
      equipeCT: await timed(() => teamRead(CT)),
      parceiroCT: await timed(() => partnerRead('CT')),
      painelCT: await timed(() => panelRead('CT')),
      acessosCV: await timed(
        () => rtCV`SELECT id, "clinicName", kind, status FROM partner_api.acessos()`,
      ),
    };
    if (i >= WARMUP) for (const [k, v] of Object.entries(point)) series[k]!.push(v);
  }
  const timing = Object.fromEntries(
    Object.entries(series).map(([k, v]) => [k, stats(v)]),
  ) as Record<string, ReturnType<typeof stats>>;
  const ratio = (a: string, b: string) => timing[a]!.p95 / timing[b]!.p95;
  report.tempos = {
    descartadasAquecimento: WARMUP,
    ...timing,
    razaoParceiroSobreEquipeP95: {
      CV: ratio('parceiroCV', 'equipeCV'),
      CT: ratio('parceiroCT', 'equipeCT'),
    },
    observacao:
      'Medido da aplicação (ida e volta, uma conexão por login), não pelo tempo do servidor. A régua oficial é a da Orion: 1,5 x p95 da equipe no mesmo SHA, runner e massa. O painel é perfil de equipe + acessos + financeiro do mês, em sequência, como a rota.',
  };

  // ── 3. planos reais, capturados na sessão do próprio login ──
  await rtCV.end({ timeout: 5 });
  await rtCT.end({ timeout: 5 });
  open = [];
  for (const role of [logins.CV.role, logins.CT.role]) {
    for (const [name, value] of [
      ['session_preload_libraries', 'auto_explain'],
      ['auto_explain.log_min_duration', '0'],
      ['auto_explain.log_analyze', 'on'],
      ['auto_explain.log_buffers', 'on'],
      ['auto_explain.log_timing', 'on'],
      ['auto_explain.log_nested_statements', 'on'],
      ['auto_explain.log_format', 'json'],
    ] as const) {
      await sql.unsafe(`ALTER ROLE "${role}" SET ${name} = '${value}'`);
    }
  }
  rtCV = connect(logins.CV.url);
  rtCT = connect(logins.CT.url);
  await sleep(300);

  interface CapturedPlan {
    consulta: string;
    tempoMs: number | null;
    varreduraSequencial: string[];
    nos: Array<[string, string | null, string | null]>;
    plano: PlanNode;
  }
  const capture = async (label: string, call: () => Promise<unknown>) => {
    await sleep(300);
    const before = cluster.serverLog().length;
    await call();
    await sleep(500);
    const slice = cluster.serverLog().slice(before);
    const plans: CapturedPlan[] = plansFromLog(slice).map((p) => {
      const list = nodes(p.Plan);
      return {
        consulta: (p['Query Text'] ?? '').replace(/\s+/g, ' ').trim().slice(0, 240),
        tempoMs: p.Plan['Actual Total Time'] ?? null,
        varreduraSequencial: list
          .filter((n) => n['Node Type'].includes('Seq Scan'))
          .map((n) => n['Relation Name'] ?? '?'),
        nos: list.map((n) => [n['Node Type'], n['Relation Name'] ?? null, n['Index Name'] ?? null]),
        plano: p.Plan,
      };
    });
    assert.ok(plans.length > 0, `${label}: nenhum plano no log (auto_explain não carregou?)`);
    return { label, planos: plans };
  };
  const captured = [
    await capture('financeiro_mes CV (pelo login de CV)', () => financeiro(rtCV, links[CV]!)),
    await capture('financeiro_mes CT (pelo login de CT)', () => financeiro(rtCT, links[CT]!)),
    await capture(
      'acessos (pelo login de CV)',
      () => rtCV`SELECT id, "clinicName", kind, status FROM partner_api.acessos()`,
    ),
    await capture(
      'perfil_de_equipe (pelo login de CV)',
      () => rtCV`SELECT partner_api.perfil_de_equipe() AS equipe`,
    ),
    await capture('identidade (pelo login de CV)', () => rtCV`SELECT partner_api.identidade()`),
  ];
  const seqScans: Record<string, { tabelaDeClinica: string[]; internas: string[] }> = {};
  for (const c of captured) {
    const all = c.planos.flatMap((p) => p.varreduraSequencial);
    seqScans[c.label] = {
      tabelaDeClinica: [...new Set(all.filter((t) => COVERED_TABLES.has(t)))],
      internas: [...new Set(all.filter((t) => !COVERED_TABLES.has(t)))],
    };
  }
  report.planos = captured;
  report.varreduraSequencial = seqScans;
  report.varreduraEmTabelaCoberta = Object.values(seqScans).some(
    (s) => s.tabelaDeClinica.length > 0,
  );
} finally {
  for (const client of open) await client.end({ timeout: 5 }).catch(() => undefined);
  await cluster.stop();
}
report.finished = new Date().toISOString();
writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
const summary = report as {
  tamanhos?: unknown;
  varreduraSequencial?: Record<string, unknown>;
  tempos?: Record<string, unknown>;
  equivalencia?: unknown;
};
console.log(
  JSON.stringify(
    {
      sha,
      worktreeLimpa: !dirty,
      ruido: withNoise,
      indiceCobertura: withCoverage,
      tamanhos: summary.tamanhos,
      equivalencia: summary.equivalencia,
      varreduraSequencial: summary.varreduraSequencial,
      tempos: {
        equipeCV: summary.tempos?.equipeCV,
        parceiroCV: summary.tempos?.parceiroCV,
        painelCV: summary.tempos?.painelCV,
        equipeCT: summary.tempos?.equipeCT,
        parceiroCT: summary.tempos?.parceiroCT,
        razao: summary.tempos?.razaoParceiroSobreEquipeP95,
      },
    },
    null,
    2,
  ),
);
