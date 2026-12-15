

import assert from 'node:assert/strict';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { appendFileSync, closeSync, constants, existsSync, fstatSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const sha=b=>createHash('sha256').update(b).digest('hex');
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const objeto=new RegExp('^'+uuid+'/'+uuid+'$');
const rota=/^\/storage\/v1\/object\/(?:authenticated\/)?tiss-files\/(.+)$/;

function interno(headers,segredo) {
  const valor=headers.apikey;
  if(!segredo || typeof valor!=='string' || headers.authorization!=='Bearer '+valor) return false;
  const campos=valor.split('.');
  if(campos.length!==3) return false;
  const [cab,corpo,assinatura]=campos;
  const calculada=createHmac('sha256',segredo).update(cab+'.'+corpo).digest();
  const lida=Buffer.from(assinatura,'base64url');
  if(calculada.length!==lida.length || !timingSafeEqual(calculada,lida)) return false;
  try {
    const dados=JSON.parse(Buffer.from(corpo,'base64url').toString('utf8'));
    const alg=JSON.parse(Buffer.from(cab,'base64url').toString('utf8'))?.alg;
    const agora=Math.floor(Date.now()/1000);
    return alg==='HS256' && dados?.role==='service_role' && dados.iss==='c9-local' &&
      Number.isSafeInteger(dados.iat) && Number.isSafeInteger(dados.exp) &&
      dados.iat<=agora && agora<dados.exp;
  } catch (erro) {
    if(erro instanceof SyntaxError) return false;
    throw erro;
  }
}
export function preparar(dir,clinica) {
  const pendentes=new Map();
  return {
    store:{
      async put(ref,bytes) {
        assert.ok(objeto.test(ref) && ref.split('/')[0]===clinica && !pendentes.has(ref));
        assert.ok(bytes instanceof Uint8Array && bytes.length>0);
        pendentes.set(ref,Buffer.from(bytes));
      },
      async get(ref) {
        assert.ok(pendentes.has(ref));
        return pendentes.get(ref);
      },
      async remove(ref){pendentes.delete(ref);}
    },
    publicar(linhas) {
      assert.equal(linhas.length,3);
      assert.equal(pendentes.size,3);
      assert.equal(new Set(linhas.map(l=>l.storage_ref)).size,3);
      for(const linha of linhas) {
        const bytes=pendentes.get(linha.storage_ref);
        assert.ok(bytes && sha(bytes)===linha.ciphertext_sha256);
      }
      for(const [ref,bytes] of pendentes) {
        writeFileSync(join(dir,sha(ref)+'.bin'),bytes,{flag:'wx',mode:0o600});
      }
    }
  };
}
const clinico=new RegExp('^'+uuid+'/(?:documents/declaracao|prescriptions)/'+uuid+'\\.pdf$');
const prefixos=['/storage/v1/object/clinical-pdfs/','/storage/v1/object/authenticated/clinical-pdfs/'];
export function publicarPdf(dir,ref,bytes){
  assert.ok(clinico.test(ref)&&bytes instanceof Uint8Array&&bytes.length>5);
  assert.equal(Buffer.from(bytes.subarray(0,5)).toString('ascii'),'%PDF-');
  const pdfSha256=sha(bytes);
  const arquivo=join(dir,sha(ref)+'.pdf');
  writeFileSync(arquivo,bytes,{flag:'wx',mode:0o600});
  writeFileSync(arquivo+'.sha256',pdfSha256,{flag:'wx',mode:0o600});
  return {pdfSha256,bytes:bytes.length,caminhosSha256:prefixos.map(p=>sha(p+ref))};
}
function lerPdf(dir,registro,segredo,method,caminho,ref,headers){
  const destino=join(dirname(registro),'clinical-pdfs.ndjson');
  assert.ok(lstatSync(destino).isFile(),'diário clínico inválido');
  const fd=openSync(destino,constants.O_WRONLY|constants.O_APPEND);
  try{
    assert.ok(fstatSync(fd).isFile());
    const linha={metodo:method,hora:new Date().toISOString(),bucket:'clinical-pdfs',caminhoSha256:sha(caminho)};
    appendFileSync(fd,JSON.stringify(linha)+'\n',{encoding:'utf8',flush:true});
  }finally{closeSync(fd);}
  if(method!=='GET')return {status:405};
  if(!interno(headers,segredo))return {status:403};
  if(!clinico.test(ref))return {status:404};
  const arquivo=join(dir,sha(ref)+'.pdf');
  for(const p of [arquivo,arquivo+'.sha256']){
    if(!existsSync(p)||!lstatSync(p).isFile())return {status:404};
  }
  const bytes=readFileSync(arquivo);
  if(sha(bytes)!==readFileSync(arquivo+'.sha256','ascii'))return {status:500};
  return {status:200,bytes,tipo:'application/pdf'};
}
export function ler(dir,registro,segredo,method,url,headers) {
  const caminho=url.split('?',1)[0];
  for(const prefixo of prefixos){
    if(caminho.startsWith(prefixo)||caminho===prefixo.slice(0,-1))
      return lerPdf(dir,registro,segredo,method,caminho,caminho.slice(prefixo.length),headers);
  }
  const m=rota.exec(caminho);
  if(!m || !objeto.test(m[1]) || !/^[A-Z]+$/.test(method)) return {status:404};
  const linha={metodo:method,hora:new Date().toISOString(),caminhoSha256:sha(caminho)};

  assert.ok(existsSync(registro),'registro da rodada ausente');
  appendFileSync(registro,JSON.stringify(linha)+'\n',{encoding:'utf8',flush:true});
  if(method!=='GET') return {status:405};
  if(!interno(headers,segredo)) return {status:403};
  const arquivo=join(dir,sha(m[1])+'.bin');
  if(!existsSync(arquivo)) return {status:404};
  return {status:200,bytes:readFileSync(arquivo)};
}
