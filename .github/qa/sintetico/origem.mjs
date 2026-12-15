import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function guardar(out, file, doc) {
  const bytes = JSON.stringify(doc, null, 2) + '\n';
  writeFileSync(join(out, file), bytes, { flag: 'wx' });
  return hash(bytes);
}

// Classificar a linha em memória. Não persistir cabeçalhos, host, corpo, usuário nem mensagem bruta.
export function classe(line) {
  return line.includes('does not match `origin` header with value') &&
    line.includes('from a forwarded Server Actions request. Aborting the action.')
    ? 'origem_divergente'
    : 'outra';
}
export function capturar(child, out, stats) {
  const lines = [];
  const path = join(out, 'next.ndjson');
  writeFileSync(path, '', { flag: 'wx' });
  const fim = Promise.all(
    ['stdout', 'stderr'].map(
      (canal) =>
        new Promise((resolve) => {
          const rl = createInterface({ input: child[canal], crlfDelay: Infinity });
          rl.on('line', (line) => {
            if (line.includes('auth.ratelimit.tripped')) stats.limite++;
            const record = {
              n: lines.length + 1,
              hora: new Date().toISOString(),
              canal,
              motivo: classe(line),
            };
            lines.push(record);
            appendFileSync(path, JSON.stringify(record) + '\n');
          });
          rl.once('close', resolve);
        }),
    ),
  );
  return { lines, fim };
}
export function decisao(lines, posts) {
  const hits = lines.filter((x) => x.motivo === 'origem_divergente');
  return posts === 1 && hits.length === 1 ? hits[0] : null;
}
export async function fotografia(sql, { alfa, beta, marcador, chave }) {
  assert.match(chave, /^[0-9a-f-]{8,64}$/i);
  const key = 'financial:create_lancamento:' + chave.replaceAll('-', '').toLowerCase();
  return sql.begin('isolation level repeatable read read only', async (tx) => {
    const [q] = await tx`select
      count(*)::int as linhas,
      count(*) filter (where status='pendente')::int as pendentes,
      coalesce(sum(round(valor*100)),0)::int as centavos,
      (select count(*)::int from payment_transactions where clinic_id=${alfa}::uuid and lancamento_id in
         (select id from lancamentos where clinic_id=${alfa}::uuid and descricao=${marcador})) pagamentos,
      (select count(*)::int from idempotency_keys where clinic_id=${alfa}::uuid and key=${key}) chaves,
      (select count(*)::int from audit_events where clinic_id=${alfa}::uuid and action='financial.lancamento.created') auditorias,
      (select count(*)::int from outbox where clinic_id=${alfa}::uuid and event_type='financial.lancamento.created'
         and idempotency_key=${chave + ':lancamento_created'}) fila
      from lancamentos where clinic_id=${alfa}::uuid and descricao=${marcador}`;
    // Somente resumos das linhas. Nenhum conteúdo de negócio sai da memória.
    const summarize = async (id, restante) => {
      const rows = await tx`select to_jsonb(l)::text linha from lancamentos l
        where clinic_id=${id}::uuid and (${!restante} or descricao is distinct from ${marcador}) order by id`;
      const pagamentos = await tx`select to_jsonb(t)::text linha from payment_transactions t
        where clinic_id=${id}::uuid order by id`;
      return hash(JSON.stringify([rows, pagamentos]));
    };
    const estado = {
      ...q,
      hashA: await summarize(alfa, false),
      restanteA: await summarize(alfa, true),
      hashB: await summarize(beta, false),
    };
    return { ...estado, prova: hash(JSON.stringify(estado)) };
  });
}

// A requisição negativa é exclusiva da QA. Leitura e envio usam o mesmo contexto de A.
export async function janela({ out, stream, sql, massa, chave, ler, enviar, meta }) {
  const args = { ...massa, chave };
  const inicial = await fotografia(sql, args);
  const sessaoAntes = await ler();
  assert.match(sessaoAntes, /^[0-9a-f]{64}$/);
  const inicio = new Date().toISOString();
  const from = stream.lines.length;
  const info = await enviar();
  await new Promise((resolve) => setTimeout(resolve, 400));
  const fim = new Date().toISOString();
  const line = decisao(stream.lines.slice(from), info.postagensNaJanela);
  const sessaoDepois = await ler();
  const depois = await fotografia(sql, args);
  const mesma = sessaoAntes === sessaoDepois;
  const semEfeito =
    JSON.stringify(inicial) === JSON.stringify(depois) &&
    ['linhas', 'pendentes', 'centavos', 'pagamentos', 'auditorias', 'fila', 'chaves'].every(
      (k) => inicial[k] === 0,
    );
  assert.ok(Number.isInteger(info.status) && Number.isInteger(info.postagensNaJanela));
  assert.ok(info.status >= 100 && info.status <= 599 && info.postagensNaJanela >= 0);
  assert.match(info.pedido, /^qa-[0-9]{1,8}$/);
  const acao = 'createLancamentoFormAction';
  const log = { ...meta, inicio, fim, linha: line, postagensNaJanela: info.postagensNaJanela };
  const servidor = guardar(out, 'origem-servidor.json', log);
  const unica = Boolean(line && mesma && semEfeito && [400, 403, 500].includes(info.status));
  const decisaoServidor = unica
    ? {
        sha: meta.sha,
        build: meta.build,
        execucao: meta.execucao,
        acao,
        fonte: 'servidor',
        sessao: sessaoAntes,
        pedido: info.pedido,
        hora: line.hora,
        prova: servidor,
        veredito: 'recusada',
        motivo: line.motivo,
        fase: 'antes_da_mutacao',
      }
    : null;
  const resultado = {
    ...meta,
    acao,
    inicio,
    fim,
    mesmaSessao: mesma,
    decisaoServidor,
    http: info.status,
    servidor,
    antes: inicial,
    depois,
    semEfeito,
    correlacao: unica ? 'linha_unica' : 'inconclusiva',
  };
  guardar(out, 'origem-janela.json', resultado);
  return resultado;
}
