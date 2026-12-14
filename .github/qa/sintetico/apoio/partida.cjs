'use strict';

const {Socket,Server}=require('node:net');
const {appendFileSync}=require('node:fs');
function instrumentar(arquivo,tcp=Socket.prototype,servidor=Server.prototype){
  const inicio=tcp.connect,abrir=servidor.listen;
  const registrar=evento=>appendFileSync(arquivo,JSON.stringify({pid:process.pid,evento})+'\n',
    {flush:true,mode:0o600});
  tcp.connect=function(...args){
    const primeiro=Array.isArray(args[0])?args[0][0]:args[0];
    const porta=Number(primeiro?.port??primeiro);
    const classe=porta===55711?'banco':porta===55714||porta===55716?'intermediario':null;
    if(classe)registrar('tentativa-'+classe);
    this.once('connect',()=>{
      if(this.remotePort===55711)registrar('banco');
      else if(this.remotePort===55714||this.remotePort===55716)registrar('intermediario');
      else if(![3100,55713].includes(this.remotePort))registrar('outra');
    });
    return inicio.apply(this,args);
  };
  servidor.listen=function(...args){
    this.once('listening',()=>{
      if(this.address()?.port===3100)registrar('escuta');
    });
    this.prependListener('request',(_req,res)=>{
      if(this.address()?.port===3100){
        res.once('finish',()=>registrar('atendeu'));
      }
    });
    return abrir.apply(this,args);
  };
  const conectar=tcp.connect,escutar=servidor.listen;
  registrar('inicio');
  return ()=>registrar(tcp.connect===conectar&&servidor.listen===escutar?'fim':'incompleta');
}
module.exports={instrumentar};
