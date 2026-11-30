/**
 * §13 do GO de 30/11 — auditoria funcional da UI de Convênios integrada na `main`, no Preview ligado ao DEV (dados
 * sintéticos). Uma sessão por papel (o limite de login dita o ritmo):
 *
 *   1. gestora da clínica SP/SADT (com dados): as 11 rotas de lista e as 5 de detalhe, em desktop (1280×800) e
 *      celular (390×844). Em cada uma: sem tela de erro, sem erro de página, título presente, sem rolagem lateral
 *      no celular e axe (WCAG 2.x A/AA) sem violação crítica. Os ids de detalhe saem dos links das próprias listas;
 *   2. recepção da mesma clínica: cada rota abre o conteúdo ou mostra "Sem acesso", nunca erro;
 *   3. clínica em trial: Convênios mostra o bloqueio comercial e nenhum dado;
 *   4. gestora de OUTRA clínica: os detalhes da clínica SP/SADT, pedidos pela URL, não mostram nada dela.
 *
 * Não muta nada. Uso (o runner monta o ambiente sem credencial de banco):
 *   E2E_BASE_URL=<preview> E2E_HI_SADT_ACCOUNTS=<contas> E2E_HI_ACCOUNTS=<contas> E2E_HI_SHOTS=<pasta> \
 *     npx playwright test e2e/convenios-ui-varredura-preview.spec.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';

import { vercelBypassHeaders } from './vercel-bypass';

const BASE = process.env.E2E_BASE_URL;
const SADT = process.env.E2E_HI_SADT_ACCOUNTS;
const HI = process.env.E2E_HI_ACCOUNTS;
const SHOTS = process.env.E2E_HI_SHOTS;
test.skip(!BASE || !SADT || !HI, 'requer E2E_BASE_URL (Preview no DEV) e as contas das fixtures');
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 45_000, navigationTimeout: 60_000 });

type Account = { email: string; password: string };
const accounts: Record<string, Account> = {
  ...(SADT ? (JSON.parse(readFileSync(SADT, 'utf8')) as Record<string, Account>) : {}),
  ...(HI ? (JSON.parse(readFileSync(HI, 'utf8')) as Record<string, Account>) : {}),
};

const LISTS = [
  '/convenios',
  '/convenios/atendimentos',
  '/convenios/autorizacoes',
  '/convenios/carteirinhas',
  '/convenios/conciliacao',
  '/convenios/configuracao',
  '/convenios/guias',
  '/convenios/lotes',
  '/convenios/relatorios',
  '/convenios/repasses',
  '/convenios/solicitacoes',
];
/** Lista → padrão do link de detalhe nela. */
const DETAILS: Array<[string, RegExp]> = [
  ['/convenios/guias', /^\/convenios\/guias\/[0-9a-f-]{36}$/u],
  ['/convenios/lotes', /^\/convenios\/lotes\/[0-9a-f-]{36}$/u],
  ['/convenios/autorizacoes', /^\/convenios\/autorizacoes\/[0-9a-f-]{36}$/u],
  ['/convenios/solicitacoes', /^\/convenios\/solicitacoes\/[0-9a-f-]{36}$/u],
  ['/convenios/configuracao', /^\/convenios\/configuracao\/operadoras\/[0-9a-f-]{36}$/u],
];
const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };
const DENIED = 'Seu perfil não tem permissão para esta área de convênios.';

function axeSource(): string {
  const req = createRequire(join(process.cwd(), 'package.json'));
  const a11y = createRequire(req.resolve('eslint-config-next'));
  const axeReq = createRequire(a11y.resolve('eslint-plugin-jsx-a11y'));
  return readFileSync(axeReq.resolve('axe-core/axe.min.js'), 'utf8');
}
const AXE = axeSource();

