import { createHash, createHmac, randomBytes } from 'node:crypto';
import { sair } from '../observacoes.mjs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const produto = '18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61';
export const arvore = '4de2fbbb1a4d5c92ecd008f808628555ae4938cc';
export const origem = 'https://127.0.0.1:3101';
export const hash = (b) => createHash('sha256').update(b).digest('hex');
export const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const uuid = (v) =>
  typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
export const unico = (p, n) => p.getByRole('button', { name: n, exact: true });
export function exigir(ok) {
  if (!ok) throw new Error('evidencia-incompleta');
}
export function local(rota) {
  const u = new URL(rota, origem);
  exigir(u.origin === origem && !u.username && !u.password && !u.hash);
  return u.href;
}
export function validarBase(ctx) {
  const { meta, paginas, objetos } = ctx;
  exigir(
    ctx.base === origem &&
      meta.host === '127.0.0.1' &&
      meta.sintetico === true &&
      meta.sha === produto &&
      meta.tree === arvore &&
      meta.saidaBuild === 0 &&
      uuid(meta.execucao) &&
      typeof meta.build === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(meta.build) &&
      meta.build === meta.buildServido &&
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === undefined,
  );
  exigir(paginas.A.context() !== paginas.B.context());
  const ids = new Set();
  for (const k of ['A', 'B']) {
    const obj = objetos[k];
    exigir(
      typeof obj.marca === 'string' &&
        obj.marca.trim().length > 0 &&
        obj.marca !== objetos[k === 'A' ? 'B' : 'A'].marca,
    );
    for (const col of ['id', 'paciente', 'prontuario', 'documento', 'receita']) {
      exigir(uuid(obj[col]) && !ids.has(obj[col]));
      ids.add(obj[col]);
    }
  }
}

// O contexto do navegador envia seus próprios cookies. Nada é copiado para cabeçalhos ou recibos.
const sal = randomBytes(32);
export async function marca(p, rota = '/') {
  const cookies = await p.context().cookies(local(rota));
  const suporte = await import(
    pathToFileURL(join(process.cwd(), 'src/lib/auth/supabase-session-cookie.ts')).href
  );
  const seletores = cookies.filter((c) => c.name === suporte.SUPABASE_SESSION_SELECTOR_COOKIE);
  exigir(seletores.length === 1 && suporte.isSupabaseSessionGeneration(seletores[0].value));
  const nome = suporte.supabaseAuthCookieName(origem, seletores[0].value);
  exigir(nome);
  const partes = suporte.supabaseAuthCookies(cookies, nome);
  partes.sort(
    (a, b) => Number(a.name.slice(nome.length + 1)) - Number(b.name.slice(nome.length + 1)),
  );
  exigir(
    partes.length > 0 &&
      ((partes.length === 1 && partes[0].name === nome) ||
        partes.every((c, i) => c.name === nome + '.' + i)),
  );
  const ativos = [seletores[0], ...partes];
  exigir(ativos.every((c) => c.secure === true && c.httpOnly === true && c.value));
  return createHmac('sha256', sal)
    .update(JSON.stringify(ativos.map((c) => [c.name, c.value])))
    .digest('hex');
}
export async function get(p, rota) {
  const url = local(rota);
  const antes = await marca(p, rota);
  const resp = await p.request.get(url, { maxRedirects: 0, maxRetries: 0, timeout: 42000 });
  try {
    exigir(resp.url() === url);
    const h = new Headers(resp.headers());
    return {
      http: resp.status(),
      h,
      mime: h.get('content-type')?.split(';')[0] ?? '',
      b: await resp.body(),
      sessaoEnviada: antes === (await marca(p, rota)),
    };
  } finally {
    await resp.dispose();
  }
}
export async function ir(p, rota) {
  const r = await sair(p,'goto',() => p.goto(local(rota), { waitUntil: 'domcontentloaded', timeout: 45000 }));
  exigir(r?.status() === 200 && local(p.url()) === local(rota));
}
