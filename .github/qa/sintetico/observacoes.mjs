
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
const encerrando = new WeakSet();
const falhas = new WeakMap();
const paginasLab = new WeakMap();
export async function sair(page,tipo,acao) {
  const lab = paginasLab.get(page);
  if (!lab) return acao();
  const prova = await lab.entrega.janelas.prepararSaida(page);
  const confirmar = lab.entrega.janelas.registrarSaida(page,lab.documento(),tipo,prova);
  const resultado = await acao();
  confirmar();
  return resultado;
}
export function fecharPagina(p) {
  encerrando.add(p);
  const lab = paginasLab.get(p);
  if (lab) p.once('close',lab.entrega.janelas.registrarSaida(p,lab.documento(),'fechar'));
}
export function cancelamento(e) {
  if (e.falha !== 'abortado') return null;
  if (e.metodo === 'GET' && e.auxiliar === true && e.saindo === true &&
      (e.cabecalho === null || (Number.isInteger(e.cabecalho) && e.cabecalho >= 200 && e.cabecalho < 400)))
    return 'auxiliar';
  return null;
}
export const cancelado = req => falhas.has(req) && cancelamento(falhas.get(req)) !== null;
function classeFalha(req) {
  const texto = req.failure()?.errorText;
  if (texto === 'net::ERR_ABORTED') return 'abortado';
  if (texto?.startsWith('net::ERR_CONNECTION_')) return 'conexao';
  if (texto === 'net::ERR_TIMED_OUT') return 'tempo';
  return 'outra';
}
export function observacoes(out,dir,entrega){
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
    let documento=0, navegacao=performance.now();
    const relativo=()=>Math.max(0,Math.floor(performance.now()-navegacao));
    const fase=()=>existsSync(join(out,'etapa'))?readFileSync(join(out,'etapa'),'utf8'):'inicio';
    const numero=++seq, pagina='pagina-'+numero;
    const dados=()=>({caso,pagina});
    if(entrega) {
      entrega.pagina(page,numero);
      paginasLab.set(page,{entrega,documento:()=>documento});
      page.on('requestfinished',req=>entrega.terminou(req));
    }
    function evento(tipo,alvo,status,classe,req){
      const pedido=req && pedidos.get(req);
      const base=pedido?.base??dados();
      const linha={tipo,...base,metodo:req?metodo(req.method()):null,caminho:caminho(alvo),status};
      if(tipo==='pedidosFalhos'){
        const h=req.headers();
        const local=['http://127.0.0.1:3100','https://127.0.0.1:3101'].includes(new URL(alvo).origin);
        const auxiliar=local && !req.isNavigationRequest() && (h.rsc==='1' ||
          h['next-router-prefetch']==='1' || h.purpose==='prefetch' ||
          new URL(alvo).pathname.startsWith('/_next/static/'));
        Object.assign(linha,{falha:classeFalha(req),cabecalho:pedido?.status??null,auxiliar,
          saindo:!!pedido && (encerrando.has(page)||pedido.documento<documento)});
        entrega?.falhou(req,linha.caminho,documento,fase(),relativo());
        falhas.set(req,linha);
      }
      if(tipo==='errosDePagina')linha.classe=classes.has(classe)?classe:'Error';
      salvar(out,'ocorrencias.ndjson',linha);
      eventos[tipo]++;
      if(tipo!=='pedidosFalhos')problemas.push(tipo);
    }
    page.on('request',req=>{
      if(req.isNavigationRequest() && req.frame()===page.mainFrame()){
        documento++;
        navegacao=performance.now();
      }
      pedidos.set(req,{base:dados(),documento,status:null});
      entrega?.inicio(req,page,numero,documento,fase(),relativo());
      if(ultima!==pagina)situacao(pagina);
    });
    page.on('response',r=>{
      entrega?.resposta(r);
      const pedido=pedidos.get(r.request());
      if(pedido)pedido.status=r.status();
      if(r.status()>=500&&r.status()<=599)evento('respostas5xx',r.url(),r.status(),null,r.request());
    });
    page.on('pageerror',err=>evento('errosDePagina',page.url(),null,err.name));
    page.on('requestfailed',req=>evento('pedidosFalhos',req.url(),null,null,req));
  }
  return {observar,durante,contexto,problemas,eventos};
}
