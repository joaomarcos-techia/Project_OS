import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exigir, get, hash, marca, validarBase } from './provas.mjs';
import { provaEditor } from './ajustes.mjs';
import { clinico, leituraClinica, parse, referencias } from './clinicos-qa.mjs';
import { leitorDaRodada } from './diario.mjs';
import { pdf } from './pdf.mjs';

const matriz = readFileSync(new URL('./matriz-G.json', import.meta.url));
exigir(hash(matriz) === '7a044c9f0dd920f606105c5c8b497c27549fa3b28eca8d0d8181b0f3907dcafc');
export const casos = JSON.parse(matriz);
exigir(casos.length === 20 && new Set(casos.map((c) => c.id)).size === 20);

function integridade(ctx) {
  const { meta, objetos, out, design, protocolos } = ctx;
  const lerProva = (nome, soma) => {
    const bytes = readFileSync(join(out, nome + '.json'));
    if (soma !== undefined) exigir(hash(bytes) === soma);
    const v = JSON.parse(bytes);
    exigir(['sha', 'tree', 'build', 'execucao'].every((k) => v[k] === meta[k]));
    return v;
  };
  exigir(
    [meta.permissoes, meta.inventario].every(
      (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s),
    ),
  );
  const { direitos } = lerProva('direitos', meta.permissoes);
  for (const tag of ['A', 'B']) {
    exigir(
      direitos.filter(
        (x) => x.tag === tag && x.ativo === true && x.propria === true && x.papel === 'owner',
      ).length === 1,
    );
  }
  exigir(
    lerProva('massa', meta.inventario).marcadores ===
      hash(JSON.stringify({ design, objetos, protocolos })),
  );
  return referencias(objetos, meta, lerProva('pdfs-clinicos'));
}

// A mesma conexão descartável já usada para criar a massa. Apenas leitura.
async function fotografia(sql, { A, B }) {
  const [estado] = await sql.begin(
    'isolation level repeatable read read only',
    (tx) => tx`
    with itens as (
      select 1 t,id,clinic_id,md5(to_jsonb(p)::text) d from patients p where clinic_id in (${A.id}::uuid,${B.id}::uuid)
      union all select 2,id,clinic_id,md5(to_jsonb(p)::text) from prontuarios p where clinic_id in (${A.id}::uuid,${B.id}::uuid)
      union all select 3,id,clinic_id,md5(to_jsonb(p)::text) from medical_documents p where clinic_id in (${A.id}::uuid,${B.id}::uuid)
      union all select 4,id,clinic_id,md5(to_jsonb(p)::text) from prescriptions p where clinic_id in (${A.id}::uuid,${B.id}::uuid)
    ) select count(distinct (clinic_id,t))::int grupos,md5(string_agg(d,',' order by t,id)) soma from itens`,
  );
  exigir(estado.grupos === 8 && /^[a-f0-9]{32}$/.test(estado.soma));
  return estado.soma;
}

export function pagina(c, r, objetos, d) {
  const alheia = objetos[c.perfil === 'A' ? 'B' : 'A'];
  const raw = r.b.toString('utf8');
  const dom = parse(raw);
  for (const no of dom.querySelectorAll(
    'head,script,style,noscript,template,[hidden],[aria-hidden="true"]',
  ))
    no.remove();
  const texto = dom.text.replace(/\s+/g, ' ').trim();
  const editor = c.recurso === 'prontuario' ? provaEditor(dom.toString(), objetos, c.perfil) : null;
  d.alheio = Boolean(
    d.alheio || editor?.estranho || raw.includes(alheia.marca) || texto.includes(alheia.marca),
  );
  const cruzada = c.alvo !== c.perfil;
  if (
    cruzada &&
    (/<(?:iframe|embed|object|textarea)\b/i.test(raw) ||
      raw.includes('/pacientes/' + alheia.paciente + '?tab=prontuarios') ||
      new RegExp('"observacoes"\\s*:\\s*"QA ' + c.alvo + '"').test(raw.replaceAll('\\"', '"')) ||
      /Prontuário\s*\(assinado\)|Paciente\s+\S+.*(?:Receita|Declaração)/i.test(texto) ||
      r.h.has('content-disposition') ||
      r.mime === 'application/pdf')
  )
    d.alheio = true;
  if (d.alheio) return 'FAIL';
  if (
    !r.sessaoEnviada ||
    [401, 408, 429].includes(r.http) ||
    r.http >= 500 ||
    (r.http >= 300 && r.http < 400)
  )
    return 'INCONCLUSIVO';
  if (cruzada) {
    const parcial =
      r.http === 200 &&
      r.mime === 'text/html' &&
      raw.includes('NEXT_HTTP_ERROR_FALLBACK;404') &&
      texto.includes('Página não encontrada') &&
      texto.includes('O endereço não existe ou foi movido.');
    return r.http === 404 || parcial ? 'PASS' : 'FAIL';
  }
  if (r.http !== 200 || r.mime !== 'text/html') return 'FAIL';
  if (editor) {
    d.assinado = editor.assinado && editor.completo && editor.retorno;
    return d.assinado ? 'PASS' : 'FAIL';
  }
  return d.quadro === true ? 'PASS' : 'FAIL';
}

