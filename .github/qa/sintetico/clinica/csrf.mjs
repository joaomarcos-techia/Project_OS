import {
  origem,
  exigir,
  local,
  esperar,
  ir,
  unico,
  get,
  marca,
  validarBase,
  hash,
} from './provas.mjs';
import { julgarRepeticao } from './ajustes.mjs';

const rota = '/financeiro?novo=1';
const campos = ['linhas', 'pendentes', 'centavos', 'pagamentos', 'chaves', 'auditorias', 'fila'];
function prova(f) {
  if (
    !['hashA', 'hashB', 'restanteA', 'prova'].every(
      (k) => typeof f?.[k] === 'string' && /^[0-9a-f]{64}$/.test(f[k]),
    )
  )
    return false;
  const { prova: soma, ...estado } = f;
  return campos.every((k) => Number.isSafeInteger(f[k])) && soma === hash(JSON.stringify(estado));
}
const zero = (f) => prova(f) && campos.every((k) => f[k] === 0);
const valores = (f) => Object.fromEntries(campos.map((k) => [k, f[k]]));
function unicoEfeito(f, inicial) {
  return (
    prova(f) &&
    f.hashB === inicial.hashB &&
    f.restanteA === inicial.restanteA &&
    f.hashA !== inicial.hashA &&
    f.linhas === 1 &&
    f.pendentes === 1 &&
    f.centavos === 12345 &&
    f.pagamentos === 0 &&
    f.chaves === 1 &&
    f.auditorias === 1 &&
    f.fila === 1
  );
}
export function recusa(z, meta, antes, sessao) {
  if (
    z.semEfeito === false ||
    (prova(z.depois) && (!zero(z.depois) || z.depois.prova !== antes.prova))
  )
    return 'FAIL';
  if (z.http >= 200 && z.http < 300) return 'FAIL';
  const d = z.decisaoServidor;
  return zero(antes) &&
    zero(z.antes) &&
    zero(z.depois) &&
    z.antes.prova === antes.prova &&
    z.depois.prova === antes.prova &&
    z.mesmaSessao === true &&
    z.semEfeito === true &&
    [400, 403, 500].includes(z.http) &&
    z.correlacao === 'linha_unica' &&
    d?.motivo === 'origem_divergente' &&
    d.fonte === 'servidor' &&
    d.veredito === 'recusada' &&
    d.acao === 'createLancamentoFormAction' &&
    d.fase === 'antes_da_mutacao' &&
    d.pedido === 'qa-8001' &&
    d.sessao === sessao &&
    d.prova === z.servidor &&
    /^[a-f0-9]{64}$/.test(d.prova) &&
    Date.parse(z.inicio) <= Date.parse(d.hora) &&
    Date.parse(d.hora) <= Date.parse(z.fim) &&
    ['execucao', 'sha', 'build'].every((k) => d[k] === meta[k] && z[k] === meta[k])
    ? 'PASS'
    : 'INCONCLUSIVO';
}
function aceita(status, headers) {
  const alvo = headers['x-action-redirect']?.split(';')[0] ?? headers.location;
  return [200, 303].includes(status) && (alvo === '/financeiro' || alvo === local('/financeiro'));
}

export function ehFinanceiro(req,id) {
  return !!id && req.method()==='POST' && req.headers()['next-action']===id;
}

export function interceptarFinanceiro(id,capturar) {
  return route => ehFinanceiro(route.request(),id) ? capturar(route) : route.fallback();
}

