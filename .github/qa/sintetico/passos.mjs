import {appendFileSync} from 'node:fs';
import {join} from 'node:path';

const papeis = new Set(['ambiente','titular','gestor','medico','equipe','contador','agencia',
  'semVinculo','naoConfirmada','bloqueio','admin1','admin2','parceiro','suporte','observador','anonimo']);
const passos = new Set(['importar','contexto','aplicacao','flag','clinica','conta','perfil','preparar',
  'observador','pagina','entrada','confirmar','calibrar','criar','sessao','fatores','bloqueio',
  'preparar-parceiro','encerrar','AJ','ASS','S2-01','S2-06','S2-13','S2-20','S2-07',
  'S2-12.motivo','S2-13.falha','S2-15.intermediario']);
const classes = new Set(['TimeoutError','AssertionError','Error','RangeError','TypeError','SyntaxError',
  'PostgresError','AbortError','AuthApiError','ReferenceError','TargetClosedError']);
export const classe = erro => classes.has(erro?.name) ? erro.name : 'OutroErro';

export function registrar(out) {
  const arquivo = join(out,'passos-http.ndjson');
  return async (passo,papel,acao) => {
    const inicio=performance.now();
    const emitir=(estado,erro=null)=>appendFileSync(arquivo,JSON.stringify({
      hora:new Date().toISOString(), passo:passos.has(passo)?passo:'observador',
      papel:papeis.has(papel)?papel:'observador', estado,
      duracaoMs:Math.round(performance.now()-inicio),classe:erro
    })+'\n');
    emitir('inicio');
    try {
      const valor=await acao();
      emitir('fim');
      return valor;
    } catch(erro) {
      emitir('parada',classe(erro));
      throw erro;
    }
  };
}
