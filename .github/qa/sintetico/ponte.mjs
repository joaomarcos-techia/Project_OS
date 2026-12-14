import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, X509Certificate } from 'node:crypto';
import { existsSync,readFileSync,unlinkSync,statSync } from 'node:fs';
import {join} from 'node:path';
import { once } from 'node:events';
import http from 'node:http';
import https from 'node:https';
import { checkServerIdentity, getCACertificates, setDefaultCACertificates } from 'node:tls';

const ip = '127.0.0.1';
const porta = 3101;
const host = ip + ':' + porta;
export const base = 'https://' + host;
export const anterior = 'http://' + ip + ':3100';
export function permitido(u, auth) {
  return u instanceof URL && !u.username && !u.password &&
    ((u.protocol === 'https:' && u.origin === base) ||
     (u.protocol === 'http:' && u.origin === auth && u.pathname.startsWith('/auth/v1/')));
}

// A origem sintética é escolhida pelo roteiro antes de abrir a página.
const origens=Object.freeze({
  clinica:'192.0.2.8', principal:ip, primeiro:'192.0.2.1', segundo:'192.0.2.2',
  absoluto:'192.0.2.3', relativo:'192.0.2.4', esquema:'192.0.2.5', codificado:'192.0.2.6', novo:'192.0.2.7'
});
export function encaminhar({ headers, url, method },cenario='principal') {
  assert.ok(Object.hasOwn(origens,cenario));
  if (headers.host !== host || !/^\/(?![\/\\])/.test(url) ||
    !['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(method)) return null;
  const limpos = { ...headers };
  for (const k of Object.keys(limpos)) {
    if (/^(?:forwarded|x-forwarded-.*|x-real-ip|connection|proxy-connection|upgrade|keep-alive|te|trailer|transfer-encoding)$/i.test(k)) delete limpos[k];
  }
  return { host: ip, port: 3100, path: url, method, agent: false, headers: {
    ...limpos, 'x-forwarded-for': origens[cenario], 'x-forwarded-host': host,
    'x-forwarded-proto':'https', 'x-forwarded-port': String(porta)
  }};
}

// A pilha HTTPS tem um único observador de cada vez. A decisão antecede writeHead.
export function medirPonte(falha){
  let janela,cenario='principal';
  return {
    selecionar(nome){
      assert.ok(!janela&&Object.hasOwn(origens,nome));
      cenario=nome;
    },
    encaminhar(req){return encaminhar(req,cenario);},
    async observar(ativo,operacao){
      assert.ok(!janela);
      janela=ativo;
      try{return await operacao();}
      finally{janela=undefined;}
    },
    pedido(req){janela?.pedido?.(req);},
    liberar(req,resp){
      try{
        const nomes=['location','x-action-redirect'];
        for(const nome of nomes){
          const bruto=resp.headers[nome];
          const linhas=resp.rawHeaders?.filter((x,i)=>i%2===0&&x.toLowerCase()===nome);
          if(linhas?.length>1)throw new Error('Destino repetido');
          if(bruto===undefined)continue;
          if(typeof bruto!=='string'||!bruto.trim()||/[\r\n\\]/.test(bruto))throw new Error('Destino inválido');
          const valor=nome==='location'?bruto:bruto.replace(/;(?:push|replace)$/,'');
          const u=new URL(valor,new URL(req.url,base));
          if(u.origin!==base||u.username||u.password||!valor||valor.startsWith('//')||
             janela?.destino?.(u,req,resp.statusCode,nome)===false)throw new Error('Destino recusado');
        }
        return true;
      }catch(erro){
        if(!(erro instanceof Error))throw erro;
        falha();
        return false;
      }
    }
  };
}
function ponte(req,res,medidor) {
  const op = medidor.encaminhar(req);
  if (!op) { req.resume(); res.writeHead(400).end(); return; }
  medidor.pedido(req);
  const ch = http.request(op,orig=>{
    if(!medidor.liberar(req,orig)){
      orig.resume();
      res.writeHead(502,{'cache-control':'no-store'}).end();
      return;
    }
    res.writeHead(orig.statusCode,orig.headers);
    orig.on('error',()=>res.destroy());
    orig.pipe(res);
  });
  ch.setTimeout(90000,()=>ch.destroy());
  ch.on('error',()=>{
    if (!res.headersSent) res.writeHead(502).end();
    else res.destroy();
  });
  req.on('error',()=>ch.destroy());
  res.on('close',()=>{ if (!res.writableEnded) ch.destroy(); });
  req.pipe(ch);
}

export const spki = x => createHash('sha256').update(x.publicKey.export({type:'spki',format:'der'})).digest('base64');
export function par(dir) {
  const pem=join(dir,'par.key');
  assert.ok(statSync(dir).isDirectory() && !existsSync(pem));
  if (process.platform==='linux') assert.equal(statSync(dir).mode & 0o077,0);
  try {
    const cert=execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',pem,
      '-sha256','-days','1','-subj','/CN='+ip,'-addext','subjectAltName=IP:'+ip,
      '-addext','basicConstraints=critical,CA:FALSE','-addext','extendedKeyUsage=serverAuth'],
      {timeout:15000,stdio:'pipe',windowsHide:true});
    const x=new X509Certificate(cert);
    const key=readFileSync(pem);
    assert.ok(x.checkIP(ip)===ip && !x.ca && x.checkPrivateKey(createPrivateKey(key)) && x.verify(x.publicKey));
    return {key,cert,pin:spki(x)};
  } finally {
    if (existsSync(pem)) unlinkSync(pem);
  }
}

export function validarPar(pin, nome, cert) {
  const erro=checkServerIdentity(nome,cert);
  if (erro) return erro;
  if (spki(new X509Certificate(cert.raw)) !== pin) return new Error('identidade diferente');
}

export async function iniciar(dir,falha) {
  const {key,cert,pin}=par(dir);
  // O cliente de pedidos do Playwright roda no Node, separado do Chromium.
  setDefaultCACertificates([...getCACertificates('default'),cert.toString()]);
  const medidor=medirPonte(falha);
  const srv=https.createServer({key,cert,minVersion:'TLSv1.2'},(req,res)=>ponte(req,res,medidor));
  key.fill(0);
  srv.listen(porta,ip);
  await once(srv,'listening');
  function pedir(caminho,opcoes={}) {
    assert.ok(['/login','/api/signup/plan'].includes(caminho));
    return new Promise((resolve,reject)=>{
      const r=https.request(base+caminho,{
        agent:false,ca:cert,rejectUnauthorized:true,
        checkServerIdentity:(nome,leaf)=>validarPar(pin,nome,leaf),
        method:opcoes.body?'PUT':'GET',headers:opcoes.headers??{}
      },resp=>{
        const dados=[];
        resp.on('error',reject);
        resp.on('data',v=>dados.push(v));
        resp.on('end',()=>resolve({status:resp.statusCode,body:Buffer.concat(dados).toString()}));
      });
      r.setTimeout(30000,()=>r.destroy(new Error('tempo')));
      r.on('error',reject);
      r.end(opcoes.body);
    });
  }
  return {pedir,medidor,args:['--ignore-certificate-errors-spki-list='+pin], async fechar(){
    const fim=once(srv,'close');
    srv.close();
    srv.closeAllConnections();
    await fim;
  }};
}
