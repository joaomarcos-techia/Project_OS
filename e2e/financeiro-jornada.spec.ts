// Jornada financeira legítima com dados sintéticos: criação pela tela, reenvio idempotente e envio duplo simultâneo.
// Apenas a jornada legítima (mesma origem, sessão real). A verificação de origem do E0-04 não faz parte desta seleção.
import { expect, test, type Page, type Request } from '@playwright/test';

import { authenticate, hasE2ECredentials } from './auth';

// Cria lançamentos: só roda contra o app e o banco descartáveis de loopback.
const LOOPBACK = ['localhost', '127.0.0.1'];
const VALOR = '123,45';

type Envio = { url: string; headers: Record<string, string>; body: string; chave: string };

/** Envia o formulário pela interface e devolve a requisição da Server Action, para repetir depois. */
async function criarPelaTela(page: Page, descricao: string): Promise<Envio> {
  await page.goto('/financeiro?novo=1');
  await page.locator('#lancamento-description').fill(descricao);
  await page.locator('#lancamento-value').fill(VALOR);
  const chave = await page.locator('input[name="idempotencyKey"]').inputValue();
  const pedido = page.waitForRequest(
    (r: Request) => r.method() === 'POST' && r.headers()['next-action'] !== undefined,
  );
  await page.getByRole('button', { name: 'Criar lançamento' }).click();
  const request = await pedido;
  const resposta = await request.response();
  expect(resposta?.status(), 'o envio legítimo é aceito').toBeLessThan(400);

  const todos = await request.allHeaders();
  const headers: Record<string, string> = {};
  for (const nome of ['accept', 'content-type', 'next-action', 'next-router-state-tree']) {
    const valor = todos[nome];
    if (valor !== undefined) headers[nome] = valor;
  }
  const body = request.postData() ?? '';
  expect(body).toContain(chave);
  expect(body).toContain(descricao);
  return { url: request.url(), headers, body, chave };
}

/** Repete a mesma ação, com os cookies da sessão válida e a origem indicada. */
async function repetir(page: Page, envio: Envio, origem: string, body = envio.body) {
  const resposta = await page.context().request.post(envio.url, {
    headers: { ...envio.headers, origin: origem },
    data: Buffer.from(body),
    maxRedirects: 0,
  });
  return resposta.status();
}

async function vezesNaLista(page: Page, descricao: string): Promise<number> {
  await page.goto('/financeiro');
  await expect(page.getByRole('heading', { name: 'Financeiro', exact: true })).toBeVisible();
  return page.getByText(descricao, { exact: true }).count();
}

test.describe('financeiro autenticado (jornada legítima)', () => {
  test('cria pela tela, reenvio da mesma chave não duplica e envio duplo simultâneo cria um só', async ({
    page,
    baseURL,
  }) => {
    const base = new URL(baseURL ?? 'http://127.0.0.1:3000');
    test.skip(!LOOPBACK.includes(base.hostname), 'Só em ambiente descartável de loopback.');
    expect(hasE2ECredentials(), 'a jornada exige sessão sintética').toBe(true);
    test.setTimeout(180_000);

    await authenticate(page);
    const envio = await criarPelaTela(page, 'CI-JORNADA-A');
    await expect.poll(() => vezesNaLista(page, 'CI-JORNADA-A')).toBeGreaterThan(0);
    // A tela pode repetir o texto (tabela e cartão): as contagens são relativas a esta.
    const umLancamento = await vezesNaLista(page, 'CI-JORNADA-A');

    // Reenvio do mesmo formulário (mesma chave): aceito sem criar outro.
    expect(await repetir(page, envio, base.origin)).toBeLessThan(400);
    expect(await vezesNaLista(page, 'CI-JORNADA-A')).toBe(umLancamento);

    // Controle positivo e duplo envio simultâneo: a repetição funciona, e a mesma chave cria um só.
    const novo = envio.body
      .replace(envio.chave, crypto.randomUUID())
      .replace('CI-JORNADA-A', 'CI-JORNADA-B');
    const status = await Promise.all([
      repetir(page, envio, base.origin, novo),
      repetir(page, envio, base.origin, novo),
    ]);
    expect(
      status.some((s) => s < 400),
      `status: ${status.join(', ')}`,
    ).toBe(true);
    expect(await vezesNaLista(page, 'CI-JORNADA-B')).toBe(umLancamento);
  });
});
