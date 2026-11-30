/**
 * Hash do epílogo das mensagens TISS (Componente Organizacional 202609, item 148, p. 49):
 *
 * > "No Padrão TISS o cálculo do hash deve considerar apenas a concatenação do
 * > conteúdo das tags desprezando as tags XML propriamente ditas. O conteúdo das
 * > tags deve ser concatenado e considerado de forma literal, desde o primeiro
 * > caracter à esquerda até o último caracter à direita, sem qualquer inserção,
 * > supressão, modificação ou ajuste, respeitando maiúsculas e minúsculas,
 * > pontuação, acentuação e caracteres especiais [...]. O encoding a ser
 * > utilizado será sempre o ISO-8859-1."
 *
 * "De forma literal": o conteúdo como está ESCRITO no arquivo, com as entidades (`&amp;`, `&lt;`). O documento técnico
 * da ANS sobre o mesmo cálculo (Radar TISS 2011) lista expressamente as "seqüências de escape" entre o que entra sem
 * ajuste. É a leitura do validador web Salutem. Implementações que decodificam o XML antes (a biblioteca Voa `tiss`,
 * parsers DOM) chegam a outro hash quando um texto tem `&` ou `<`: por isso a convenção `decoded` existe, mas só como
 * escolha EXPLÍCITA de uma integração cuja operadora a confirme (pacote B5). O padrão é `literal`.
 *
 * O epílogo em si (onde o hash vai) fica fora do cálculo.
 */
import { createHash } from 'node:crypto';

import { leafLiteralsInOrder, leafValuesInOrder, type XmlElement } from './tree';

export const EPILOGUE_ELEMENT = 'epilogo';

/** `literal`: regra da ANS (item 148), padrão. `decoded`: valor decodificado, só por decisão explícita da integração. */
export type TissHashConvention = 'literal' | 'decoded';

const SKIP = new Set([EPILOGUE_ELEMENT]);

/** MD5 em hexadecimal minúsculo do conteúdo da mensagem, em ISO-8859-1. */
export function tissEpilogueHash(
  message: XmlElement,
  convention: TissHashConvention = 'literal',
): string {
  const parts =
    convention === 'literal'
      ? leafLiteralsInOrder(message, SKIP)
      : leafValuesInOrder(message, SKIP);
  return createHash('md5')
    .update(Buffer.from(parts.join(''), 'latin1'))
    .digest('hex');
}

/**
 * A mensagem tem texto cujo hash depende da convenção (algum `&` ou `<`)? O texto vai íntegro ao arquivo e o hash segue
 * a regra literal da ANS; este sinal só avisa que uma operadora que decodifique antes do cálculo chegaria a outro hash.
 */
export function hashDependsOnConvention(message: XmlElement): boolean {
  return tissEpilogueHash(message, 'literal') !== tissEpilogueHash(message, 'decoded');
}
