import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { EPILOGUE_ELEMENT, hashDependsOnConvention, tissEpilogueHash } from './hash';
import { verifyEpilogueHash } from './hash-verify';
import { readTissXml, textAt } from './reader';
import {
  escapeTissText,
  leaf,
  leafLiteralsInOrder,
  leafValuesInOrder,
  node,
  serializeDocument,
  TISS_NAMESPACE,
  TissEncodingError,
  toLatin1Bytes,
} from './tree';

const message = node('mensagemTISS', [
  node('cabecalho', [leaf('tipoTransacao', 'ENVIO_LOTE_GUIAS'), leaf('Padrao', '4.03.00')]),
  node('prestadorParaOperadora', [
    node('loteGuias', [leaf('numeroLote', '12'), leaf('observacao', 'João & Cia <ok>')]),
    leaf('opcional', undefined),
    leaf('vazio', ''),
  ]),
  node(EPILOGUE_ELEMENT, [leaf('hash', 'x'.repeat(32))]),
]);

const md5 = (s: string) => createHash('md5').update(Buffer.from(s, 'latin1')).digest('hex');

/**
 * Cálculo INDEPENDENTE do hash pela regra da ANS (Componente Organizacional 202609, item 148), a partir do texto
 * serializado: remove a declaração e o epílogo, apaga as tags e usa o conteúdo LITERAL (sem decodificar entidades) em
 * latin1. Se o gerador e esta leitura do texto discordarem, um dos dois está errado.
 */
function independentLiteralHash(xml: string): string {
  const text = xml
    .replace(/^<\?xml[^>]*\?>/u, '')
    .replace(/<ans:epilogo>[\s\S]*<\/ans:epilogo>/u, '')
    .replace(/<[^>]+>/gu, '');
  return md5(text);
}

describe('árvore XML TISS', () => {
  it('serializa compacto, com namespace TISS e declaração ISO-8859-1', () => {
    const xml = serializeDocument(message);
    expect(xml.startsWith('<?xml version="1.0" encoding="ISO-8859-1"?>')).toBe(true);
    expect(xml).toContain(`<ans:mensagemTISS xmlns:ans="${TISS_NAMESPACE}">`);
    expect(xml).not.toMatch(/>\s+</u);
  });

  it('A1: o texto vai ÍNTEGRO; só `&` e `<` viram entidade (obrigatório no XML) e `>` fica cru', () => {
    const xml = serializeDocument(message);
    expect(xml).toContain('<ans:observacao>João &amp; Cia &lt;ok></ans:observacao>');
    expect(xml).not.toContain('João e Cia');
    expect(xml).not.toContain('&gt;');
  });

  it('não emite opcional ausente nem elemento vazio', () => {
    const xml = serializeDocument(message);
    expect(xml).not.toContain('opcional');
    expect(xml).not.toContain('vazio');
  });

  it('recusa caractere fora do ISO-8859-1, apontando o campo (nunca troca em silêncio)', () => {
    const bad = node('mensagemTISS', [node('dados', [leaf('nome', 'Zoë 😀')])]);
    expect(() => serializeDocument(bad)).toThrow(TissEncodingError);
    expect(() => serializeDocument(bad)).toThrow(/\/mensagemTISS\/dados\/nome.*U\+1F600/u);
    // Sinal clínico fora do latin1: erro claro para correção supervisionada, nunca "<=" ou "(".
    const le = node('mensagemTISS', [node('dados', [leaf('indicacaoClinica', 'SpO2 ≤ 90%')])]);
    expect(() => serializeDocument(le)).toThrow(/indicacaoClinica.*U\+2264/u);
  });

  it('bytes em latin1: "ã" vira um byte só (0xE3)', () => {
    const bytes = toLatin1Bytes(serializeDocument(message));
    expect(bytes.includes(Buffer.from([0xe3]))).toBe(true);
    expect(bytes.includes(Buffer.from('ã', 'utf8'))).toBe(false);
  });

  it('valores das folhas: os recebidos, sem nenhuma troca; literais: como estão no arquivo', () => {
    const skip = new Set([EPILOGUE_ELEMENT]);
    expect(leafValuesInOrder(message, skip)).toEqual([
      'ENVIO_LOTE_GUIAS',
      '4.03.00',
      '12',
      'João & Cia <ok>',
    ]);
    expect(leafLiteralsInOrder(message, skip)).toEqual([
      'ENVIO_LOTE_GUIAS',
      '4.03.00',
      '12',
      'João &amp; Cia &lt;ok>',
    ]);
  });

  it('escape: `]]>` é a única situação em que `>` vira entidade', () => {
    expect(escapeTissText('a ]]> b > c')).toBe('a ]]&gt; b > c');
  });
});

