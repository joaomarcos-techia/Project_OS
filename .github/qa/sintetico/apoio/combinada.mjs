import {controles} from '../controles.mjs';
import {modo} from '../origem-local.mjs';
import {registrar} from '../passos.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const [root,input,out,observer]=process.argv.slice(2);
const passo=registrar(out);
const {contexto,observar}=await passo('importar','ambiente',async()=>{
  const {contexto}=await import('./comum.mjs');
  const {observar}=await import(pathToFileURL(observer));
  assert.equal(typeof observar,'function');
  return {contexto,observar};
});
async function executar(contador) {
const lab=await passo('contexto','ambiente',()=>contexto(root,input,out,'recibo-combinada.json',contador));
try {
  lab.receipt.transporte=modo;
  const {base}=await passo('aplicacao','ambiente',()=>lab.subir('combinada',3100,{
    contador:55716,extra:{SIGNUP_ENABLED:'true', SIGNUP_IDENTITY_ENABLED:'true', SIGNUP_AUTH_ENABLED:'true'},
  }));
  assert.equal(base,modo.origem);
  await passo('flag','ambiente',()=>lab.ligarParceiros());
  const alfa=await passo('clinica','titular',()=>lab.clinic('Alfa sintética'));
  const beta=await passo('clinica','titular',()=>lab.clinic('Beta sintética'));
  const contas={titularA:alfa.owner,titularB:beta.owner,
    gestor:await passo('perfil','gestor',()=>lab.membro(alfa,'gestor','Gestor sintético')),
    medico:await passo('perfil','medico',()=>lab.membro(alfa,'doctor','Médico sintético')),
    equipe:await passo('perfil','equipe',()=>lab.membro(beta,'doctor','Equipe Beta')),
  };
  for(const tag of ['contador','agencia','semVinculo','naoConfirmada','bloqueio','admin1','admin2']) {
    const nome=({semVinculo:'neutro',naoConfirmada:'pendente'})[tag]??tag;
    const person=await passo('conta',tag,()=>lab.authUser(nome,tag!=='naoConfirmada'));
    if(tag==='admin1' || tag==='admin2') {
      await passo('perfil',tag,()=>lab.sql`insert into public.profiles(id, clinic_id, nome, role, ativo, invite_accepted_at)
        values (${person.id}, null, 'Suporte QA', 'super_admin', true, now())`);
    }
    contas[tag]=person;
  }
  assert.equal(new Set(Object.values(contas).map(who=>who.id)).size,12);
  lab.record('contas sintéticas distintas',{papeis:Object.keys(contas)});
  const v2=controles(lab,base,lab.rotinaLocal,process.env.QORO_LAB_DIR);
  delete lab.rotinaLocal;

  const atual=process.env.QORO_RAIZ_COLETA?
    (await import(new URL('./controle.mjs',pathToFileURL(observer)))).atual:()=>undefined;
  const acompanhar=(nome,papel,fn)=>{
    const id=atual()?.id;
    return id?lab.durante(id,()=>passo(nome,papel,fn)):passo(nome,papel,fn);
  };
  lab.v2=Object.freeze({...v2,passo:acompanhar,transporte:modo,
    janela:(nome,acao,alvo)=>passo(nome,nome==='bloqueio'?'suporte':'parceiro',()=>v2.janela(nome,acao,alvo))});
  const {signIn,person}=lab;
  lab.person=(tag,opcoes)=>passo('pagina',tag,()=>person(tag,opcoes));
  lab.signIn=(page,who)=>{
    const tag=Object.keys(contas).find(k=>contas[k]===who);
    const papel=tag==='titularA'||tag==='titularB'?'titular':tag??'parceiro';
    return passo('entrada',papel,()=>signIn(page,who));
  };
  await passo('observador','observador',()=>observar({lab,base,out:process.env.QORO_RAIZ_COLETA??out,clinicas:{alfa,beta},contas}));
  if(lab.receipt.afirmacoes.some(a=>!a.ok)) process.exitCode=1;
} finally {
  await passo('encerrar','ambiente',()=>lab.encerrar());
}
}
if (out.endsWith('/bloco-12') || out.endsWith('/bloco-14')) {
  const {startOperationalRedis}=await import(pathToFileURL(root+'/scripts/security/abacatepay-operational-infra.ts'));
  const redis=await startOperationalRedis({rateLimitScripts:true});
  try {
    await executar({UPSTASH_REDIS_REST_URL:redis.url,UPSTASH_REDIS_REST_TOKEN:redis.token});
    const r=redis.stats();
    assert.ok(r.commands>0 && r.rejected===0);
  } finally { await redis.stop(); }
} else await executar({});
