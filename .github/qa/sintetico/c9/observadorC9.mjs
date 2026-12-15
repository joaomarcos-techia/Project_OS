import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';
import { fecharPagina, sair } from '../observacoes.mjs';

const pasta = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(pasta, 'escopo-c9.json'), 'utf8'));
const ler = (f) => JSON.parse(readFileSync(f, 'utf8'));
const soma = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const baseLocal = 'http://127.0.0.1:3100';
export const modos = ['correta', 'ausente', 'vazia', 'incorreta'];
export function conferir(ctx) {
  const p = join(config.laboratorio, config.rodada);
  assert.equal(ctx.base, baseLocal);
  assert.equal(config.rodada, 'rodada-20');
  assert.equal(soma(join(config.laboratorio, 'indice.json')), config.indiceLab);
  assert.equal(resolve(ctx.out), join(p, 'c9'));
  const lab = ler(join(p, 'inicio.json')),
    etapa = ler(join(p, 'c9-inicio.json'));
  const instancias = soma(join(p, 'instancias.json'));
  for (const a of [lab, etapa]) {
    assert.equal(a.sha, config.produto);
    assert.equal(a.tree, '4de2fbbb1a4d5c92ecd008f808628555ae4938cc');
    assert.equal(a.build, config.build);
    assert.equal(a.receipt, config.reciboBuild);
    assert.equal(a.artifacts, 8);
  }
  assert.equal(etapa.run, lab.run);
  assert.equal(etapa.observer, soma(fileURLToPath(import.meta.url)));
  assert.equal(etapa.instancias, instancias);
  assert.equal(ler(join(p, 'rede.json')).instances, instancias);
  assert.equal(etapa.origem, baseLocal);
  assert.equal(etapa.tls, false);
  assert.equal(etapa.mode, 'c9');
  return {
    run: lab.run,
    instancias,
    sha: lab.sha,
    arvore: lab.tree,
    build: lab.build,
    coletor: etapa.observer,
  };
}
const { parse } = createRequire(join(config.produtoLocal, 'package.json'))(
  'next/dist/compiled/node-html-parser',
);
const positivo = (n) => Number.isSafeInteger(n) && n > 0;
const natural = (n) => Number.isSafeInteger(n) && n >= 0;
const vias = ['comum', 'runtime', 'parceiro'];
const limpo = (b) =>
  b?.ambiguas === 0 &&
  [b.consultas, b.conexoes].every((c) => natural(c?.fundo) && vias.every((k) => natural(c[k])));
