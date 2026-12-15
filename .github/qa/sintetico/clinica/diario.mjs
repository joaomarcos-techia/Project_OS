import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { exigir } from './provas.mjs';
export function linhasDiario(bytes, clinico = true) {
  if (!bytes.length) return [];
  const texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  exigir(texto.endsWith('\n'));
  return texto
    .slice(0, -1)
    .split('\n')
    .map((linha) => {
      const obj = JSON.parse(linha);
      exigir(
        obj &&
          !Array.isArray(obj) &&
          Object.keys(obj).sort().join(',') ===
            (clinico ? 'bucket,caminhoSha256,hora,metodo' : 'caminhoSha256,hora,metodo'),
      );
      if (clinico) exigir(obj.bucket === 'clinical-pdfs' && JSON.stringify(obj) === linha);
      const { metodo, hora, caminhoSha256 } = obj;
      exigir(typeof metodo === 'string' && /^[A-Z]+$/.test(metodo));
      exigir(
        typeof hora === 'string' &&
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(hora) &&
          Number.isFinite(Date.parse(hora)) &&
          new Date(hora).toISOString() === hora,
      );
      exigir(typeof caminhoSha256 === 'string' && /^[a-f0-9]{64}$/.test(caminhoSha256));
      return { metodo, hora, caminhoSha256 };
    });
}

export function diarioCumulativo(ler, clinico = true) {
  let anterior,
    invalido = false;
  return () => {
    exigir(!invalido);
    try {
      const { id, bytes } = ler();
      exigir(Buffer.isBuffer(bytes) && typeof id === 'string' && id.length > 0);
      if (anterior)
        exigir(
          id === anterior.id &&
            bytes.length >= anterior.bytes.length &&
            bytes.subarray(0, anterior.bytes.length).equals(anterior.bytes),
        );
      const valores = linhasDiario(bytes, clinico);
      exigir(valores.every((v, i) => !i || v.hora >= valores[i - 1].hora));
      anterior = { id, bytes: Buffer.from(bytes) };
      return valores;
    } catch (erro) {
      invalido = true;
      if (erro?.message === 'piso') throw erro;
      throw Error('diario-indisponivel');
    }
  };
}
export function leitorDaRodada(out, clinico = true) {
  exigir(resolve(out) === realpathSync(out));
  const arquivo = resolve(out, '..', clinico ? 'clinical-pdfs.ndjson' : 'armazenamento.ndjson');
  return diarioCumulativo(() => {
    const a = lstatSync(arquivo, { bigint: true });
    exigir(a.isFile() && !a.isSymbolicLink() && realpathSync(arquivo) === arquivo);
    const bytes = readFileSync(arquivo);
    const b = lstatSync(arquivo, { bigint: true });
    exigir(
      a.dev === b.dev && a.ino === b.ino && a.size === b.size && BigInt(bytes.length) === a.size,
    );
    return { id: String(a.dev) + '-' + String(a.ino), bytes };
  }, clinico);
}
