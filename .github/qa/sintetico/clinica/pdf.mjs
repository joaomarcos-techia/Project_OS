import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const compacto = (t) => t.replace(/\s+/g, ' ').trim();
export async function pdf(b) {
  const impl = await import(
    pathToFileURL(join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'))
  );
  const tarefa = impl.getDocument({
    data: Uint8Array.from(b),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const doc = await tarefa.promise;
    let texto = '';
    for (let j = 1; j <= doc.numPages; j++)
      texto +=
        ' ' + (await (await doc.getPage(j)).getTextContent()).items.map((x) => x.str).join(' ');
    return compacto(texto);
  } finally {
    await tarefa.destroy();
  }
}