describe('A1 — fidelidade do texto clínico (regressão)', () => {
  const clinical = [
    'SpO2 < 90%',
    'Glicemia > 200 mg/dL',
    'Dose < 5 mg',
    'A & B',
    'PA 140/90 & FC > 100 <revisar>',
    'Hb <7 g/dL; plaquetas >= 100.000',
    'aspas "duplas" e \'simples\' & ]]> fim',
    'Paciente refere dor > 7/10 há 3 dias & febre',
  ];

  it.each(clinical)(
    '"%s" chega idêntico a quem lê o XML e o hash confere pela regra da ANS',
    (text) => {
      const doc = node('mensagemTISS', [
        node('cabecalho', [leaf('Padrao', '4.03.00')]),
        node('dados', [leaf('indicacaoClinica', text)]),
      ]);
      const hash = tissEpilogueHash(doc);
      const full = node('mensagemTISS', [
        ...doc.children!,
        node(EPILOGUE_ELEMENT, [leaf('hash', hash)]),
      ]);
      const bytes = toLatin1Bytes(serializeDocument(full));
      // 1. o valor lido de volta é exatamente o original (nenhum caractere trocado, removido ou acrescentado);
      expect(textAt(readTissXml(bytes), 'dados/indicacaoClinica')).toBe(text);
      // 2. o hash gravado é o do conteúdo literal do arquivo, conferido sem a árvore que o gerou;
      expect(hash).toBe(independentLiteralHash(bytes.toString('latin1')));
      expect(verifyEpilogueHash(bytes)).toMatchObject({ matches: true, convention: 'literal' });
      // 3. o sinal de dependência de convenção acende só com `&` ou `<`.
      expect(hashDependsOnConvention(doc)).toBe(/[&<]/u.test(text));
    },
  );
});

describe('hash do epílogo', () => {
  it('é o MD5 hexadecimal do conteúdo LITERAL concatenado em latin1, sem o epílogo (item 148)', () => {
    const expected = md5('ENVIO_LOTE_GUIAS4.03.0012João &amp; Cia &lt;ok>');
    expect(tissEpilogueHash(message)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{32}$/u);
  });

  it('a convenção decodificada existe só como escolha explícita e dá outro hash com `&`/`<`', () => {
    expect(tissEpilogueHash(message, 'decoded')).toBe(
      md5('ENVIO_LOTE_GUIAS4.03.0012João & Cia <ok>'),
    );
    expect(tissEpilogueHash(message, 'decoded')).not.toBe(tissEpilogueHash(message));
    expect(hashDependsOnConvention(message)).toBe(true);
  });

  it('confere com o cálculo independente feito sobre o texto serializado', () => {
    expect(tissEpilogueHash(message)).toBe(independentLiteralHash(serializeDocument(message)));
  });

  it('muda quando qualquer valor muda, e não depende do valor atual do hash', () => {
    const other = node('mensagemTISS', [
      node('cabecalho', [leaf('tipoTransacao', 'ENVIO_LOTE_GUIAS'), leaf('Padrao', '4.03.00')]),
      node('prestadorParaOperadora', [
        node('loteGuias', [leaf('numeroLote', '13'), leaf('observacao', 'João & Cia <ok>')]),
      ]),
      node(EPILOGUE_ELEMENT, [leaf('hash', 'y'.repeat(32))]),
    ]);
    expect(tissEpilogueHash(other)).not.toBe(tissEpilogueHash(message));
  });
});