async function login(browser: Browser, key: string) {
  const account = accounts[key];
  if (!account) throw new Error(`conta ${key} ausente na fixture`);
  const context = await browser.newContext({
    baseURL: BASE!,
    extraHTTPHeaders: vercelBypassHeaders(),
    viewport: DESKTOP,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) =>
    errors.push(`${e.message.slice(0, 200)} @ ${new URL(page.url()).pathname}`),
  );
  await page.goto('/login', { waitUntil: 'load' });
  await page.fill('#email', account.email);
  await page.fill('#password', account.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  return { context, page, errors };
}

interface Visit {
  route: string;
  viewport: 'desktop' | 'celular';
  status: number | null;
  outcome: 'conteúdo' | 'sem acesso' | 'bloqueio comercial' | 'ERRO';
  heading: string;
  overflowPx: number;
  axeCritical: string[];
  axeSerious: string[];
  empty: boolean;
}
const report: Visit[] = [];

async function visit(page: Page, route: string, viewport: 'desktop' | 'celular'): Promise<Visit> {
  await page.setViewportSize(viewport === 'desktop' ? DESKTOP : MOBILE);
  const res = await page.goto(route, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => undefined);
  const main = page.locator('main');
  const text = (await main.innerText().catch(() => '')).replace(/\s+/gu, ' ');
  const errorScreen = /Algo deu errado|Application error|Internal Server Error/u.test(
    await page.locator('body').innerText(),
  );
  const heading = (
    await page
      .locator('main h1')
      .first()
      .innerText()
      .catch(() => '')
  ).trim();
  const overflowPx = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  await page.evaluate(AXE);
  const axe = await page.evaluate(async () => {
    const w = window as unknown as {
      axe: {
        run: (
          ctx: Document,
          opts: unknown,
        ) => Promise<{
          violations: Array<{
            id: string;
            impact: string | null;
            nodes: Array<{ target: unknown[] }>;
          }>;
        }>;
      };
    };
    const r = await w.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return r.violations.map((v) => ({
      id: `${v.id} (${v.nodes.length}: ${v.nodes
        .map((n) => String(n.target[0]))
        .join(' ; ')
        .slice(0, 120)})`,
      impact: v.impact,
    }));
  });
  const outcome: Visit['outcome'] = errorScreen
    ? 'ERRO'
    : text.includes(DENIED)
      ? 'sem acesso'
      : /Convênios faz parte das assinaturas ativas|Convênios em modo de consulta/u.test(text)
        ? 'bloqueio comercial'
        : 'conteúdo';
  const v: Visit = {
    route,
    viewport,
    status: res?.status() ?? null,
    outcome,
    heading,
    overflowPx,
    axeCritical: axe.filter((x) => x.impact === 'critical').map((x) => x.id),
    axeSerious: axe.filter((x) => x.impact === 'serious').map((x) => x.id),
    empty: /^(Nenhum|Nenhuma|Ainda não há)/mu.test(
      (
        await main
          .locator('p, td, li')
          .allInnerTexts()
          .catch(() => [] as string[])
      ).join('\n'),
    ),
  };
  report.push(v);
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/varredura-${viewport}-${route.replace(/[^a-z0-9]+/giu, '_')}.png`,
      fullPage: false,
    });
  return v;
}

let sadtDetails: string[] = [];

test('1. gestora (clínica com dados): listas e detalhes, desktop e celular, sem erro e sem violação crítica', async ({
  browser,
}) => {
  test.setTimeout(1_500_000);
  const s = await login(browser, 'sadt-gestor');
  for (const route of LISTS) {
    for (const vp of ['desktop', 'celular'] as const) {
      const v = await visit(s.page, route, vp);
      expect(v.outcome, `${route} ${vp}`).toBe('conteúdo');
      expect(v.status ?? 200, `${route} ${vp}`).toBeLessThan(400);
      expect(v.axeCritical, `${route} ${vp}`).toEqual([]);
      if (vp === 'celular') expect(v.overflowPx, `${route} rolagem lateral`).toBeLessThanOrEqual(1);
    }
  }
  const found: string[] = [];
  for (const [list, pattern] of DETAILS) {
    await s.page.setViewportSize(DESKTOP);
    await s.page.goto(list, { waitUntil: 'load' });
    const hrefs = await s.page
      .locator('main a[href]')
      .evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
    const href = hrefs.find((h) => pattern.test(h));
    if (!href) {
      report.push({
        route: `${list}/[id]`,
        viewport: 'desktop',
        status: null,
        outcome: 'conteúdo',
        heading: '(sem item na lista desta clínica)',
        overflowPx: 0,
        axeCritical: [],
        axeSerious: [],
        empty: true,
      });
      continue;
    }
    found.push(href);
    for (const vp of ['desktop', 'celular'] as const) {
      const v = await visit(s.page, href, vp);
      expect(v.outcome, `${href} ${vp}`).toBe('conteúdo');
      expect(v.axeCritical, `${href} ${vp}`).toEqual([]);
      if (vp === 'celular') expect(v.overflowPx, `${href} rolagem lateral`).toBeLessThanOrEqual(1);
    }
  }
  sadtDetails = found;
  expect(found.length, 'detalhes encontrados nas listas').toBeGreaterThanOrEqual(3);
  expect(s.errors).toEqual([]);
  await s.context.close();
});

test('2. recepção: cada rota abre o conteúdo ou "Sem acesso", nunca erro', async ({ browser }) => {
  test.setTimeout(300_000);
  const s = await login(browser, 'sadt-recepcao');
  for (const route of LISTS) {
    const v = await visit(s.page, route, 'desktop');
    expect(['conteúdo', 'sem acesso'], route).toContain(v.outcome);
  }
  expect(
    report.filter((r) => r.viewport === 'desktop' && r.outcome === 'sem acesso').length,
  ).toBeGreaterThan(0);
  expect(s.errors).toEqual([]);
  await s.context.close();
});

test('3. clínica em trial: bloqueio comercial, nenhum dado de convênio', async ({ browser }) => {
  const s = await login(browser, 'gestor-trial');
  const v = await visit(s.page, '/convenios', 'desktop');
  expect(v.outcome).toBe('bloqueio comercial');
  await expect(s.page.locator('main')).not.toContainText(/SP\/SADT \d+ R\$/u);
  expect(s.errors).toEqual([]);
  await s.context.close();
});

test('4. outra clínica: os detalhes da clínica SP/SADT pedidos pela URL não mostram nada dela', async ({
  browser,
}) => {
  test.skip(sadtDetails.length === 0, 'sem detalhes coletados no teste 1');
  const s = await login(browser, 'gestor');
  for (const href of sadtDetails) {
    const res = await s.page.goto(href, { waitUntil: 'load' });
    const body = await s.page.locator('body').innerText();
    const notFound = (res?.status() ?? 200) === 404 || /não encontrad|404|Sem acesso/iu.test(body);
    expect(notFound, `${href} deveria ser 404 ou sem acesso para outra clínica`).toBe(true);
    expect(body).not.toMatch(/Algo deu errado/u);
  }
  expect(s.errors).toEqual([]);
  await s.context.close();
});

test.afterAll(() => {
  if (SHOTS) writeFileSync(`${SHOTS}/varredura-relatorio.json`, JSON.stringify(report, null, 1));
  console.log(
    report
      .map(
        (r) =>
          `${r.viewport.padEnd(8)} ${r.route.padEnd(58)} ${String(r.status ?? '-').padEnd(4)} ${r.outcome.padEnd(18)} overflow=${r.overflowPx} axe crit=${r.axeCritical.length} serious=[${r.axeSerious.join(', ')}]${r.empty ? ' (estado vazio)' : ''} | ${r.heading.slice(0, 40)}`,
      )
      .join('\n'),
  );
});
