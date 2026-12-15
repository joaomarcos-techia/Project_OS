
import { readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { impedimentos } from './crivo-bloco.mjs';

const [raiz, bloco] = process.argv.slice(2);
if (!/^bloco-(05|09|12|14|15)$/.test(bloco)) throw Error('Bloco inválido');
const ler = (nome, opcional = false) => {
  const st = lstatSync(nome, { throwIfNoEntry: false });
  if (!st && opcional) return null;
  if (!st?.isFile() || st.isSymbolicLink()) throw Error('Prova inválida');
  return readFileSync(nome);
};
const arq = (nome, opcional = false) => ler(join(raiz, bloco, nome), opcional);
const json = (b) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
const j = bloco === 'bloco-09' ? arq('janelas-v2.ndjson', true) : null;
const registros =
  j?.at(-1) === 10
    ? new TextDecoder('utf-8', { fatal: true })
        .decode(j)
        .slice(0, -1)
        .split('\n')
        .map((l) => JSON.parse(l))
        .filter((x) => x.modo === 'criar')
    : [];
const resultado = impedimentos(bloco, {
  recibo: json(arq('recibo-combinada.json')),
  fim: json(ler(join(raiz, bloco + '-fim.json'))),
  ocorrencias: arq('ocorrencias.ndjson', true),
  proxy: arq('proxy-5xx.ndjson', true),
  janela: registros.length === 1 ? registros[0] : undefined,
});
process.stdout.write(JSON.stringify(resultado));
