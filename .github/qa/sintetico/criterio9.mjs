// Coleta de C9 em processo separado. Os pedidos usam unicamente o contexto de QA e as duas rotas do parceiro.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {origem} from './origem-local.mjs';
import {movimento,tentarPartida} from './partida.mjs';

const modos=Object.freeze({
  correta:{contador:55716}, ausente:{parceiro:'ausente'}, vazia:{parceiro:''},
  incorreta:{parceiro:'postgres://postgres.c9local@127.0.0.1:55714/postgres'},
});
export const configuracoes=Object.freeze(Object.keys(modos));
const agora=()=>new Date().toISOString();
export function medidor(lab,gravar,positivo,sondar){
  let ocupado=false;
  const realizadas=new Set();
  return async function medir(modo,pagina,linkId){
    assert.ok(Object.hasOwn(modos,modo) && !ocupado && !realizadas.has(modo));
    assert.ok(pagina && typeof pagina.context==='function' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(linkId));
    ocupado=true;
    const chave='c9-'+modo;
    const resumo={modo,inicio:agora(),disponivel:false,recusaModelo:false,partidaRecusada:false,pedidos:[],completo:false};
    const resultado={};
    try{
      const atual=[...lab.instancias.keys()];
      assert.ok(atual.length<=1 && (!atual.length || atual[0]==='combinada'));
      if(atual.length)await lab.derrubarInstancia(atual[0]);
      try{
        await lab.ligarRegistro();
        if(modo==='incorreta'){
          resumo.controle=realizadas.has('correta')&&positivo();
          resumo.partida=await tentarPartida(lab,chave,{...modos[modo]},resumo.controle,sondar);
          const erros=resumo.partida.erros;
          resumo.recusaModelo=erros.modelo===1&&erros.comum===1;
          resumo.partidaRecusada=resumo.partida.estado==='PASS';
          realizadas.add(modo);
          return {resumo,resultado};
        }
        const servidor=await lab.subir(chave,3100,{...modos[modo]});
        assert.equal(servidor.base,origem);
        resumo.pid=servidor.filho.pid;
        resumo.disponivel=true;
        for(const [rota,caminho] of [['lista','/parceiro'],['detalhe','/parceiro/'+linkId]]){
          const antes=servidor.conexoes.length;
          const inicio=agora();
          const {consultas:q,resultado:r,banco}=await lab.contarConsultas(chave+'-'+rota,
            ()=>lab.pedir(pagina,origem+caminho));
          for(const valor of [q.parceiro,q.app])assert.ok(Array.isArray(valor));
          for(const n of [q.auth,q.intermediario])assert.ok(Number.isSafeInteger(n)&&n>=0);
          const linha={rota,inicio,fim:agora(),status:Number.isInteger(r.status)?r.status:null,
            sessaoEnviada:r.sessaoEnviada===true,parceiro:q.parceiro.length,aplicacao:q.app.length,
            auth:q.auth,intermediario:q.intermediario,conexoes:servidor.conexoes.length-antes,
            banco,semComum:q.app.length===0&&r.sessaoEnviada===true&&Number.isInteger(r.status)&&q.auth>0};
          resumo.pedidos.push(linha);
          resultado[rota]=r;
        }
        resumo.movimento=movimento(servidor);
        resumo.completo=resumo.pedidos.length===2 && resumo.pedidos.every(p=>p.semComum &&
          (modo==='correta'?p.parceiro>0&&p.status===200:p.parceiro===0));
        realizadas.add(modo);
        return {resumo,resultado};
      }finally{
        await lab.desligarRegistro();
      }
    }finally{
      try{await lab.derrubarInstancia(chave);}
      finally{
        ocupado=false;
        gravar({...resumo,fim:agora()});
      }
    }
  };
}
const ler=arquivo=>JSON.parse(readFileSync(arquivo,'utf8'));
const hash=arquivo=>createHash('sha256').update(readFileSync(arquivo)).digest('hex');
export function validarControle(correta,qa,identidade){
  return Boolean(correta?.completo&&correta.movimento?.inicio&&correta.movimento.intermediario>0&&
    correta.movimento.atendimentos>0&&correta.pedidos.length===2&&
    correta.pedidos.every(p=>p.semComum&&p.banco?.consultas.parceiro>0)&&
    correta.pedidos.some(p=>p.conexoes>0)&&qa?.modo==='correta'&&qa.estado==='PASS'&&
    Object.entries(identidade).every(([k,v])=>v&&qa[k]===v));
}
export function aceitar(m){
  return m?.modo==='incorreta'?m.partidaRecusada===true&&m.completo===false&&m.pedidos.length===0:
    m?.completo===true;
}
export async function comTroca(sql,contas,resumo,acao){
  const {contador:a,semVinculo:b}=contas;
  for(const c of [a,b])assert.ok(/^[a-f0-9-]{36}$/.test(c.id)&&c.email.endsWith('@c9.example.invalid'));
  assert.notEqual(a.id,b.id);
  const lerLogin=async()=>{
    const linhas=await sql`select user_id::text uid,role_oid::text oid,role_name::text papel,estado
      from partner_internal.partner_logins where user_id in (${a.id}::uuid,${b.id}::uuid)`;
    assert.equal(linhas.length,1);
    return linhas[0];
  };
  const ref=await lerLogin();
  assert.ok(ref.uid===a.id&&ref.estado==='ativo'&&/^qoro_p_[a-f0-9]{32}$/.test(ref.papel));
  async function mudar(de,para,recompor=false){
    const linhas=await sql`update partner_internal.partner_logins set user_id=${para}::uuid
      where user_id=${de}::uuid and role_oid=${ref.oid}::oid and role_name=${ref.papel}
      and estado='ativo' returning 1`;
    assert.ok(linhas.length===1||(recompor&&linhas.length===0));
  }
  try{
    await mudar(a.id,b.id);
    assert.deepEqual(await lerLogin(),{...ref,uid:b.id});
    resumo.trocada=true;
    return await acao();
  }finally{
    await mudar(b.id,a.id,true);
    assert.deepEqual(await lerLogin(),ref);
    resumo.recomposta=true;
  }
}
export async function identidadeTrocada({lab,contas},pagina,linkId,gravar){
  assert.ok(!lab.instancias.size&&/^[a-f0-9-]{36}$/.test(linkId));
  const chave='c9-identidade',resumo={inicio:agora(),trocada:false,recomposta:false,pedidos:[],completo:false};
  const resultado={};
  try{
    await comTroca(lab.sql,contas,resumo,async()=>{
      try{
        const servidor=await lab.subir(chave,3100,{contador:55716});
        resumo.pid=servidor.filho.pid;
        assert.equal(servidor.base,origem);
        await lab.ligarRegistro();
        for(const [rota,caminho] of [['lista','/parceiro'],['detalhe','/parceiro/'+linkId]]){
          const antes=servidor.conexoes.length;
          const {consultas:q,resultado:r,banco}=await lab.contarConsultas(chave+'-'+rota,
            ()=>lab.pedir(pagina,origem+caminho));
          const soIdentidade=q.parceiro.some(t=>/partner_api\.identidade/.test(t))&&
            q.parceiro.every(t=>/pg_has_role|partner_api\.identidade/.test(t));
          resumo.pedidos.push({rota,status:Number.isInteger(r.status)?r.status:null,
            sessaoEnviada:r.sessaoEnviada===true,parceiro:q.parceiro.length,aplicacao:q.app.length,
            auth:q.auth,intermediario:q.intermediario,soIdentidade,banco,semComum:q.app.length===0,
            conexoes:servidor.conexoes.length-antes,clienteEncerrado:servidor.ativas===0});
          resultado[rota]=r;
        }
      }finally{
        try{await lab.derrubarInstancia(chave);}finally{await lab.desligarRegistro();}
      }
    });
    resumo.completo=resumo.recomposta&&resumo.trocada&&resumo.pedidos.length===2;
    return {resumo,resultado};
  }finally{gravar({...resumo,fim:agora()});}
}
export async function observar(ctx){
  const {lab,out}=ctx;
  const observador=process.argv[5];
  const {observar:coletar}=await import(pathToFileURL(observador));
  assert.equal(typeof coletar,'function');
  const contagem=new Map();
  const inicio=ler(join(dirname(out),'c9-inicio.json'));
  const identidade={run:inicio.run,instancias:inicio.instancias,sha:inicio.sha,arvore:inicio.tree,
    build:inicio.build,coletor:inicio.observer};
  const positivo=()=>{
    const arquivo=join(dirname(observador),'qa-correta.json');
    return existsSync(arquivo)&&validarControle(contagem.get('correta'),ler(arquivo),identidade);
  };
  const medir=medidor(lab,r=>{
    const prova=join(dirname(observador),'qa-correta.json');
    if(r.modo==='incorreta'&&existsSync(prova))r.controleSha256=hash(prova);
    writeFileSync(join(out,'pool-'+r.modo+'.json'),JSON.stringify({...identidade,...r})+'\n',{flag:'wx'});
    contagem.set(r.modo,r);
  },positivo);
  let usada=false;
  const trocar=async(pagina,id)=>{
    assert.ok(!usada&&configuracoes.every(m=>contagem.has(m)));
    usada=true;
    return identidadeTrocada(ctx,pagina,id,r=>{
      writeFileSync(join(out,'identidade-trocada.json'),JSON.stringify({...identidade,...r})+'\n',{flag:'wx'});
    });
  };
  await coletar({...ctx,pool:Object.freeze({configuracoes,medir,identidadeTrocada:trocar})});
  assert.ok(configuracoes.every(m=>aceitar(contagem.get(m))),'coleta do C9 incompleta');
  assert.ok(usada&&ler(join(out,'identidade-trocada.json')).completo,'falta a prova de identidade');
}
