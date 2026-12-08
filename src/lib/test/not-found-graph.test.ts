/**
 * E1-ERR-2 — fixtures da análise de 404 (`not-found-graph.ts`): ponto fixo, comentários, alias e os limites
 * declarados (reexportação, namespace e chamada dinâmica escapam; o teste fixa isso para o limite não mudar calado).
 */
import { describe, expect, it } from 'vitest';

import { analisar404, loadingsAcima, semComentarios } from './not-found-graph';

const NEXT = "import { notFound } from 'next/navigation';\n";

function analisar(fontes: Record<string, string>) {
  return analisar404(new Map(Object.entries(fontes)));
}

describe('E1-ERR-2 — análise de 404 por ponto fixo', () => {
  it('chamada direta de notFound() conta', () => {
    const a = analisar({ 'app/x/page.tsx': `${NEXT}export default function P() { notFound(); }` });
    expect([...a.modulos]).toEqual(['app/x/page.tsx']);
  });

  it('helper que chama helper que chama notFound(), em ordem qualquer de leitura', () => {
    const a = analisar({
      'app/x/page.tsx':
        "import { externo } from '@/lib/externo';\nexport default async function P() { await externo(); }",
      'lib/externo.ts':
        "import { guarda } from './guarda';\nexport async function externo() { await guarda(); }",
      'lib/guarda.ts': `${NEXT}export async function guarda() { notFound(); }`,
    });
    expect([...a.modulos].sort()).toEqual(['app/x/page.tsx', 'lib/externo.ts', 'lib/guarda.ts']);
    expect([...a.helpers].sort()).toEqual(['externo', 'guarda']);
  });

  it('layout que chama o helper conta, e page/layout não viram helpers', () => {
    const a = analisar({
      'app/adm/layout.tsx':
        "import { guarda } from '../../lib/guarda';\nexport default async function L() { await guarda(); }",
      'lib/guarda.ts': `${NEXT}export async function guarda() { notFound(); }`,
    });
    expect(a.modulos.has('app/adm/layout.tsx')).toBe(true);
    expect([...a.helpers]).toEqual(['guarda']);
  });

  it('notFound() só em comentário não conta', () => {
    const a = analisar({
      'app/x/layout.tsx': `${NEXT}// → /admin exige AAL2 → notFound()\n/* notFound() */\nexport default function L() {}`,
    });
    expect(a.modulos.size).toBe(0);
  });

  it('a string "// notFound()" não é tratada como comentário e não é chamada', () => {
    expect(semComentarios("const u = 'https://x'; // fim")).toBe("const u = 'https://x'; ");
    const a = analisar({
      'app/x/page.tsx': `${NEXT}const s = 'notFound()';\nexport default function P() {}`,
    });
    expect(a.modulos.size).toBe(0);
  });

  it('server component que dá 404, usado como elemento JSX, conta (com e sem props, aberto ou fechado)', () => {
    const a = analisar({
      'app/_c/aviso.tsx': `${NEXT}export async function Aviso() { notFound(); return null; }`,
      'app/a/page.tsx':
        "import { Aviso } from '../_c/aviso';\nexport default function P() { return <Aviso />; }",
      'app/b/page.tsx':
        'import { Aviso } from \'../_c/aviso\';\nexport default function P() { return <Aviso id="1" />; }',
      'app/c/layout.tsx':
        "import { Aviso as A } from '../_c/aviso';\nexport default function L() { return <A>x</A>; }",
      'app/d/page.tsx':
        "import { Aviso } from '../_c/aviso';\nexport default function P() { return <AvisoOutro />; }",
    });
    expect([...a.modulos].sort()).toEqual([
      'app/_c/aviso.tsx',
      'app/a/page.tsx',
      'app/b/page.tsx',
      'app/c/layout.tsx',
    ]);
  });

  it('alias de import é seguido', () => {
    const a = analisar({
      'app/x/page.tsx':
        "import { guarda as g } from '@/lib/guarda';\nexport default async function P() { await g(); }",
      'lib/guarda.ts':
        "import { notFound as nf } from 'next/navigation';\nexport function guarda() { nf(); }",
    });
    expect(a.modulos.has('app/x/page.tsx')).toBe(true);
  });

  it('import só de tipo, import sem chamada e chamada de membro não contam', () => {
    const a = analisar({
      'lib/guarda.ts': `${NEXT}export type G = 1;\nexport function guarda() { notFound(); }`,
      'app/tipo/page.tsx': "import type { G } from '@/lib/guarda';\nexport default function P() {}",
      'app/valor/page.tsx':
        "import { guarda } from '@/lib/guarda';\nexport default function P() { return guarda; }",
      'app/membro/page.tsx':
        "import { guarda } from '@/lib/guarda';\nexport default function P() { obj.guarda(); }",
    });
    expect([...a.modulos]).toEqual(['lib/guarda.ts']);
  });

  it('erro por excesso aceito: um export qualquer de um módulo que dá 404 conta', () => {
    const a = analisar({
      'lib/guarda.ts': `${NEXT}export function guarda() { notFound(); }\nexport function formata() { return 1; }`,
      'app/x/page.tsx':
        "import { formata } from '@/lib/guarda';\nexport default function P() { formata(); }",
    });
    expect(a.modulos.has('app/x/page.tsx')).toBe(true);
  });

  it('LIMITE declarado: reexportação, namespace e chamada dinâmica escapam', () => {
    const a = analisar({
      'lib/guarda.ts': `${NEXT}export function guarda() { notFound(); }`,
      'lib/indice.ts': "export { guarda } from './guarda';",
      'app/reexp/page.tsx':
        "import { guarda } from '@/lib/indice';\nexport default function P() { guarda(); }",
      'app/ns/page.tsx':
        "import * as g from '@/lib/guarda';\nexport default function P() { g.guarda(); }",
      'app/din/page.tsx':
        "export default async function P() { (await import('@/lib/guarda')).guarda(); }",
    });
    expect([...a.modulos]).toEqual(['lib/guarda.ts']);
  });
});

describe('E1-ERR-2 — loading.tsx que envolve o arquivo de rota', () => {
  const existentes = new Set(['/app/loading.tsx', '/app/a/loading.tsx', '/app/a/b/loading.tsx']);
  const existe = (p: string) => existentes.has(p.split('\\').join('/'));

  it('página: o próprio segmento e os ancestrais', () => {
    expect(loadingsAcima('/app', 'a/b/page.tsx', existe)).toEqual(['a/b', 'a', '.']);
  });

  it('layout: só os ancestrais (o loading do mesmo segmento fica dentro do layout)', () => {
    expect(loadingsAcima('/app', 'a/b/layout.tsx', existe)).toEqual(['a', '.']);
  });
});