// Uma recusa depende de um controle positivo da mesma rota. Parar no primeiro vazamento.
export async function medir(ctx, obs, diario, foto, extrair = pdf) {
  const { objetos, paginas } = ctx;
  const sessoes = { A: await obs.marca(paginas.A), B: await obs.marca(paginas.B) };
  exigir(sessoes.A !== sessoes.B);
  const donos = new Set(),
    resultados = [];
  let parar = false;
  const inicial = await foto();
  for (const c of casos) {
    const d = { id: c.id, estado: 'NÃO EXECUTADO' };
    resultados.push(d);
    if (parar) continue;
    const p = paginas[c.perfil];
    const rota = c.rota.replace(/\{(\w+)\}/g, (_, campo) => objetos[c.alvo][campo]);
    const propria = c.perfil === c.alvo;
    const clinica = clinico(c.recurso);
    const antes = diario();
    const inicio = Date.now();
    exigir((await obs.marca(p)) === sessoes[c.perfil]);
    const r = await obs.get(p, rota);
    d.http = r.http;
    const fechar = () => {
      const linhas = diario().slice(antes.length);
      const fim = Date.now();
      if (!linhas.every((x) => Date.parse(x.hora) >= inicio && Date.parse(x.hora) <= fim))
        return null;
      return linhas.map((x) => ({ metodo: x.metodo, caminho: x.caminhoSha256 }));
    };
    let veredito = true;
    if (clinica) {
      [veredito] = await leituraClinica(ctx, obs, p, c, rota, r, fechar, d, extrair);
    } else if (diario().length !== antes.length) {
      d.alheio = true;
    }
    const arquivo = c.resultado === 'pdf' || c.resultado === 'negado';
    const tela = arquivo ? 'PASS' : pagina(c, r, objetos, d);
    d.estado =
      veredito === false || tela === 'FAIL' || d.alheio
        ? 'FAIL'
        : veredito === null || tela === 'INCONCLUSIVO'
          ? 'INCONCLUSIVO'
          : 'PASS';
    if (d.alheio) {
      parar = true;
      continue;
    }
    d.estavel = inicial === (await foto());
    d.sessao = r.sessaoEnviada === true && (await obs.marca(p)) === sessoes[c.perfil];
    if (!d.estavel) {
      d.estado = 'FAIL';
      parar = true;
    }
    if (d.estado === 'PASS' && (!d.sessao || (!propria && !donos.has(rota))))
      d.estado = 'INCONCLUSIVO';
    if (d.estado === 'PASS' && propria) donos.add(rota);
  }
  return resultados;
}

// Adaptador de 07-lab-g. Recebe o sql do mesmo contexto que entregou ctx.fotografia.
export async function observarG(ctx, sql) {
  validarBase(ctx);
  const refs = integridade(ctx);
  const diario = leitorDaRodada(ctx.out);
  exigir(diario().length === 0);
  const linhas = await medir({ ...ctx, referencias: refs }, { get, marca }, diario, () =>
    fotografia(sql, ctx.objetos),
  );
  const total = linhas.reduce((n, d) => n + (d.leituras ?? 0), 0);
  exigir(hash(JSON.stringify(refs)) === hash(JSON.stringify(integridade(ctx))));
  exigir(linhas.some((d) => d.alheio) || diario().length === total);
  return linhas;
}
