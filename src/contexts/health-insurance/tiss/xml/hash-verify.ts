/**
 * Conferência independente do hash do epílogo a partir do TEXTO do arquivo,
 * sem usar a árvore que o gerou. Serve para provar que o hash gravado bate com
 * o conteúdo (corpus de validação, P13) e, depois, para conferir arquivos que
 * chegam da operadora (demonstrativos, P9.5).
 *
 * Regra (Componente Organizacional 202609, item 148): MD5 em hexadecimal da
 * concatenação do conteúdo LITERAL das tags (como está no arquivo, com as
 * entidades), da esquerda para a direita, em ISO-8859-1, sem o epílogo. O
 * cálculo sobre o valor decodificado também é feito, porque há operadoras e
 * bibliotecas que o usam (ver `hash.ts`):
 *  - arquivo do PRÓPRIO Qoro (padrão, `accept: 'literal'`): só a regra da ANS vale;
 *  - arquivo RECEBIDO de operadora (`accept: 'any'`): vale qualquer das duas, e o
 *    resultado diz qual bateu. Nos dois casos, conteúdo alterado não bate.
 *
 * Limites conhecidos, aceitáveis para o Padrão TISS: não trata CDATA nem DTD
 * (o padrão não usa); remove comentários e instruções de processamento; ignora
 * conteúdo só de espaço (indentação; o documento técnico da ANS manda
 * desconsiderá-lo).
 */
import { createHash } from 'node:crypto';

import type { TissHashConvention } from './hash';

export interface EpilogueHashCheck {
  /** Hash gravado no epílogo, ou `null` se não houver. */
  declared: string | null;
  /** Hash recalculado pela regra da ANS (conteúdo literal). */
  computed: string;
  /** Hash recalculado sobre o valor decodificado (só informativo para arquivo próprio). */
  computedDecoded: string;
  /** Convenção que bateu (`literal` tem precedência), ou `null`. */
  convention: TissHashConvention | null;
  matches: boolean;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/gu, (_, e: string) => {
    if (e.startsWith('#x')) return String.fromCodePoint(Number.parseInt(e.slice(2), 16));
    if (e.startsWith('#')) return String.fromCodePoint(Number(e.slice(1)));
    return NAMED_ENTITIES[e]!;
  });
}

const md5Latin1 = (s: string) => createHash('md5').update(Buffer.from(s, 'latin1')).digest('hex');

const EPILOGUE = /<(?:[\w.-]+:)?epilogo\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?epilogo\s*>/u;
const HASH = /<(?:[\w.-]+:)?hash\b[^>]*>([^<]*)<\//u;

export function verifyEpilogueHash(
  bytes: Uint8Array,
  options: { accept?: 'literal' | 'any' } = {},
): EpilogueHashCheck {
  const text = Buffer.from(bytes)
    .toString('latin1')
    .replace(/<\?[\s\S]*?\?>/gu, '')
    .replace(/<!--[\s\S]*?-->/gu, '');
  const epilogue = EPILOGUE.exec(text);
  const declared = epilogue ? (HASH.exec(epilogue[1]!)?.[1]?.trim().toLowerCase() ?? null) : null;
  const content = epilogue
    ? text.slice(0, epilogue.index) + text.slice(epilogue.index + epilogue[0].length)
    : text;

  const literals: string[] = [];
  for (const m of content.matchAll(/>([^<]+)</gu)) {
    if (m[1]!.trim() === '') continue;
    literals.push(m[1]!);
  }
  const computed = md5Latin1(literals.join(''));
  const computedDecoded = md5Latin1(literals.map(decodeEntities).join(''));
  const convention: TissHashConvention | null =
    declared === null
      ? null
      : declared === computed
        ? 'literal'
        : options.accept === 'any' && declared === computedDecoded
          ? 'decoded'
          : null;
  return { declared, computed, computedDecoded, convention, matches: convention !== null };
}