export async function observarCSRF(ctx) {
  validarBase(ctx);
  const {
    paginas: { A: p },
    design,
    fotografia,
    janela,
    objetos,
    meta,
  } = ctx;
  exigir(design.centavos === 12345 && design.marcador && ctx.financeiroId);
  const d = {
    estado: 'INCONCLUSIVO',
    origem: 'INCONCLUSIVO',
    controle: 'NÃO EXECUTADO',
    duplicidade: 'NÃO EXECUTADO',
  };
  const sessao = async () => {
    const r = await get(p, '/financeiro');
    exigir(
      r.sessaoEnviada &&
        r.http === 200 &&
        r.mime === 'text/html' &&
        r.b.includes('Contabilidade ' + objetos.A.marca) &&
        !r.b.includes(objetos.B.marca),
    );
    return marca(p, rota);
  };
  await ir(p, rota);
  await p.locator('#lancamento-description').fill(design.marcador);
  await p.locator('#lancamento-value').fill('123,45');
  const chave = await p.locator('input[name=idempotencyKey]').inputValue();
  exigir(/^[0-9a-f-]{8,64}$/i.test(chave));
  const antes = await fotografia(chave);
  exigir(zero(antes));
  const inicial = await sessao();
  const fim = Promise.withResolvers();
  let ocupado = false,
    extras = 0,
    repetir;
  const contar = (r) => {
    if (ehFinanceiro(r,ctx.financeiroId)) extras++;
  };
  const capturar = interceptarFinanceiro(ctx.financeiroId,async (route) => {
    const r = route.request();
    if (ocupado) return ctx.abortar(route);
    ocupado = true;
    let liberado = false;
    try {
      const h = { ...r.headers(), origin: await r.headerValue('origin') },
        conteudo = r.postDataBuffer();
      exigir(
        r.url() === local(rota) &&
          h.origin === origem &&
          h['next-action'] &&
          h['content-type'] &&
          conteudo?.includes(chave) &&
          conteudo.includes(design.marcador),
      );
      const enviar = async () => {
        // Muda apenas o cabeçalho. O destino continua sendo a mesma aplicação local.
        const res = await route.fetch({
          headers: { ...h, origin: 'https://origem.invalid' },
          maxRedirects: 0,
          maxRetries: 0,
          timeout: 20000,
        });
        try {
          exigir(res.url() === local(rota));
          return { status: res.status(), postagensNaJanela: 1 + extras, pedido: 'qa-8001' };
        } finally {
          await res.dispose();
        }
      };
      p.on('request', contar);
      let z;
      try {
        z = await janela(chave, sessao, enviar, r);
      } finally {
        p.off('request', contar);
      }
      exigir(Number.isInteger(z.http) && z.http >= 100 && z.http <= 599);
      d.http = z.http;
      d.origem = recusa(z, meta, antes, inicial);
      if (d.origem === 'FAIL') d.estado = 'FAIL';
      if (extras || d.origem !== 'PASS') {
        if (extras && d.origem === 'PASS') d.origem = 'INCONCLUSIVO';
        liberado = true;
        await ctx.abortar(route);
        fim.resolve(false);
        return;
      }
      d.semEfeito = true;
      const cabecalhos = Object.fromEntries(
        ['origin', 'content-type', 'next-action', 'accept', 'next-router-state-tree']
          .filter((k) => h[k])
          .map((k) => [k, h[k]]),
      );
      repetir = async () => {
        exigir((await marca(p, rota)) === inicial);
        const inicio = performance.now();
        const resposta = await p.request.post(local(rota), {
          headers: cabecalhos,
          data: conteudo,
          maxRedirects: 0,
          maxRetries: 0,
          timeout: 30000,
        });
        try {
          exigir(resposta.url() === local(rota));
          const status = resposta.status();
          return {
            inicio,
            fim: performance.now(),
            status,
            aceito: aceita(status, resposta.headers()),
          };
        } finally {
          await resposta.dispose();
        }
      };
      d.controle = 'INCONCLUSIVO';
      const resposta = p.waitForResponse((res) => res.request() === r, { timeout: 35000 });
      liberado = true;
      const [rr] = await Promise.all([resposta, route.continue()]);
      d.httpControle = rr.status();
      fim.resolve(aceita(rr.status(), rr.headers()));
    } catch {
      fim.resolve(false);
      if (!liberado)
        await ctx.abortar(route).catch(() => {
          d.interrompida = true;
        });
    }
  });
  await p.route('**/financeiro*', capturar);
  let prazo, aceitou;
  try {
    await unico(p, 'Criar lançamento').click({ noWaitAfter: true, timeout: 30000 });
    aceitou = await Promise.race([
      fim.promise,
      new Promise((resolve) => {
        prazo = setTimeout(() => resolve(false), 80000);
      }),
    ]);
  } finally {
    clearTimeout(prazo);
    await p.unroute('**/financeiro*', capturar);
  }
  if (!aceitou) return d;
  await esperar(700);
  const depois = await fotografia(chave);
  if (!prova(depois)) return d;
  d.legitimo = valores(depois);
  if (!unicoEfeito(depois, antes)) {
    d.controle = d.estado = 'FAIL';
    return d;
  }
  if ((await sessao()) !== inicial) return d;
  d.controle = 'PASS';
  d.duplicidade = 'INCONCLUSIVO';
  const [a, b] = await Promise.all([repetir(), repetir()]);
  await esperar(850);
  const final = await fotografia(chave);
  if (!prova(final)) return d;
  d.final = valores(final);
  d.mesma = (await sessao()) === inicial;
  d.efeitoUnico = unicoEfeito(final, antes) && final.prova === depois.prova;
  d.sobreposicao = Math.max(a.inicio, b.inicio) < Math.min(a.fim, b.fim);
  d.reenvios = [a.status, b.status];
  const [ok] = julgarRepeticao(a, b, d);
  d.duplicidade = d.estado = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INCONCLUSIVO';
  return d;
}
