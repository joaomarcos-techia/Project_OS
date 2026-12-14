
import assert from 'node:assert/strict';
import {appendFileSync,existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const metodos=new Set(['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD']);
const classes=new Set(['Error','SyntaxError','TypeError','EvalError','ReferenceError','RangeError','URIError',
  'AggregateError','AbortError','TimeoutError','DOMException','SecurityError','NetworkError']);
const segmentos=new Set(('api signup draft checkout password pilot plan recovery runtime-fingerprint sessions verificacao '+
  'parceiro convite login mfa cadastro continuar auth v1 user verify token otp admin users resend magiclink '+
  'factors challenge logout recover dashboard reset-password confirm _next static chunks css media storage object '+
  'clinical-pdfs tiss-files authenticated documentos prescricoes arquivo pdf configuracoes clinicas equipe '+
  'sessoes seguranca conta financeiro prontuarios convenios atendimento pagamentos pacientes agenda relatorios '+
  'feedback assinaturas planos contrato onboarding validar status iniciar reenviar cancelar').split(' '));
export function caminho(url){
  const rota=String(url).split(/[?#]/,1)[0];
  if(!rota.startsWith('/')&&!/^https?:\/\/127\.0\.0\.1:\d+(?:\/|$)/.test(rota))return '/outra';
  const partes=rota.replace(/^https?:\/\/127\.0\.0\.1:\d+/,'').split('/').slice(1,12);
  return '/'+partes.map(s=>!s||segmentos.has(s)?s:':item').join('/');
}
export const salvar=(out,arq,r)=>appendFileSync(join(out,arq),JSON.stringify({hora:new Date().toISOString(),...r})+'\n',
  {encoding:'utf8',flush:true,mode:0o600});
const paginaOk=p=>/^pagina-\d{1,5}$/.test(p)?p:'sem-pagina';
const casoOk=k=>typeof k==='string'&&/^(?:[A-Z][A-Za-z0-9-]{0,11})(?:\.(?:[A-Za-z][A-Za-z0-9_-]{0,18}|375|1440)){0,5}$/.test(k);
const metodo=m=>metodos.has(m)?m:'OUTRO';
const nome='situacao-http.json';
export function proxy5xx(out,dir,origem,m,url,status,chaves){
  if(!out||!Number.isInteger(status)||status<500||status>599)return;
  let x=chaves;
  if(!x&&dir&&existsSync(join(dir,nome)))x=JSON.parse(readFileSync(join(dir,nome),'utf8'));
  salvar(out,'proxy-5xx.ndjson',{origem,caso:casoOk(x?.caso)?x.caso:'preparo',pagina:paginaOk(x?.pagina),
    metodo:metodo(m),caminho:caminho(url),status});
}
export function observacoes(out,dir){
  let caso='preparo',seq=0,ultima='sem-pagina';
  const contexto=()=>({caso,pagina:ultima});
  const eventos={respostas5xx:0,errosDePagina:0,pedidosFalhos:0};
  const problemas=[];
  const pedidos=new WeakMap();
  function situacao(pagina){
    ultima=pagina;
    if(!dir)return;
    const destino=join(dir,nome);
    writeFileSync(destino+'.novo',JSON.stringify(contexto()),{mode:0o600});
    renameSync(destino+'.novo',destino);
  }
  async function durante(id,fn){
    assert.ok(casoOk(id));
    const anterior=caso;
    caso=id;
    situacao('sem-pagina');
    try{return await fn();}
    finally{caso=anterior;situacao('sem-pagina');}
  }
  function observar(page){
    const pagina='pagina-'+(++seq);
    const dados=()=>({caso,pagina});
    function evento(tipo,alvo,status,classe,req){
      const base=req?pedidos.get(req)??dados():dados();
      const linha={tipo,...base,metodo:req?metodo(req.method()):null,caminho:caminho(alvo),status};
      if(tipo==='errosDePagina')linha.classe=classes.has(classe)?classe:'Error';
      salvar(out,'ocorrencias.ndjson',linha);
      eventos[tipo]++;
      if(tipo!=='pedidosFalhos')problemas.push(tipo);
    }
    page.on('request',req=>{
      pedidos.set(req,dados());
      if(ultima!==pagina)situacao(pagina);
    });
    page.on('response',r=>{
      if(r.status()>=500&&r.status()<=599)evento('respostas5xx',r.url(),r.status(),null,r.request());
    });
    page.on('pageerror',err=>evento('errosDePagina',page.url(),null,err.name));
    page.on('requestfailed',req=>evento('pedidosFalhos',req.url(),null,null,req));
  }
  return {observar,durante,contexto,problemas,eventos};
}
