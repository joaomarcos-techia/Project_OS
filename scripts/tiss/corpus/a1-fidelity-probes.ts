/**
 * A1 (29/11/2026) — sondas de fidelidade do texto clínico para validadores externos. Dados 100% fictícios.
 *
 * Para cada sonda grava dois arquivos com o MESMO conteúdo:
 *  - `<id>.literal.xml`: o arquivo do gerador (texto íntegro, hash pela regra literal da ANS, item 148);
 *  - `<id>.decoded.xml`: controle negativo, com o hash calculado sobre o valor decodificado.
 * Um validador que siga a regra da ANS aceita o primeiro e acusa o hash do segundo.
 *
 *   npx tsx scripts/tiss/corpus/a1-fidelity-probes.ts <pasta de saída>
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import {
  consultaBatch,
  consultaGuide,
  sadtBatch,
  sadtGuide,
  sadtItem,
} from '../../../src/contexts/health-insurance/tiss/corpus/fixtures';
import {
  buildLoteGuiasMessage,
  type LoteGuiasInput,
} from '../../../src/contexts/health-insurance/tiss/messages/lote-guias';
import { verifyEpilogueHash } from '../../../src/contexts/health-insurance/tiss/xml/hash-verify';
import { readTissXml, textAt } from '../../../src/contexts/health-insurance/tiss/xml/reader';

const out = process.argv[2];
if (!out) {
  console.error('uso: a1-fidelity-probes.ts <pasta de saída>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const probes: Array<{
  id: string;
  field: string;
  path: string;
  text: string;
  input: LoteGuiasInput;
}> = [
  {
    id: 'A1-consulta-observacao',
    field: 'observacao (consulta)',
    path: 'prestadorParaOperadora/loteGuias/guiasTISS/guiaConsulta/observacao',
    text: 'SpO2 < 90% em ar ambiente & dispneia; glicemia > 200 mg/dL',
    input: consultaBatch([
      consultaGuide(1, {
        observacao: 'SpO2 < 90% em ar ambiente & dispneia; glicemia > 200 mg/dL',
      }),
    ]),
  },
  {
    id: 'A1-sadt-indicacao-clinica',
    field: 'indicacaoClinica (SP/SADT)',
    path: 'prestadorParaOperadora/loteGuias/guiasTISS/guiaSP-SADT/dadosSolicitacao/indicacaoClinica',
    text: 'Hb <7 g/dL; dose < 5 mg/kg & reavaliar se PA > 140/90',
    input: sadtBatch([
      sadtGuide(1, {
        solicitacao: {
          dataSolicitacao: '2026-10-30',
          caraterAtendimento: '1',
          indicacaoClinica: 'Hb <7 g/dL; dose < 5 mg/kg & reavaliar se PA > 140/90',
        },
      }),
    ]),
  },
  {
    id: 'A1-sadt-descricao-procedimento',
    field: 'descricaoProcedimento (SP/SADT)',
    path: 'prestadorParaOperadora/loteGuias/guiasTISS/guiaSP-SADT/procedimentosExecutados/procedimentoExecutado/procedimento/descricaoProcedimento',
    text: 'Sessão > 30 min & reavaliação <quinzenal>',
    input: sadtBatch([
      sadtGuide(1, {
        procedimentos: [sadtItem(1, { descricao: 'Sessão > 30 min & reavaliação <quinzenal>' })],
      }),
    ]),
  },
];

// XSD oficial (libxml2 via xmllint-wasm) quando o motor estiver disponível, carregado como no validate-xsd.ts.
type XmllintModule = {
  validateXML(o: {
    xml: { fileName: string; contents: Buffer };
    schema: { fileName: string; contents: Buffer };
    preload: Array<{ fileName: string; contents: Buffer }>;
  }): Promise<{ valid: boolean; errors: Array<{ message: string }> }>;
};
const SCHEMA_DIR = path.join(process.cwd(), 'src/contexts/health-insurance/tiss/schemas/4.03.00');
const xsds = readdirSync(SCHEMA_DIR)
  .filter((f) => f.endsWith('.xsd'))
  .map((f) => ({ fileName: f, contents: readFileSync(path.join(SCHEMA_DIR, f)) }));
const rootSchema = xsds.find((x) => x.fileName === 'tissV4_03_00.xsd')!;
const xmllint = process.env.TISS_XMLLINT_WASM_DIR
  ? (createRequire(path.join(process.env.TISS_XMLLINT_WASM_DIR, 'package.json'))(
      'xmllint-wasm',
    ) as XmllintModule)
  : null;
const xsd = xmllint
  ? async (x: { fileName: string; bytes: Buffer }) => {
      const r = await xmllint.validateXML({
        xml: { fileName: x.fileName, contents: x.bytes },
        schema: rootSchema,
        preload: xsds.filter((s) => s !== rootSchema),
      });
      return {
        valid: r.valid,
        engine: 'xmllint-wasm (libxml2)',
        errors: r.errors.slice(0, 3).map((e) => e.message.trim().slice(0, 240)),
      };
    }
  : null;

const report = [];
for (const p of probes) {
  const built = buildLoteGuiasMessage(p.input);
  const check = verifyEpilogueHash(built.bytes);
  const readBack = textAt(readTissXml(built.bytes), p.path);
  const xsdResult = xsd ? await xsd({ fileName: `${p.id}.xml`, bytes: built.bytes }) : null;
  writeFileSync(path.join(out, `${p.id}.literal.xml`), built.bytes);
  writeFileSync(
    path.join(out, `${p.id}.decoded.xml`),
    Buffer.from(built.xml.replace(built.hash, check.computedDecoded), 'latin1'),
  );
  report.push({
    id: p.id,
    field: p.field,
    original: p.text,
    readBack,
    identical: readBack === p.text,
    literalHash: built.hash,
    decodedHash: check.computedDecoded,
    hashDependsOnConvention: built.hashDependsOnConvention,
    selfCheck: check.convention,
    xsdLibxml2: xsdResult
      ? { valid: xsdResult.valid, engine: xsdResult.engine, errors: xsdResult.errors }
      : 'não executado',
  });
}
writeFileSync(path.join(out, 'PROBES.json'), `${JSON.stringify(report, null, 2)}\n`);
for (const r of report) {
  const x = typeof r.xsdLibxml2 === 'string' ? r.xsdLibxml2 : r.xsdLibxml2.valid;
  console.log(
    `${r.id}: íntegro=${r.identical} autoconferência=${r.selfCheck} depende=${r.hashDependsOnConvention} xsd=${x}`,
  );
}
const failed = report.some(
  (r) =>
    !r.identical ||
    r.selfCheck !== 'literal' ||
    (typeof r.xsdLibxml2 !== 'string' && !r.xsdLibxml2.valid),
);
process.exit(failed ? 1 : 0);
