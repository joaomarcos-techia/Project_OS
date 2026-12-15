
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const modos = ['sessao', 'calibrar', 'fatores', 'bloqueio', 'criar'];
const arquivo = 'janela.json';
const ativa = new Set();
const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resumir=(id,conta)=>createHash('sha256').update(id+'-'+conta).digest('hex');

export function isolada(modo,sinais,alvo) {
  switch (modo) {
    case 'calibrar': return sinais.length>=2 && sinais.every(s=>s==='user_ok');
    case 'fatores': return alvo>=2 && sinais.length===alvo &&
      sinais.at(-1)==='leitura_interrompida' && sinais.slice(0,-1).every(s=>s==='user_ok');
    case 'bloqueio': return sinais.filter(s=>s==='escrita_interrompida').length===1;
    case 'criar': return sinais.filter(s=>s==='criada_resposta_perdida').length===1 &&
      !sinais.includes('criacao_recusada') && !sinais.includes('segunda_criacao');
    default: return false;
  }
}

export function publicado(line) {
  let r;
  try {
    r = JSON.parse(line);
  } catch (err) {
    if (err instanceof SyntaxError) return null;
    throw err;
  }
  if (!r || typeof r.ts !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.ts)) return null;
  const metric = r.kind === 'metric' && r.event === 'auth.partner.denied' && r.motivo === 'sessao_encerrada';
  const pending = r.kind === 'log' && r.level === 'error' && r.event === 'identity.partner_block.pending';
  if (!metric && !pending) return null;
  const common = {ts:r.ts, event:r.event};
  return metric
    ? {...common, motivo:r.motivo, camposExtras:Object.keys(r).some(k=>!['ts','event','kind','motivo'].includes(k))}
    : common;
}
export function capturar(filho,out) {
  for (const channel of ['stdout','stderr']) {
    const input = createInterface({input:filho[channel], crlfDelay:Infinity});
    input.on('line', (line)=>{
      const entry=publicado(line);
      if (entry) appendFileSync(join(out,'servidor-v2.ndjson'), JSON.stringify({channel,...entry})+'\n');
    });
  }
}
function linhas(f) {
  return existsSync(f) ? readFileSync(f,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)) : [];
}
export function abrir(dir, out) {
  const eventos=join(out,'servidor-v2.ndjson');
  const marcas=join(dir,'sinais.ndjson');
  const arquivoLocal=join(dir,arquivo);
  function definir(valor) {
    writeFileSync(arquivoLocal+'.novo',JSON.stringify(valor),{flag:'wx'});
    renameSync(arquivoLocal+'.novo',arquivoLocal);
  }
  let calibracao;
  return async function janela(modo,acao,conta) {
    assert.ok(modos.includes(modo) && typeof acao==='function' && !ativa.has(dir),'janela inválida ou ocupada');
    if(modo==='bloqueio') assert.ok(typeof conta==='string' && /^[\da-f-]{36}$/.test(conta),'informe o alvo sintético');
    if(modo==='fatores') assert.ok(calibracao>=2,'calibrar primeiro com o mesmo GET em AAL1 e TOTP verificado');
    const alvo=modo==='fatores'?calibracao:0;
    const inicio=Date.now(), id=randomUUID();
    const n=linhas(eventos).length;
    ativa.add(dir);
    let resultado,concluiu=false,registro;
    try {
      definir({id,modo,alvo,inicio,destino:modo==='bloqueio'?resumir(id,conta):undefined});
      resultado=await acao();
      await espera(200);
      concluiu=true;
    } finally {
      definir(null);
      ativa.delete(dir);
      const sinais=linhas(marcas).filter(x=>x.id===id).map(x=>x.sinal);
      const log=linhas(eventos).slice(n).filter(x=>Date.parse(x.ts)>=inicio);
      const completa=concluiu && Date.now()-inicio<90000;
      registro={modo,inicio:new Date(inicio).toISOString(),fim:new Date().toISOString(),alvo,sinais,log,
        completa,estimulo:modo==='sessao'?null:completa && isolada(modo,sinais,alvo)};
      appendFileSync(join(out,'janelas-v2.ndjson'),JSON.stringify(registro)+'\n');
      calibracao=modo==='calibrar' && registro.estimulo?sinais.length:0;
    }
    return {resultado,registro};
  };
}

export function controle(dir) {
  let id, chamadas=0, sucessos=0, usada=false;
  const f=join(dir,arquivo);
  return function decidir(method,route) {
    if(!existsSync(f)) return {};
    const v=JSON.parse(readFileSync(f,'utf8'));
    if(!v || !modos.includes(v.modo) || !/^[a-f0-9-]{36}$/.test(v.id) || Date.now()-v.inicio>90000) return {};
    if(id!==v.id){id=v.id;chamadas=0;sucessos=0;usada=false;}
    const nota=sinal=>appendFileSync(join(dir,'sinais.ndjson'),JSON.stringify({id:v.id,sinal})+'\n');
    if(method==='GET' && route==='/user'){
      chamadas++;
      if(v.modo==='fatores' && !usada && v.alvo>=2 && chamadas===v.alvo && sucessos===chamadas-1){
        usada=true;
        nota('leitura_interrompida');
        return {falha:500};
      }
      return {recebida(status){
        if(status===200 && v.id===id) sucessos++;
        nota(status===200?'user_ok':'user_erro');
        return false;
      }};
    }
    if(v.modo==='bloqueio' && method==='PUT' && /^\/admin\/users\/[0-9a-f-]{36}$/.test(route)
      && resumir(v.id,route.split('/').at(-1))===v.destino){
      nota('escrita_interrompida');
      return {falha:503};
    }
    if(v.modo==='criar' && method==='POST' && route==='/admin/users'){
      if(usada){nota('segunda_criacao');return {};}
      usada=true;
      return {recebida(status){
        const ok=status===200 || status===201;
        nota(ok?'criada_resposta_perdida':'criacao_recusada');
        return ok;
      }};
    }
    if(['calibrar','fatores'].includes(v.modo)) nota('outra_operacao');
    return {};
  };
}
