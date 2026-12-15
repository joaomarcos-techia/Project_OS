import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { janelasPost } from './janelas-post.mjs';
import { acompanharLeitor } from './leitor.mjs';

const uuid = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const recusas = new Set(['cancelada', 'paralela', 'erro', 'ambigua']);

function alvo(u,origem) {
  if (u.port==='55713') return 'proxy';
  if (u.origin!==origem) return 'externo';
  let rota;
  try { rota=decodeURIComponent(u.pathname); } catch { return 'outra'; }
  return new Map([['/login','login'],['/dashboard','painel'],['/financeiro','financeiro'],
    ['/parceiro/convite','convite'],['/documentação','docs'],['/documentação/agenda','guia'],
    ['/configuracoes/assinatura','assinatura']]).get(rota)??'outra';
}

function motivo(t) {
  // O verificador cruza a janela e a tabela de ações antes de validar o POST.
  if (t.metodo === 'POST') return 'post-pendente';
  if (t.dispensado) return 'auxiliar-saida';
  if (t.falha !== 'abortado') return 'falha';
  if (t.vinculo !== 'unico') return t.vinculo;
  if (t.cabecalho !== 200) return 'status';
  if (t.servidor !== 'fim') return 'servidor';
  if (t.leitura !== 'fim') return recusas.has(t.leitura) ? t.leitura : 'sem-leitura';
  if (t.bytes === 0) return 'vazia';
  return t.metodo === 'GET' && t.auxiliar ? 'get-completo' : 'fora-escopo';
}

