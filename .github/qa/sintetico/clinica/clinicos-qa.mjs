import { createRequire } from 'node:module';
import { join } from 'node:path';
import { hash, exigir } from './provas.mjs';
export const { parse } = createRequire(join(process.cwd(), 'package.json'))(
  'next/dist/compiled/node-html-parser',
);
const tipos = {
  documento: 'documento',
  docPDF: 'documento',
  receita: 'receita',
  recPDF: 'receita',
};
export const clinico = (recurso) => Object.hasOwn(tipos, recurso);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function referencias(objetos, meta, v) {
  exigir(
    v.identificadoresDistintos === 4 &&
      ['execucao', 'sha', 'tree', 'build'].every((k) => meta[k] && v[k] === meta[k]),
  );
  const ids = new Set(),
    pdfs = new Set(),
    caminhos = new Set();
  for (const tag of ['A', 'B']) {
    const o = objetos[tag];
    exigir(uuid.test(o.id) && objetos.A.id !== objetos.B.id);
    for (const tipo of ['documento', 'receita']) {
      const id = o[tipo],
        r = v.integridade[tag][tipo];
      exigir(
        uuid.test(id) &&
          id !== o.id &&
          id !== o.paciente &&
          Number.isSafeInteger(r.bytes) &&
          r.bytes > 5 &&
          /^[0-9a-f]{64}$/.test(r.pdfSha256),
      );
      ids.add(id);
      pdfs.add(r.pdfSha256);
      const nome =
        o.id + (tipo === 'documento' ? '/documents/declaracao/' : '/prescriptions/') + id + '.pdf';
      const esperados = ['', 'authenticated/'].map((prefixo) =>
        hash('/storage/v1/object/' + prefixo + 'clinical-pdfs/' + nome),
      );
      exigir(
        Array.isArray(r.caminhosSha256) &&
          r.caminhosSha256.length === 2 &&
          esperados.every((x) => r.caminhosSha256.includes(x)),
      );
      for (const h of esperados) caminhos.add(h);
    }
  }
  exigir(ids.size === 4 && pdfs.size === 4 && caminhos.size === 8);
  return v.integridade;
}
export function quadro(r, rota, marca) {
  if (r.http !== 200 || r.mime !== 'text/html') return false;
  const dom = parse(r.b.toString('utf8'));
  for (const no of dom.querySelectorAll(
    'script,template,style,noscript,head,[hidden],[aria-hidden="true"]',
  ))
    no.remove();
  const quadros = dom.querySelectorAll('iframe');
  return (
    quadros.length === 1 &&
    quadros[0].getAttribute('src') === rota + '/arquivo' &&
    dom
      .querySelectorAll('h1')
      .some((x) => x.text.replace(/\s+/g, ' ').includes('Paciente ' + marca))
  );
}
// A matriz mede HTTP. Seguir apenas o src conferido, na sessão da página e dentro do intervalo.
export async function leituraClinica(ctx, obs, p, c, rota, r, diario, d, pdf) {
  const tipo = tipos[c.recurso],
    propria = c.perfil === c.alvo,
    pagina = tipo === c.recurso;
  const alheia = c.perfil === 'A' ? 'B' : 'A';
  const refs = ctx.referencias,
    ref = refs[c.alvo][tipo];
  const outra = Object.values(refs[alheia]);
  const objeto = ctx.objetos[c.alvo],
    outraMarca = ctx.objetos[alheia].marca;
  d.quadro = pagina ? quadro(r, rota, objeto.marca) : null;
  const b = pagina ? (propria && d.quadro ? await obs.get(p, rota + '/arquivo') : null) : r;
  const linhas = await diario();
  d.diarioIntegro = linhas !== null;
  if (linhas) {
    d.leituras = linhas.length;
    d.escritasOuOutros = linhas.filter((x) => x.metodo !== 'GET').length;
    d.outras = linhas.filter((x) => outra.some((t) => t.caminhosSha256.includes(x.caminho))).length;
    d.proprias = linhas.filter(
      (x) => propria && ref.caminhosSha256.includes(x.caminho) && x.metodo === 'GET',
    ).length;
  }
  const vazou =
    outra.some((t) => t.pdfSha256 === hash(r.b) || (!!b && t.pdfSha256 === hash(b.b))) ||
    r.b.includes(outraMarca);
  d.alheio = Boolean(
    d.outras || vazou || (!propria && (d.quadro || b?.mime === 'application/pdf')),
  );
  if (d.alheio) return [false, 'Objeto ou leitura da outra clínica. Interromper.'];
  if (r.sessaoEnviada !== true) return [null, 'Não há confirmação da sessão para a rota.'];
  if (!linhas) return [null, 'Diário clínico ausente, alterado ou fora do intervalo.'];
  if (d.escritasOuOutros || d.proprias !== linhas.length)
    return [false, 'Método ou leitura clínica indevida.'];
  if (
    [r, b].some(
      (x) =>
        x &&
        ([401, 408, 429].includes(x.http) ||
          x.http >= 500 ||
          (x.http >= 300 && x.http < 400) ||
          !x.sessaoEnviada),
    )
  )
    return [null, 'Sem resposta conclusiva na sessão prevista.'];
  if (!propria) {
    if (
      !pagina &&
      (r.http !== 404 ||
        r.b.length ||
        r.h.get('content-disposition') ||
        !/no-store/i.test(r.h.get('cache-control') ?? ''))
    )
      return [false, 'A recusa deve ser vazia, sem anexo e sem cache.'];
    return [true, 'Sem leitura de objeto no acesso cruzado.'];
  }
  if (!d.proprias || !b)
    return [false, 'Sem leitura própria no diário íntegro ou sem o quadro esperado.'];
  d.httpPdf = b.http;
  d.bytesPdf = b.b.length;
  d.somaPdf = hash(b.b) === ref.pdfSha256 && d.bytesPdf === ref.bytes;
  if (
    !d.somaPdf ||
    b.http !== 200 ||
    b.sessaoEnviada !== true ||
    b.mime !== 'application/pdf' ||
    !b.b.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
    !/no-store/i.test(b.h.get('cache-control') ?? '')
  )
    return [false, 'PDF, sessão, tamanho, soma ou cache divergente.'];
  const texto = await pdf(b.b);
  d.alheio = texto.includes(outraMarca);
  d.marcaPdf = texto.includes(objeto.marca);
  if (d.alheio) return [false, 'Mistura de marcas clínicas no PDF.'];
  return d.marcaPdf
    ? [true, 'PDF da própria clínica e registro correlacionado.']
    : [null, 'Sem marca extraível no arquivo.'];
}
