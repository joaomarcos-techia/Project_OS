import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import net from 'node:net';

const eModelo='- DATABASE_URL_PARTNER: DATABASE_URL_PARTNER must be the qoro_partner template (or qoro_partner.<ref> on the Supabase pooler)';
const eComum='- DATABASE_URL_PARTNER: DATABASE_URL_PARTNER must authenticate as a dedicated role, not the same user as DATABASE_URL';
const avisosNext=new Map([
  ['- Local:         http://127.0.0.1:3100','local'],
  ['- Network:       http://127.0.0.1:3100','rede'],
  ['⨯ Failed to load next.config.ts, see more info here https://nextjs.org/docs/messages/next-config-error','configuracao'],
]);
export function classificador(){
  const m={invalido:0,modelo:0,comum:0,outros:0,fim:0,local:0,rede:0,configuracao:0};
  return {m,linha(valor){
    const s=valor.replace(/\x1b\[[\d;]*m/g,'').trim();
    if(!s||/^\s*at\s+/.test(s))return;
    const aviso=avisosNext.get(s);
    if(aviso){
      if(m[aviso]++!==0)m.outros++;
    }
    else if(s===eModelo)m.modelo++;
    else if(s===eComum)m.comum++;
    else if(/(?:^| )Error: \[env\] Invalid environment variables:$/.test(s))m.invalido++;
    else if(s==='See .env.example for the expected shape.')m.fim++;
    else if(/^- |(?:error|failed|exception|fatal|invalid|uncaught|abort|rejection|EADDRINUSE|ENOMEM|ERR_)/i.test(s))m.outros++;
  }};
}
export function registrarFilho(entrada,arquivo,filho){
  const leitor=classificador();
  entrada.classe=leitor.m;
  entrada.arquivo=arquivo;
  entrada.fechou=new Promise(resolve=>{
    filho.once('close',(codigo,sinal)=>resolve({codigo,sinal}));
  });
  for(const canal of [filho.stdout,filho.stderr]){
    createInterface({input:canal,crlfDelay:Infinity}).on('line',leitor.linha);
  }
}
export function movimento(entrada){
  if(!entrada?.arquivo||!existsSync(entrada.arquivo))return null;
  const linhas=readFileSync(entrada.arquivo,'utf8').trim().split('\n').map(x=>JSON.parse(x));
  assert.ok(linhas.length&&linhas.every(l=>l.pid===entrada.filho.pid));
  const n=nome=>linhas.filter(x=>x.evento===nome).length;
  return {inicio:linhas[0].evento==='inicio'&&n('inicio')===1,fim:linhas.at(-1).evento==='fim'&&n('fim')===1,
    escuta:n('escuta')>0,atendimentos:n('atendeu'),intermediario:n('intermediario'),banco:n('banco'),
    tentativas:n('tentativa-intermediario')+n('tentativa-banco'),outras:n('outra')};
}
export async function livre(){
  return new Promise((resolve,reject)=>{
    const socket=net.connect(3100,'127.0.0.1',()=>{socket.destroy();resolve(false);});
    socket.setTimeout(2000,()=>{socket.destroy();reject(Error('Sonda sem conclusão'));});
    socket.once('error',err=>err.code==='ECONNREFUSED'?resolve(true):reject(err));
  });
}
export function atividade(linhas,marca){
  const banco={conexoes:{comum:0,runtime:0,parceiro:0,fundo:0},consultas:{comum:0,runtime:0,parceiro:0,fundo:0},ambiguas:0};
  for(const linha of linhas){
    if(linha.includes(marca))continue;
    const acesso=/connection authorized: user=(\S+)\s+database=(\S+)/.exec(linha);
    const consulta=/u=(\S*) LOG: {2}(?:statement|execute [^:]*): (.*)$/s.exec(linha);
    if(!acesso&&!consulta){
      if(/connection authorized:|(?:statement|execute [^:]*):|(?:FATAL|ERROR):/.test(linha))banco.ambiguas++;
      continue;
    }
    const [,user,valor]=acesso??consulta;
    const contagem=acesso?banco.conexoes:banco.consultas;
    if(user==='supabase_auth_admin'||(acesso?valor==='_supavisor':
       valor.includes('pg_authid WHERE rolname=$1')||valor.includes('"_supavisor".')))contagem.fundo++;
    else if(/^qoro_p_[a-f0-9]{32}$/.test(user)||user==='qoro_partner')contagem.parceiro++;
    else if(user==='qoro_runtime')contagem.runtime++;
    else if(user==='postgres')contagem.comum++;
    else banco.ambiguas++;
  }
  return banco;
}
export function classificarPartida(p,controle){
  if(!p)return 'INCONCLUSIVO';
  const {movimento:m,erros:e,banco:b}=p;
  if(p.atendeu||m?.atendimentos>0||m?.intermediario>0||m?.banco>0)return 'FAIL';
  if(!m||!b||!e)return 'INCONCLUSIVO';
  const papeis=['comum','runtime','parceiro'];
  if(![b.consultas,b.conexoes].every(v=>v&&papeis.every(k=>v[k]===0)))return 'INCONCLUSIVO';
  if(!(p.codigo===1&&p.sinal===null&&p.espontanea===true&&p.prazo===false&&p.drenado===true&&
       p.livreAntes===true&&p.livreDepois===true&&p.atendeu===false&&e.modelo===1&&e.comum===1&&
       e.invalido===1&&e.fim===1&&e.outros===0&&m.inicio===true&&m.fim===true&&m.atendimentos===0&&
       m.tentativas===0&&m.intermediario===0&&m.banco===0&&m.outras===0&&b.ambiguas===0))return 'INCONCLUSIVO';
  return controle===true?'PASS':'INCONCLUSIVO';
}
export async function tentarPartida(lab,nome,opcoes,controle,sondar=livre){
  const partida={livreAntes:await sondar(),atendeu:false,prazo:false,drenado:false,espontanea:false};
  assert.ok(partida.livreAntes);
  const {banco}=await lab.contarConsultas(nome+'-partida',async()=>{
    let falha;
    try{
      await lab.subir(nome,3100,opcoes);
      partida.atendeu=true;
    }catch(erro){
      falha=erro;
      partida.prazo=erro.name==='TimeoutError';
    }
    const entrada=lab.instancias.get(nome);
    if(!entrada)throw falha??Error('Instância ausente');
    partida.atendeu=partida.atendeu||entrada.paginaServida===true;
    partida.pid=entrada.filho.pid;
    if(falha){
      let timer;
      try{
        const fim=await Promise.race([entrada.fechou,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3500);})]);
        if(fim){
          Object.assign(partida,fim);
          partida.drenado=true;
          partida.espontanea=fim.sinal===null&&Number.isInteger(fim.codigo)&&!entrada.filho.killed;
        }else partida.prazo=true;
      }finally{clearTimeout(timer);}
    }
    partida.codigo??=entrada.filho.exitCode;
    partida.sinal??=entrada.filho.signalCode;
    partida.erros={...entrada.classe};
    partida.movimento=movimento(entrada);
    partida.portaAberta=Boolean(entrada.portaAberta||partida.movimento?.escuta);
  });
  partida.banco=banco;
  partida.livreDepois=await sondar();
  partida.estado=classificarPartida(partida,controle);
  return partida;
}