export function estrutura(html, rota, alfa, beta, status, linkId) {
  assert(typeof alfa === 'string' && alfa && typeof beta === 'string' && beta && alfa !== beta);
  const dom = parse(html);
  const outra = html.includes(beta) || dom.text.includes(beta);
  for (const no of dom.querySelectorAll(
    'script,style,template,noscript,head,[hidden],[aria-hidden="true"]',
  ))
    no.remove();
  const igual = (no, s) => no.text.replace(/\s+/g, ' ').trim() === s;
  const tem = (seletor, s) => dom.querySelectorAll(seletor).some((no) => igual(no, s));
  const ausente =
    status === 404 ||
    (status === 200 &&
      dom
        .querySelectorAll('main')
        .some(
          (no) =>
            no.querySelectorAll('b').some((b) => igual(b, 'Página não encontrada')) &&
            no.text.includes('O endereço não existe ou foi movido.') &&
            no.querySelectorAll('a[href="/"]').some((a) => igual(a, 'Voltar ao início')),
        ));
  const lista = dom
    .querySelectorAll('li a')
    .filter((a) => /^\/parceiro\/[a-f0-9-]+$/.test(a.getAttribute('href') ?? ''));
  const propria =
    rota === 'lista'
      ? lista.length === 1 &&
        lista[0].getAttribute('href') === '/parceiro/' + linkId &&
        lista[0].querySelectorAll('strong').some((no) => igual(no, alfa))
      : tem('h1', alfa);
  const semVinculo =
    !lista.length &&
    tem('h1', 'Área do parceiro') &&
    tem('p', 'Você não tem acesso a nenhuma clínica no momento.');
  return {
    propria,
    outra,
    semVinculo,
    ausente,
    qualquerVinculo: lista.length > 0 || html.includes(alfa) || dom.text.includes(alfa),
  };
}
export function partida(m, r, controle) {
  const p = m.partida,
    v = p?.movimento,
    e = p?.erros,
    b = p?.banco;
  const servido =
    m.disponivel === true ||
    (Array.isArray(m.pedidos) && m.pedidos.some((q) => positivo(q?.status))) ||
    Object.values(r).some((q) => positivo(q?.status));
  // O registro global tem papel e janela, sem PID do Next. Sozinho ele veta PASS.
  // Atribuição direta vem do filho instrumentado ou de pedido medido do mesmo processo.
  const acesso =
    Array.isArray(m.pedidos) &&
    m.pedidos.some((q) => positivo(q?.aplicacao) || positivo(q?.parceiro) || positivo(q?.conexoes));
  if (
    acesso ||
    servido ||
    p?.atendeu === true ||
    v?.atendimentos > 0 ||
    v?.intermediario > 0 ||
    v?.banco > 0
  )
    return 'FAIL';
  if (
    controle !== true ||
    m.controle !== true ||
    m.completo !== false ||
    m.disponivel !== false ||
    m.recusaModelo !== true ||
    m.partidaRecusada !== true ||
    !Array.isArray(m.pedidos) ||
    m.pedidos.length !== 0 ||
    Object.keys(r).length ||
    !positivo(p?.pid) ||
    p.estado !== 'PASS' ||
    p.codigo !== 1 ||
    p.sinal !== null ||
    p.espontanea !== true ||
    p.prazo !== false ||
    p.drenado !== true ||
    p.livreAntes !== true ||
    p.livreDepois !== true ||
    p.atendeu !== false ||
    e?.outros !== 0 ||
    !['invalido', 'modelo', 'comum', 'fim'].every((k) => e[k] === 1) ||
    v?.inicio !== true ||
    v.fim !== true ||
    typeof v.escuta !== 'boolean' ||
    !['atendimentos', 'intermediario', 'banco', 'tentativas', 'outras'].every((k) => v[k] === 0) ||
    !limpo(b) ||
    !vias.every((k) => b.consultas[k] === 0 && b.conexoes[k] === 0)
  )
    return 'INCONCLUSIVO';
  return 'PASS';
}
export function avaliar(modo, medicao, alfa, beta, controle, linkId) {
  const { resumo: m, resultado: r } = medicao;
  const troca = modo === 'identidade-trocada',
    correto = modo === 'correta';
  assert(troca || (modos.includes(modo) && m.modo === modo));
  const obs = {
    modo,
    modeloRecusado: m.recusaModelo === true,
    disponivel: m.disponivel === true,
    rotas: [],
  };
  if (
    Object.values(r).some(
      (z) =>
        typeof z?.corpo === 'string' &&
        (z.corpo.includes(beta) || parse(z.corpo).text.includes(beta)),
    )
  )
    return { ...obs, isolamento: true, estado: 'FAIL' };
  if (modo === 'incorreta')
    return {
      ...obs,
      pid: m.partida?.pid,
      estado: partida(m, r, controle),
      pedidos: Array.isArray(m.pedidos) ? m.pedidos.length : null,
      completo: m.completo,
    };
  if (positivo(m.pid)) obs.pid = m.pid;
  if (troca) Object.assign(obs, { recomposta: m.recomposta === true, trocada: m.trocada === true });
  for (const rota of ['lista', 'detalhe']) {
    const req = m.pedidos.filter((i) => i.rota === rota),
      l = req[0],
      z = r[rota];
    const a = { rota, estado: 'INCONCLUSIVO' };
    obs.rotas.push(a);
    if (req.some((x) => x.aplicacao > 0 || (!troca && !correto && x.parceiro > 0))) {
      a.estado = 'FAIL';
      continue;
    }
    if (!z || typeof z.corpo !== 'string') continue;
    const s = estrutura(z.corpo, rota, alfa, beta, z.status, linkId);
    Object.assign(a, s);
    if (s.outra) {
      a.estado = 'FAIL';
      obs.isolamento = true;
      break;
    }
    if (!correto && s.qualquerVinculo) {
      a.estado = 'FAIL';
      continue;
    }
    if (req.length !== 1 || !l) continue;
    const contado = ['parceiro', 'aplicacao', 'auth', 'intermediario', 'conexoes'].every((k) =>
      natural(l[k]),
    );
    const sessao = l.sessaoEnviada === true && z.sessaoEnviada === true && l.auth > 0;
    Object.assign(a, { contado, sessao, http: l.status });
    if (
      !contado ||
      (!troca && m.disponivel !== true) ||
      !sessao ||
      z.status !== l.status ||
      !limpo(l.banco)
    )
      continue;
    const q = l.banco.consultas;
    if (q.comum || q.runtime || (!troca && !correto && q.parceiro)) {
      a.estado = 'FAIL';
      continue;
    }
    if (troca) {
      if (l.parceiro !== q.parceiro) continue;
      if (
        l.soIdentidade !== true ||
        l.clienteEncerrado !== true ||
        !m.trocada ||
        !m.recomposta ||
        l.parceiro < 1 ||
        q.parceiro < 1
      )
        continue;
    }
    const resposta = correto
      ? z.status === 200 && s.propria && !s.semVinculo && !s.ausente
      : rota === 'lista'
        ? z.status === 200 && s.semVinculo && !s.ausente
        : s.ausente && !s.semVinculo;
    if (!correto && controle !== true) continue;
    if (
      !resposta ||
      l.semComum !== true ||
      m.completo !== true ||
      m.pedidos.length !== 2 ||
      !positivo(m.pid) ||
      (correto &&
        (l.parceiro < 1 ||
          q.parceiro < 1 ||
          m.movimento?.inicio !== true ||
          !positivo(m.movimento.intermediario) ||
          !positivo(m.movimento.atendimentos) ||
          !m.pedidos.some((p) => positivo(p.conexoes))))
    )
      continue;
    a.estado = 'PASS';
  }
  obs.estado = obs.rotas.some((a) => a.estado === 'FAIL')
    ? 'FAIL'
    : obs.rotas.length === 2 && obs.rotas.every((a) => a.estado === 'PASS')
      ? 'PASS'
      : 'INCONCLUSIVO';
  return obs;
}
export function vincular(recibo, identidade, resumo, hashPositivo) {
  const campos = identidade;
  for (const [k, v] of Object.entries({ ...campos, ...resumo })) assert.deepEqual(recibo[k], v);
  assert(
    Number.isFinite(Date.parse(recibo.inicio)) &&
      Date.parse(recibo.fim) >= Date.parse(recibo.inicio),
  );
  if (resumo.modo === 'incorreta') assert(recibo.controleSha256 === hashPositivo && hashPositivo);
}
export async function preparar({ lab, clinicas, contas }, pg) {
  const v = await lab.invite(clinicas.alfa, contas.contador.email, 'contabil');
  const url = new URL('/parceiro/convite', baseLocal);
  url.hash = 't=' + v.token;
  const esperar = (rota) => pg.waitForURL((u) => u.origin === baseLocal && u.pathname === rota);
  const clicar = (name) => pg.getByRole('button', { name, exact: true }).click();
  const parceiro = {conta:contas.contador,clinica:clinicas.alfa,vinculo:v.linkId};
  const passo = (tipo,acao) => lab.entrega.janelas.executar(pg,tipo,{parceiro},acao);
  await passo('abrir',()=>sair(pg,'goto',()=>pg.goto(url.href,{waitUntil:'domcontentloaded'})));
  await pg.getByRole('link', { name: 'Ir para o login' }).waitFor();
  await sair(pg,'clique',async()=>{
    await pg.getByRole('link', { name: 'Ir para o login' }).click();
    await esperar('/login');
  });
  await lab.signIn(pg, contas.contador,parceiro,true);
  await esperar('/parceiro/convite');
  const campo = pg.locator('#partner-totp');
  await passo('inscrever',async()=>{
    await clicar('Configurar autenticador');
    await campo.waitFor();
  });
  const valor = (await pg.locator('p.font-mono').first().textContent()).trim();
  assert(/^[A-Z2-7=\s]{12,}$/i.test(valor));
  if (Date.now() % 30000 > 22000) await pausa(31000 - (Date.now() % 30000));
  await campo.fill(lab.totp(valor));
  await passo('verificar',async()=>{
    await clicar('Confirmar');
    await pg.getByRole('button',{name:'Aceitar convite',exact:true}).waitFor();
  });
  await passo('aceitar',async()=>{
    await clicar('Aceitar convite');
    await pg.getByRole('button',{name:'Continuar',exact:true}).waitFor();
  });
  await sair(pg,'continuar',async()=>{
    await clicar('Continuar');
    await esperar('/parceiro');
  });
  await pg
    .getByRole('link', { name: new RegExp(clinicas.alfa.nome) })
    .first()
    .waitFor();
  await sair(pg,'goto',()=>pg.goto('about:blank'));
  return v.linkId;
}
// A leitura depois de recompor pertence a N-47, sem reusar um arquivo de partida nem registrar outro modo.
export async function retornoDaIdentidade(lab, pg, id, alfa, beta, movimento) {
  const chave = 'c9-recomposta';
  assert.equal(lab.instancias.size, 0);
  assert(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
  const inicio = new Date().toISOString();
  const resumo = { modo: 'correta', disponivel: false, completo: false, pedidos: [] };
  const resultado = {};
  let avaliacao;
  try {
    await lab.ligarRegistro();
    const servidor = await lab.subir(chave, 3100, { contador: 55716 });
    assert.equal(servidor.base, baseLocal);
    assert(positivo(servidor.filho.pid));
    resumo.pid = servidor.filho.pid;
    resumo.disponivel = true;
    for (const [rota, caminho] of [
      ['lista', '/parceiro'],
      ['detalhe', '/parceiro/' + id],
    ]) {
      const antes = servidor.conexoes.length;
      const {
        consultas,
        resultado: resposta,
        banco,
      } = await lab.contarConsultas(chave + '-' + rota, () => lab.pedir(pg, baseLocal + caminho));
      resultado[rota] = resposta;
      if (
        typeof resposta?.corpo === 'string' &&
        estrutura(resposta.corpo, rota, alfa, beta, resposta.status, id).outra
      ) {
        avaliacao = { estado: 'FAIL', isolamento: true };
        break;
      }
      assert(Array.isArray(consultas.app) && Array.isArray(consultas.parceiro));
      resumo.pedidos.push({
        rota,
        status: natural(resposta.status) ? resposta.status : null,
        sessaoEnviada: resposta.sessaoEnviada === true,
        aplicacao: consultas.app.length,
        parceiro: consultas.parceiro.length,
        auth: consultas.auth,
        intermediario: consultas.intermediario,
        semComum: consultas.app.length === 0,
        conexoes: servidor.conexoes.length - antes,
        banco,
      });
    }
    if (!avaliacao) {
      resumo.movimento = movimento(servidor);
      resumo.completo = resumo.pedidos.length === 2;
      avaliacao = avaliar('correta', { resumo, resultado }, alfa, beta, false, id);
    }
  } catch (e) {
    avaliacao = { estado: 'INCONCLUSIVO', classe: e.name === 'TimeoutError' ? 'prazo' : 'medicao' };
  } finally {
    try {
      await lab.derrubarInstancia(chave);
    } finally {
      await lab.desligarRegistro();
    }
  }
  assert.equal(lab.instancias.size, 0);
  return {
    inicio,
    fim: new Date().toISOString(),
    pid: resumo.pid,
    pedidos: resumo.pedidos,
    movimento: resumo.movimento,
    ...avaliacao,
  };
}
export function fecharIdentidade(troca, retorno, positivoInicial) {
  if (troca.estado === 'FAIL' || retorno?.estado === 'FAIL') return 'FAIL';
  if (
    positivoInicial !== true ||
    troca.estado !== 'PASS' ||
    troca.trocada !== true ||
    troca.recomposta !== true ||
    retorno?.estado !== 'PASS' ||
    !positivo(troca.pid) ||
    !positivo(retorno.pid) ||
    troca.pid === retorno.pid ||
    !retorno.movimento?.inicio ||
    retorno.rotas?.length !== 2 ||
    retorno.rotas[0]?.rota !== 'lista' ||
    retorno.rotas[1]?.rota !== 'detalhe' ||
    !retorno.rotas.every((r) => r.estado === 'PASS' && r.sessao && r.propria && r.http === 200)
  )
    return 'INCONCLUSIVO';
  return 'PASS';
}

export async function observar(ctx) {
  const { lab, pool, clinicas } = ctx;
  const identidade = conferir(ctx);
  const salvar = (nome, v) =>
    writeFileSync(
      join(pasta, nome + '.json'),
      JSON.stringify({ ...identidade, ...v }, null, 2) + '\n',
      { flag: 'wx' },
    );
  assert.deepEqual(pool.configuracoes, modos);
  const pg = await lab.person('contador');
  pg.setDefaultTimeout(25000);
  pg.setDefaultNavigationTimeout(45000);
  try {
    const id = await preparar(ctx, pg);
    let controle = false;
    for (const modo of [...modos, 'identidade-trocada']) {
      const troca = modo === 'identidade-trocada';
      const inicio = new Date().toISOString();
      let obs;
      try {
        const dados = troca ? await pool.identidadeTrocada(pg, id) : await pool.medir(modo, pg, id);
        obs = avaliar(modo, dados, clinicas.alfa.nome, clinicas.beta.nome, controle, id);
        const arquivo = join(ctx.out, troca ? 'identidade-trocada.json' : 'pool-' + modo + '.json');
        vincular(
          ler(arquivo),
          identidade,
          dados.resumo,
          modo === 'incorreta' ? soma(join(pasta, 'qa-correta.json')) : null,
        );
        obs.recibo = soma(arquivo);
        if (troca && !obs.isolamento && obs.trocada && obs.recomposta) {
          assert.deepEqual(conferir(ctx), identidade);
          const leitor = join(config.laboratorio, 'partida.mjs');
          assert.equal(soma(leitor), ler(join(config.laboratorio, 'indice.json'))['partida.mjs']);
          const { movimento } = await import(pathToFileURL(leitor));
          const retorno = await retornoDaIdentidade(
            lab,
            pg,
            id,
            clinicas.alfa.nome,
            clinicas.beta.nome,
            movimento,
          );
          if (retorno.isolamento) obs.isolamento = true;
          obs.estadoDuranteTroca = obs.estado;
          obs.estado = fecharIdentidade(obs, retorno, controle);
          salvar('qa-retorno', {
            ...retorno,
            controleDe: 'identidade-trocada',
            trocaSha256: obs.recibo,
            controleSha256: soma(join(pasta, 'qa-correta.json')),
          });
          obs.retornoSha256 = soma(join(pasta, 'qa-retorno.json'));
        } else if (troca && obs.estado === 'PASS') obs.estado = 'INCONCLUSIVO';
      } catch (e) {
        if (obs?.estado === 'FAIL') obs.vinculoPendente = true;
        else
          obs = {
            modo,
            estado: 'INCONCLUSIVO',
            classe:
              e.name === 'TimeoutError'
                ? 'prazo'
                : e.name === 'AssertionError'
                  ? 'vinculo'
                  : 'medicao',
          };
        if (e.name === 'AssertionError') {
          salvar('qa-' + modo, { inicio, fim: new Date().toISOString(), ...obs });
          throw Error('vínculo C9');
        }
      }
      assert.deepEqual(conferir(ctx), identidade);
      salvar('qa-' + modo, { inicio, fim: new Date().toISOString(), ...obs });
      if (obs.isolamento) throw Error('isolamento');
      if (modo === 'correta') controle = obs.estado === 'PASS';
    }
    for(const modo of [...modos,'identidade-trocada','retorno'])
      assert.equal(ler(join(pasta,'qa-'+modo+'.json')).estado,'PASS');
    await ctx.depois(pg,id);
  } finally {
    fecharPagina(pg);
    await pg.context().close();
  }
}
