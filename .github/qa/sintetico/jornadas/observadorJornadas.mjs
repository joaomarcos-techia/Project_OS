import { apoio } from './apoio-qa.mjs';
import { P, build, casos, exigir, escopo, registros, piso, lib } from './provas.mjs';
import { cadastro, novasContas, vinculos } from './cadastro.mjs';
import { convites, cancelamentoEntreEtapas } from './variantes.mjs';
import { bloco, limitar } from './controle.mjs';
import {identidade} from './jornadas.mjs';
export const grupos = Object.freeze(escopo.grupos);
const ids=Object.values(grupos).flat();
exigir(ids.length===17 && new Set(ids).size===17 && ids.every(x=>Object.hasOwn(casos,x)) && Object.keys(casos).length===18);
function selecaoR20(conf){
  exigir(['rodada-19','rodada-20'].includes(conf.rodada) && Array.isArray(conf.blocos) && conf.blocos.length===1 && Object.hasOwn(grupos,conf.blocos[0]));
  return conf.blocos;
}
async function rodarBloco(nome,h,memoria) {
  if(nome==='novas'){await novasContas(h);return cancelamentoEntreEtapas(h);}
  if(nome==='vinculos')return vinculos(h);
  if(nome==='limpeza')return convites(h,memoria.controle);
  return cadastro(h,nome,grupos[nome]);
}
export async function observar(ctx) {
  const selecionados = selecaoR20(lib);
  const q = registros(ctx),
    memoria = {};
  const preparar = () => apoio({ ...ctx, contas: { ...ctx.contas } }, q);
  try {
    const c = ctx.lab.receipt.codigo;
    exigir(c.sha === P && c.buildId === build && c.alteracoesForaDoCommit === 0);
    if (!q.ids.has('P01')) await identidade(preparar());
    exigir(q.ids.get('P01')?.estado === 'PASS');
    for (const nome of selecionados) {
      piso();
      const h = preparar();
      try {
        await bloco(q, grupos[nome], () => rodarBloco(nome, h, memoria));
      } finally {
        await limitar(() => h.fecharTudo(), 12000);
        q.diario({ estado: 'fim-bloco', nome, hora: new Date().toISOString() });
      }
    }
  } finally {
    q.concluir();
  }
}
