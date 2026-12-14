import { cancelamento } from './observacoes.mjs';

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { janelaValida } from './jornadas/regras.mjs';
import { P, escopo } from './jornadas/provas.mjs';

const raiz = new URL('./', import.meta.url);
const grupos = new Map([
  ['bloco-05', 'novas'],
  ['bloco-09', 'limpeza'],
  ['bloco-12', 'livres'],
  ['bloco-15', 'vinculos'],
  ['bloco-14', 'ligada'],
]);
const tipos = ['respostas5xx', 'errosDePagina', 'pedidosFalhos'];
const alvo = 'S2-07';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const versao = JSON.parse(readFileSync(new URL('jornadas/liberacao.json', raiz), 'utf8')).build;
function exigir(ok) {
  if (!ok) throw Error('Prova incompleta ou divergente. Suspender o aceite do bloco.');
}
function linhas(bytes, esperado) {
  if (bytes === null && esperado === undefined) return [];
  exigir(
    Buffer.isBuffer(bytes) && sha256(bytes) === esperado && bytes.length > 0 && bytes.at(-1) === 10,
  );
  const texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return texto
    .slice(0, -1)
    .split('\n')
    .map((l) => JSON.parse(l));
}
const cinco = (n) => Number.isInteger(n) && n >= 500 && n < 600;
const data = (x) =>
  typeof x === 'string' && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
function provocado(e, janela) {
  return (
    e.origem === 'servicos' &&
    e.caso === alvo &&
    e.metodo === 'POST' &&
    e.caminho === '/auth/v1/admin/users' &&
    e.status === 502 &&
    janelaValida(janela, 'criar') &&
    Date.parse(e.hora) >= Date.parse(janela.inicio) &&
    Date.parse(e.hora) <= Date.parse(janela.fim)
  );
}

export function impedimentos(bloco, { recibo, fim, ocorrencias, proxy, janela }) {
  exigir(
    grupos.has(bloco) &&
      fim?.closed === true &&
      fim.status === 'PROCESSO ENCERRADO COM SAÍDA 0. ACEITE RESERVADO À QA' &&
      fim.anexos &&
      typeof fim.anexos === 'object' &&
      !Array.isArray(fim.anexos),
  );
  exigir(
    recibo?.codigo?.sha === P &&
      recibo.codigo.buildId === versao &&
      recibo.codigo.alteracoesForaDoCommit === 0 &&
      data(recibo.inicio) &&
      data(recibo.fim) &&
      recibo.inicio <= recibo.fim,
  );
  const casos = new Set(escopo.grupos[grupos.get(bloco)]);
  if (bloco === 'bloco-05' || bloco === 'bloco-12') casos.add('P01');
  const veto = new Set();
  const incidentes = {};
  const transporte = {};
  const ficha = k => transporte[k] ??= {
    pedidos:[], auxiliar:0, pendentes:0, respostas5xx:0, errosDePagina:0, detalhes:[]
  };
  function registrar(e, tipo) {
    for (const k of casos.has(e.caso) ? [e.caso] : casos) {
      if (k === 'P01') continue;
      const c = ficha(k);
      c[tipo]++;
      const classe = tipo === 'errosDePagina' ? e.classe : null;
      const existente = c.detalhes.find(x=>x.classe===classe && x.status===e.status && x.caminho===e.caminho);
      if (existente) existente.total++;
      else c.detalhes.push({classe, status:e.status, caminho:e.caminho, total:1});
    }
  }
  let pendentesDeRevisao = 0;
  function marcar(e,tipo) {
    for (const k of casos.has(e.caso) ? [e.caso] : [...casos]) (incidentes[k] ??= []).push(tipo);
  }
  function impedir(e) {
    if (casos.has(e.caso)) veto.add(e.caso);
    else for (const id of casos) veto.add(id);
  }
  const pagina = linhas(ocorrencias, fim.anexos['ocorrencias.ndjson']);
  const ponte = linhas(proxy, fim.anexos['proxy-5xx.ndjson']);
  for (const tipo of tipos) exigir(pagina.filter((e) => e?.tipo === tipo).length === recibo[tipo]);
  for (const e of pagina) {
    exigir(
      tipos.includes(e?.tipo) && data(e.hora) && e.hora >= recibo.inicio && e.hora <= recibo.fim,
    );
    exigir(e.tipo === 'respostas5xx' ? cinco(e.status) : e.status === null);
    if (e.tipo === 'pedidosFalhos') {
      const grupo = cancelamento(e);
      for (const k of casos.has(e.caso) ? [e.caso] : casos) {
        if (k === 'P01') continue;
        const c = ficha(k);
        c[grupo ?? 'pendentes']++;
        const {falha, metodo, caminho, cabecalho, saindo} = e;
        c.pedidos.push({falha, metodo, caminho, cabecalho, saindo, dispensado:grupo === 'auxiliar'});
      }
      if (!grupo) {
        pendentesDeRevisao++;
        marcar(e, e.falha === 'conexao' ? 'conexao' : e.falha === 'tempo' ? 'tempo' :
          e.falha === 'abortado' ? 'aborto-sem-prova' : 'pedido-interrompido');
      }
    } else {
      registrar(e, e.tipo);
      marcar(e, e.tipo === 'respostas5xx' ? '5xx' : 'erro-pagina');
      impedir(e);
    }
  }
  const previstos = ponte.filter((e) => bloco === 'bloco-09' && provocado(e, janela));
  for (const e of ponte) {
    exigir(cinco(e?.status) && data(e.hora));
    if (previstos.length !== 1 || e !== previstos[0]) { registrar(e,'respostas5xx'); impedir(e); marcar(e,'5xx'); }
  }
  if (bloco === 'bloco-09' && previstos.length !== 1) veto.add(alvo);
  return {
    incidentes,
    semAceite: [...veto],
    previstos: previstos.length === 1 ? 1 : 0,
    pendentesDeRevisao, transporte,
  };
}
