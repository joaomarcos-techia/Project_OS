/**
 * Etapa 1 (E1-ERR-2) — quem pode dar 404 (`notFound()`), direta ou indiretamente.
 *
 * Usado pelas travas da HTTP-001 (`src/app/not-found-status.test.ts`) e da cobertura de `loading.tsx`
 * (`src/app/loading-coverage.test.ts`). Antes, as duas procuravam o texto `notFound()` só na própria página e não
 * viam o 404 dado por um helper (ex.: `guardAdminAccess()` em todas as páginas do admin).
 *
 * Como funciona (análise de texto, sem compilar):
 * 1. Tira os comentários de cada módulo, para um `notFound()` citado num comentário não contar.
 * 2. Um módulo "dá 404" se chama `notFound` importado de `next/navigation`, ou usa qualquer export de um
 *    módulo que dá 404 (importado por caminho relativo ou `@/`), seja por chamada `x(` ou como elemento JSX
 *    `<X />`. Repete até o conjunto parar de crescer (ponto fixo), o que cobre helper que chama helper.
 * 3. A granularidade é o módulo: se um módulo dá 404, TODOS os exports dele contam como helpers. O erro por
 *    excesso é aceito; o que não pode é deixar passar.
 *
 * Limites declarados (escapam da detecção):
 * - reexportação (`export { x } from './y'` ou `export * from`): o módulo que reexporta não é seguido;
 * - import de namespace (`import * as g from`) e chamada por membro (`g.guardAdminAccess()`);
 * - chamada dinâmica: `await import(...)`, função guardada em variável ou passada como valor e chamada depois;
 * - alias de import (`import { guardAdminAccess as g }`) É seguido;
 * - literal de regex com `//` ou `/*` dentro pode confundir a remoção de comentários.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';

const EXTENSOES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

/** Remove comentários `//` e `/* *\/`, preservando strings e template literals (e as quebras de linha). */
export function semComentarios(fonte: string): string {
  let out = '';
  let i = 0;
  const n = fonte.length;
  while (i < n) {
    const c = fonte[i];
    const prox = fonte[i + 1];
    if (c === '/' && prox === '/') {
      while (i < n && fonte[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && prox === '*') {
      i += 2;
      while (i < n && !(fonte[i] === '*' && fonte[i + 1] === '/')) {
        if (fonte[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const fim = c;
      out += c;
      i++;
      while (i < n && fonte[i] !== fim) {
        if (fonte[i] === '\\') {
          out += fonte.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (fim !== '`' && fonte[i] === '\n') break;
        out += fonte[i];
        i++;
      }
      if (i < n) out += fonte[i];
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

interface Import {
  /** Nome local usado na chamada. */
  local: string;
  /** Nome exportado pelo módulo de origem (`default` para import padrão). */
  importado: string;
  /** Especificador como escrito (`next/navigation`, `../_lib/guard`, `@/lib/x`). */
  especificador: string;
}

const RE_IMPORT = /import\s+(type\s+)?([^;'"]*?)\s+from\s+['"]([^'"]+)['"]/gu;

function importsDe(codigo: string): Import[] {
  const out: Import[] = [];
  for (const m of codigo.matchAll(RE_IMPORT)) {
    if (m[1]) continue; // `import type` não executa nada
    const clausula = m[2] ?? '';
    const especificador = m[3] ?? '';
    const chaves = /\{([^}]*)\}/u.exec(clausula);
    if (chaves) {
      for (const parte of (chaves[1] ?? '').split(',')) {
        const p = parte.trim();
        if (!p || p.startsWith('type ')) continue;
        const [importado, local] = p.split(/\s+as\s+/u).map((s) => s.trim());
        if (importado) out.push({ importado, local: local ?? importado, especificador });
      }
    }
    const padrao = /^\s*([A-Za-z_$][\w$]*)\s*(,|$)/u.exec(clausula);
    if (padrao?.[1]) out.push({ importado: 'default', local: padrao[1], especificador });
  }
  return out;
}

/**
 * Esvazia o conteúdo de strings com aspas simples ou duplas (`'notFound()'` não é chamada). Template literals
 * ficam como estão, porque `${...}` pode conter uma chamada de verdade (excesso aceito).
 */
function semStrings(codigo: string): string {
  return codigo.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/gu, (s) => `${s[0]}${s[0]}`);
}

/**
 * Uso que executa o import: chamada `Nome(` ou elemento JSX `<Nome` seguido de espaço, `/` ou `>` (um server
 * component que dá `notFound()` renderizado dentro da página também dá 404).
 */
function chama(codigo: string, nome: string): boolean {
  const escapado = nome.replace(/\$/gu, '\\$');
  const chamada = new RegExp(`(?<![\\w$.])${escapado}\\s*\\(`, 'u');
  const jsx = new RegExp(`<${escapado}(?=[\\s/>])`, 'u');
  return chamada.test(codigo) || jsx.test(codigo);
}

/** Resolve um especificador relativo ou `@/` para uma chave de `fontes` (caminho posix a partir de `src/`). */
export function resolverEspecificador(
  de: string,
  especificador: string,
  existe: (chave: string) => boolean,
): string | undefined {
  let base: string;
  if (especificador.startsWith('@/')) base = especificador.slice(2);
  else if (especificador.startsWith('.'))
    base = posix.join(dirname(de).split('\\').join('/'), especificador);
  else return undefined;
  for (const ext of EXTENSOES) {
    if (existe(base + ext)) return base + ext;
  }
  return undefined;
}

export interface Analise404 {
  /** Módulos (chave = caminho posix a partir de `src/`) que podem dar `notFound()`. */
  modulos: ReadonlySet<string>;
  /** Nomes exportados por módulos que dão 404 e não são page/layout/route: os helpers descobertos. */
  helpers: ReadonlySet<string>;
}

const RE_EXPORT_NOMEADO =
  /export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gu;
const RE_EXPORT_LISTA = /export\s*\{([^}]*)\}(?!\s*from)/gu;

function exportsDe(codigo: string): string[] {
  const nomes = [...codigo.matchAll(RE_EXPORT_NOMEADO)].map((m) => m[1] ?? '');
  for (const m of codigo.matchAll(RE_EXPORT_LISTA)) {
    for (const parte of (m[1] ?? '').split(',')) {
      const [, exportado] = parte.trim().split(/\s+as\s+/u);
      const nome = (exportado ?? parte.trim().split(/\s+/u)[0] ?? '').trim();
      if (nome) nomes.push(nome);
    }
  }
  return nomes.filter(Boolean);
}

const ARQUIVO_DE_ROTA = /(^|\/)(page|layout|route|template|default)\.tsx?$/u;

/**
 * Analisa um conjunto de fontes (chave = caminho posix a partir de `src/`, valor = código) e devolve os módulos que
 * dão 404 e os helpers descobertos, por ponto fixo.
 */
export function analisar404(fontes: ReadonlyMap<string, string>): Analise404 {
  const codigos = new Map<string, string>();
  const imports = new Map<string, Array<Import & { alvo: string | undefined }>>();
  for (const [chave, fonte] of fontes) {
    const codigo = semComentarios(fonte);
    codigos.set(chave, codigo);
    imports.set(
      chave,
      importsDe(codigo).map((imp) => ({
        ...imp,
        alvo: resolverEspecificador(chave, imp.especificador, (k) => fontes.has(k)),
      })),
    );
  }

  const modulos = new Set<string>();
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const [chave, codigoComStrings] of codigos) {
      if (modulos.has(chave)) continue;
      const codigo = semStrings(codigoComStrings);
      const da404 = (imports.get(chave) ?? []).some((imp) => {
        const doNext = imp.especificador === 'next/navigation' && imp.importado === 'notFound';
        const deHelper = imp.alvo !== undefined && modulos.has(imp.alvo);
        return (doNext || deHelper) && chama(codigo, imp.local);
      });
      if (da404) {
        modulos.add(chave);
        mudou = true;
      }
    }
  }

  const helpers = new Set<string>();
  for (const chave of modulos) {
    if (ARQUIVO_DE_ROTA.test(chave)) continue;
    for (const nome of exportsDe(codigos.get(chave) ?? '')) helpers.add(nome);
  }
  return { modulos, helpers };
}

/** Teste, spec, declaração de tipos e o suporte de teste (`src/lib/test/`) ficam fora da análise. */
const FORA_DA_ANALISE = /(\.(test|spec)\.tsx?$)|(\.d\.ts$)|(^lib\/test\/)/u;

/** Lê as fontes `.ts`/`.tsx` de `srcDir` que não são teste, com chave = caminho posix a partir de `srcDir`. */
export function lerFontes(srcDir: string): Map<string, string> {
  const fontes = new Map<string, string>();
  const visitar = (dir: string) => {
    for (const entrada of readdirSync(dir)) {
      const completo = join(dir, entrada);
      if (statSync(completo).isDirectory()) {
        visitar(completo);
        continue;
      }
      const chave = relative(srcDir, completo).split(sep).join('/');
      if (!/\.tsx?$/u.test(chave) || FORA_DA_ANALISE.test(chave)) continue;
      fontes.set(chave, readFileSync(completo, 'utf8'));
    }
  };
  visitar(srcDir);
  return fontes;
}

/**
 * Segmentos (caminho posix a partir de `src/app`, `.` para a raiz) com `loading.tsx` que envolvem o arquivo de rota.
 * Para uma página, contam o próprio segmento e os ancestrais. Para um layout, só os ancestrais: o `loading.tsx` do
 * mesmo segmento fica DENTRO do layout e não adianta o status dele.
 */
export function loadingsAcima(
  appDir: string,
  arquivoRel: string,
  existe: (p: string) => boolean,
): string[] {
  const segmentos = arquivoRel.split('/').slice(0, -1);
  const ehLayout = /(^|\/)layout\.tsx?$/u.test(arquivoRel);
  const ate = ehLayout ? segmentos.length - 1 : segmentos.length;
  const achados: string[] = [];
  for (let k = ate; k >= 0; k--) {
    const seg = segmentos.slice(0, k).join('/');
    if (existe(join(appDir, seg, 'loading.tsx'))) achados.push(seg || '.');
  }
  return achados;
}