// Os identificadores existem só nesta execução. A associação é feita pelo
// objeto Request e pela resposta do próprio servidor, nunca por URL ou tempo.
export function entregas(origem, opcoes={tabela:[]}) {
  const inicioItem = performance.now();
  const agora = () => Math.floor(performance.now()-inicioItem);
  const paginas = new WeakMap(), perfis = new WeakMap();
  const posts = [], abortados = new WeakSet(), montagens = new WeakMap();
  const tabela = new Map(opcoes.tabela.map(x=>[x.id,x.operacao]));
  const acao = id => !id || id==='ausente' ? 'ausente' : tabela.has(id) ? id : 'desconhecida';
  const janelas = janelasPost({...opcoes,origem,agora,pagina:p=>paginas.get(p)});
  const financeiroId = opcoes.tabela.find(t=>t.operacao==='financeiro')?.id;
  let portaProibida=0;
  function abortar(route) {
    abortados.add(route.request());
    return route.abort();
  }
  function terminou(req) {
    const p=pedidos.get(req);
    if (p) p.terminou=true;
  }
  const pedidos = new WeakMap(), documentos = new WeakMap();
  const chaves = new Map(), falhas = [];
  let instancia = 0, ordinal = 0, financeiro;
  function obter(id) {
    if (!uuid(id)) return;
    if (!chaves.has(id)) chaves.set(id, { indice: chaves.size + 1 });
    return chaves.get(id);
  }
  function ligar(filho) {
    const numero = ++instancia;
    filho.on('message', m => {
      if (m?.tipo !== 'entrega-local') return;
      const v = obter(m.id);
      if (!v) return;
      if (m.estado === 'inicio') {
        if (v.instancia) v.repetido = true;
        v.instancia = numero;
        v.metodo = m.metodo;
        v.acao = acao(m.acao);
        v.servidor = 'inicio';
      } else if (v.servidor === 'inicio' && v.instancia === numero && v.metodo === m.metodo &&
                 ['fim', 'corte'].includes(m.estado) && Number.isInteger(m.status)) {
        if (v.acao!==acao(m.acao)) v.divergente=true;
        v.servidor = m.estado;
        v.statusServidor = m.status;
      } else v.repetido = true;
    });
  }
  async function instalar(page,perfil) {
    perfis.set(page,perfil);
    const shell = url => ['painel','docs','guia','financeiro','assinatura'].includes(alvo(new URL(url),origem));
    page.on('framenavigated', frame => {
      if (frame!==page.mainFrame()) return;
      if (!shell(frame.url())) montagens.delete(page);
      else if (!montagens.has(page)) montagens.set(page,agora());
    });
    const canal = '__qa' + randomUUID().replaceAll('-', '');
    await page.exposeBinding(canal, (fonte, m) => {
      if (fonte.page !== page || fonte.frame !== page.mainFrame() || !uuid(m?.documento)) return;
      if (m.estado === 'documento') {
        documentos.set(page, m.documento);
        return;
      }
      const v = obter(m.id);
      if (!v) return;
      if (m.estado === 'inicio') {
        if (v.leitor) v.repetido = true;
        v.leitor = page;
        v.documento = m.documento;
        v.statusLeitor = m.status;
        v.leitura = 'inicio';
      } else if (v.leitor !== page || v.documento !== m.documento || v.statusLeitor !== m.status) {
        v.divergente = true;
      } else if (recusas.has(m.estado)) {
        // Um cancelamento ganha até de um done anterior.
        if (m.estado==='cancelada') v.canceladaMs ??= agora();
        if (recusas.has(v.leitura)) v.divergente=true;
        v.leitura = m.estado;
      } else if (m.estado === 'fim' && v.leitura === 'inicio' && Number.isSafeInteger(m.bytes) && m.bytes >= 0) {
        v.leitura = 'fim';
        v.bytes = m.bytes;
      } else v.divergente = true;
    });
    await page.addInitScript(acompanharLeitor, { origem, canal });
  }
  function inicio(req, page, pagina, documento, faseInicio, inicioMs) {
    if (pedidos.has(req)) {
      pedidos.get(req).repetido = true;
      return;
    }
    const p = { pedido: ++ordinal, page, pagina, documento, instancia, ms:agora(),
      identidade: documentos.get(page), inicio: performance.now(), faseInicio, inicioMs };
    pedidos.set(req,p);
    const u = new URL(req.url());
    if (u.port==='55713') portaProibida++;
    if (req.isNavigationRequest() && req.frame()===page.mainFrame()) montagens.delete(page);
    if (req.method()==='POST') {
      p.janela=janelas.numero(page);
      p.acao=acao(req.headers()['next-action']);
      p.operacao=tabela.get(p.acao) ?? 'desconhecida';
      p.alvo=alvo(u,origem);
      p.shell=false;
      p.shellMs=0;
      if (p.operacao==='handoff') {
        try {
          p.shell=['painel','docs','guia','financeiro','assinatura'].includes(alvo(new URL(page.url()),origem));
          if (p.shell && !montagens.has(page)) montagens.set(page,p.ms);
          if (p.shell) p.shellMs=Math.min(inicioMs,p.ms-montagens.get(page));
        } catch { /* sem documento de shell observado */ }
      }
      p.docs=false;
      if (p.operacao==='docs') {
        try {
          const args=JSON.parse(req.postDataBuffer().toString());
          p.docs=Array.isArray(args) && args.length===1 && args[0]?.action==='docs_visited' &&
            Object.keys(args[0]).length===1;
        } catch { /* corpo não reconhecido */ }
      }
      posts.push(req);
    }
  }
  function resposta(r) {
    const req = r.request(), p = pedidos.get(req);
    if (p) p.status = r.status();
    const v = obter(r.headers()['x-qa-pedido']);
    if (!v) return;
    if (!p || p.v || v.req) v.repetido = true;
    if (p?.v) p.v.repetido = true;
    if (!p) return;
    v.req = req;
    p.v = v;
    if (new URL(r.url()).origin !== origem || req.redirectedFrom() || req.isNavigationRequest() ||
        req.frame() !== p.page.mainFrame()) v.divergente = true;
  }
  function falhou(req, rota, documentoFalha, faseFalha, navegacaoMs) {
    const p = pedidos.get(req);
    if (p?.falhou) p.repetido = true;
    if (p) { p.falhou = true; p.falhaMs=agora(); }
    const ms = p ? performance.now() - p.inicio : null;
    falhas.push({ req, p, rota, documentoFalha, faseFalha, navegacaoMs, faixa: ms === null ? 'ausente' : ms < 100 ? 'curta' : ms < 1000 ? 'media' : 'longa' });
  }
  function vincular(req,p,v,metodo,cabecalho) {
    let vinculo = 'ausente';
    if (v?.repetido || p?.repetido) vinculo = 'repetido';
    else if (v?.divergente || (v && (req.resourceType() !== 'fetch' || v.req !== req || v.instancia !== p.instancia || v.metodo !== metodo ||
      (v.statusServidor !== undefined && v.statusServidor !== cabecalho) ||
      (v.leitor && (v.leitor !== p.page || v.documento !== p.identidade || v.statusLeitor !== cabecalho))))) {
      vinculo = 'divergente';
    } else if (v && p.identidade && p.documento && p.instancia && v.instancia)
      vinculo = v.leitor ? 'unico' : metodo==='POST' ? 'sem-leitor' : 'ausente';
    return vinculo;
  }
  function resumir(e, i) {
    const { req, p, faixa, rota, documentoFalha, faseFalha, navegacaoMs } = falhas[i];
    const v = p?.v;
    const vinculo=vincular(req,p,v,e.metodo,e.cabecalho);
    const recurso = req.resourceType();
    const t = { ...e, ordem: i + 1, pedido: p?.pedido ?? 0, correlacao: v?.indice ?? 0, pagina: p?.pagina ?? 0,
      documento: p?.documento ?? 0, instancia: p?.instancia ?? 0, faixa, rota,
      documentoFalha, faseInicio: p?.faseInicio ?? 'inicio', faseFalha, inicioMs: p?.inicioMs ?? 0, navegacaoMs,
      recurso: ['fetch', 'xhr', 'document', 'script', 'stylesheet'].includes(recurso) ? recurso : 'outro',
      vinculo, servidor: v?.servidor ?? 'ausente', leitura: v?.leitura ?? 'ausente', bytes: v?.bytes ?? 0,
      statusServidor: v?.statusServidor ?? null, statusLeitor: v?.statusLeitor ?? null,
      efeito: financeiro === req && vinculo === 'unico' && e.cabecalho === 200 ? 'financeiro-unico' : 'sem-prova' };
    t.entrega = vinculo === 'unico' && t.servidor === 'fim' && t.leitura === 'fim' && t.bytes > 0;
    t.motivo = motivo(t);
    t.comprovado = t.motivo === 'get-completo';
    return t;
  }
  function inventario(transporte) {
    const lista=posts.map(req=>{
      const p=pedidos.get(req), v=p.v;
      const t=transporte.find(x=>x.pedido===p.pedido);
      const h=p.status??null;
      const tipo=req.resourceType();
      return {pedido:p.pedido,correlacao:v?.indice??0,pagina:p.pagina,documento:p.documento,
        instancia:p.instancia,perfil:perfis.get(p.page)??'outra',faseInicio:p.faseInicio,
        acaoNavegador:p.acao,acaoServidor:v?.acao??'ausente',operacao:p.operacao,alvo:p.alvo,docs:p.docs,shell:p.shell,shellMs:p.shellMs,
        janela:p.janela,ms:p.ms,inicioMs:p.inicioMs,falhaMs:p.falhaMs??null,canceladaMs:v?.canceladaMs??null,
        cabecalho:h,falha:t?.falha??'nenhuma',abortadoLab:abortados.has(req),terminou:!!p.terminou,
        vinculo:vincular(req,p,v,'POST',h),servidor:v?.servidor??'ausente',leitura:v?.leitura??'ausente',
        statusServidor:v?.statusServidor??null,statusLeitor:v?.statusLeitor??null,bytes:v?.bytes??0,
        recurso:['fetch','xhr','document','script','stylesheet'].includes(tipo)?tipo:'outro'};
    });
    return {posts:lista,janelas:janelas.janelas,saidas:janelas.saidas,portaProibida};
  }
  function fechar(eventos) {
    assert.equal(eventos.length, falhas.length);
    return eventos.map(resumir);
  }
  // Nem todo corte se torna requestfailed. Não inventar um pedido do
  // navegador nem somar duas vezes uma falha já correlacionada.
  function sinaisSemEvento() {
    let cortesSemEvento = 0, leiturasSemEvento = 0;
    for (const v of chaves.values()) {
      if (v.req && pedidos.get(v.req)?.falhou) continue;
      if (v.servidor === 'corte') cortesSemEvento++;
      if (v.leitura === 'cancelada' || v.leitura === 'erro') leiturasSemEvento++;
    }
    return { cortesSemEvento, leiturasSemEvento };
  }
  // O observador de origem já compara o banco antes, depois e após as
  // repetições. Só a operação original da página A pode usar essa prova.
  function acompanharFinanceiro(page, marcador) {
    const candidatos = [];
    function registrar(req) {
      if (financeiroId && req.method() === 'POST' && req.headers()['next-action']===financeiroId &&
          req.url() === origem + '/financeiro?novo=1') candidatos.push(req);
    }
    page.on('request', registrar);
    let pedido, chamadas = 0;
    return {
      vincular(chave, original) {
        chamadas++;
        const req = candidatos[0];
        if (candidatos.length !== 1 || req!==original || !chave || !marcador) return;
        const corpo = req.postDataBuffer();
        if (corpo?.includes(chave) && corpo.includes(marcador)) pedido = req;
      },
      concluir(d) {
        page.off('request', registrar);
        if (pedido && chamadas === 1 && candidatos.length === 1 && [200,303].includes(d.httpControle) &&
            d.efeitoUnico === true && d.mesma === true && d.semEfeito === true &&
            [d.estado, d.origem, d.controle, d.duplicidade].every(x => x === 'PASS')) financeiro = pedido;
      },
    };
  }
  function provaFinanceira() {
    const p = pedidos.get(financeiro);
    if (!p?.v || p.repetido || p.v.repetido || p.v.req !== financeiro) return null;
    return { pedido: p.pedido, correlacao: p.v.indice, instancia: p.instancia, pagina: p.pagina, documento: p.documento };
  }
  return { ligar, instalar, inicio, resposta, falhou, fechar, acompanharFinanceiro, provaFinanceira, sinaisSemEvento,
    terminou, inventario, janelas, abortar, financeiroId, pagina:(page,n)=>paginas.set(page,n) };
}
