
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {salvar,proxy5xx,caminho} from './observacoes.mjs';

export const portaInterna=3106;
const ip='127.0.0.1';
function cabecalhos(entrada){
  const saida={...entrada};
  const hop=(saida.connection??'').split(',').map(x=>x.trim().toLowerCase());
  for(const chave of [...hop,'connection','transfer-encoding','keep-alive','upgrade','te','proxy-connection',
    'proxy-authenticate','proxy-authorization','trailer'])delete saida[chave];
  return saida;
}
export function criarPonte(out,observacao,enviar=http.request){
  let contador=0;
  return (req,res)=>{
    const inicio=performance.now(),chaves=observacao.contexto();
    const convite=req.method==='POST'&&caminho(req.url)==='/parceiro/convite';
    const numero=convite?++contador:null;
    let status=null,cabecalhoMs=null,fimCorpoMs=null,recebida,finalizada=false;
    const decorrido=()=>Math.round(performance.now()-inicio);
    function marco(lado,evento){
      if(!convite)return;
      salvar(out,'convite-http.ndjson',{...chaves,numero,metodo:'POST',caminho:'/parceiro/convite',lado,evento,
        status,ms:decorrido(),cabecalhoMs,fimCorpoMs});
    }
    function responder(codigo,headers,origem='aplicacao'){
      status=codigo;
      proxy5xx(out,null,origem,req.method,req.url,codigo,chaves);
      res.writeHead(codigo,headers);
    }
    marco('cliente','inicio');
    if(req.headers.host!==ip+':3100'||!/^\/(?![\/\\])/.test(req.url)){
      req.resume();
      responder(400,{});
      marco('cliente','recusado');
      return res.end();
    }
    const upstream=enviar({host:ip,port:portaInterna,method:req.method,path:req.url,
      headers:{...cabecalhos(req.headers),host:ip+':3100'},agent:false},answer=>{
      recebida=answer;
      cabecalhoMs=decorrido();
      status=answer.statusCode;
      marco('servidor','cabecalho');
      answer.on('end',()=>{
        fimCorpoMs=decorrido();
        finalizada=true;
        marco('servidor','fim-corpo');
      });
      answer.on('aborted',()=>falha('aborto'));
      answer.on('error',()=>falha('erro-corpo'));
      answer.on('close',()=>{
        marco('servidor','fechou');
        if(!finalizada&&!res.destroyed)falha('corpo-incompleto');
      });
      if(res.destroyed){answer.destroy();return;}
      responder(status,cabecalhos(answer.headers));
      answer.pipe(res);
    });
    function falha(causa){
      marco('servidor',causa);
      if(res.destroyed||res.writableEnded)return;
      if(res.headersSent){res.destroy();return;}
      responder(502,{'cache-control':'no-store'},'proxy');
      res.end();
    }
    function cortar(evento){
      marco('cliente',evento);
      if(!finalizada){recebida?.destroy();upstream.destroy();}
    }
    req.on('end',()=>marco('cliente','fim-envio'));
    req.on('aborted',()=>cortar('aborto'));
    req.on('error',()=>cortar('erro-envio'));
    res.on('error',()=>cortar('erro'));
    res.on('finish',()=>marco('cliente','fim-resposta'));
    res.on('close',()=>res.writableFinished?marco('cliente','fechou'):cortar('fechou-antes-do-fim'));
    upstream.on('finish',()=>marco('servidor','pedido-enviado'));
    upstream.on('error',()=>falha('erro'));
    upstream.on('close',()=>{if(!recebida)marco('servidor','fechou-sem-resposta');});
    req.pipe(upstream);
  };
}
export async function abrirPonte(out,observacao,porta){
  assert.equal(porta,3100);
  const servidor=http.createServer(criarPonte(out,observacao));
  servidor.listen(porta,ip);
  await once(servidor,'listening');
  return async()=>{
    const fim=once(servidor,'close');
    servidor.close();
    servidor.closeAllConnections();
    await fim;
  };
}
