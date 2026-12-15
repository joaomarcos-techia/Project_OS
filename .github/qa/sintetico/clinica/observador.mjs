// Entrada do trabalho HTTPS isolado. Executar com Node 22 e tsx na raiz compilada de P7.
// O chamador passa o contexto de aceite, páginas A/B autenticadas e c.sql da mesma massa.
// A captura do servidor, os diários e a limpeza ficam sob responsabilidade do laboratório.
// Só resultado-qa.json é público. A limpeza também precisa ser comprovada pelo chamador.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { produto, arvore, exigir, hash, validarBase, local } from './provas.mjs';
import { casos, observarG } from './observadorG.mjs';
import { observarCSRF } from './csrf.mjs';

async function conferir(ctx) {
  validarBase(ctx);
  const git = execFileSync('git', ['show', '-s', '--format=%H/%T', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  exigir(git.trim() === produto + '/' + arvore);
  const build = readFileSync('.next/BUILD_ID', 'utf8').trim();
  exigir(ctx.meta.build === build);
  const rota = '/_next/static/' + build + '/_buildManifest.js';
  const resposta = await ctx.paginas.A.request.get(local(rota), {
    maxRedirects: 0,
    maxRetries: 0,
    timeout: 15000,
  });
  try {
    const esperado = readFileSync(join('.next', 'static', build, '_buildManifest.js'));
    exigir(
      resposta.url() === local(rota) &&
        resposta.status() === 200 &&
        esperado.length &&
        esperado.equals(await resposta.body()),
    );
  } finally {
    await resposta.dispose();
  }
  return hash(build);
}

export function resultado(linhas, csrf) {
  if (linhas.some((x) => x.estado === 'FAIL') || csrf.estado === 'FAIL') return 'FAIL';
  return linhas.length === casos.length &&
    linhas.every((x, i) => x.id === casos[i].id && x.estado === 'PASS') &&
    csrf.estado === 'PASS'
    ? 'PASS'
    : 'INCONCLUSIVO';
}

export async function observar(ctx, sql = ctx.sql) {
  const r = {
    sha: produto,
    estado: 'INCONCLUSIVO',
    fase: 'identidade',
    linhas: [],
    csrf: { estado: 'NÃO EXECUTADO' },
  };
  try {
    r.buildSha256 = await conferir(ctx);
    r.fase = 'leituras';
    r.linhas = await observarG(ctx, sql);
    if (!r.linhas.some((d) => d.alheio || d.estavel === false)) {
      r.fase = 'origem';
      r.csrf = { estado: 'INCONCLUSIVO' };
      r.csrf = await ctx.medirFinanceiro(() => observarCSRF(ctx));
      exigir((await conferir(ctx)) === r.buildSha256);
      r.fase = 'fim';
    }
    r.estado = resultado(r.linhas, r.csrf);
  } catch {
    r.estado =
      r.linhas.some((x) => x.estado === 'FAIL') || r.csrf.estado === 'FAIL'
        ? 'FAIL'
        : 'INCONCLUSIVO';
  }
  try {
    writeFileSync(join(ctx.out, 'resultado-qa.json'), JSON.stringify(r) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
  } catch {
    throw new Error('recibo-indisponivel');
  }
  if (r.estado !== 'PASS') throw new Error('qa-' + r.fase + '-' + r.estado);
  return r;
}
