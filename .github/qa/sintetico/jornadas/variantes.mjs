import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { atual, limitar } from './controle.mjs';
import {
  exigir,
  ir,
  visivel,
  unico,
  esperar,
  casos,
  resultado,
  seguro,
} from './provas.mjs';
import {
  janelaValida,
  estadoPendente,
  estadoRecuperacao,
  saudeLote,
  reaproveitou,
} from './regras.mjs';

export const medir = (h, id, fn) =>
  h.q.caso(id, casos[id], async (d, etapa) => {
    try {
      return await fn(d, etapa);
    } catch (erro) {
      if (!(erro instanceof ResultadoEnvio)) throw erro;
      return [erro.estado, erro.message];
    }
  });
async function naTela(h, tag, fn) {
  const page = await h.pagina(tag);
  try {
    return await fn(page);
  } finally {
    await h.fechar(page);
  }
}
const PRAZO_POST_MS = 15000;
const PASSO_MS = 100;
const ESTABILIDADE_MS = 500;
const PRAZO_ESTADO_MS = 5000;

class ResultadoEnvio extends Error {
  constructor(estado, motivo) {
    super(motivo);
    this.estado = estado;
  }
}

function conferirEnvio(m) {
  if (!m.pedidos) throw new ResultadoEnvio(false, 'Clique sem POST de envio.');
  if (m.pedidos !== 1 || m.terminais > 1)
    throw new ResultadoEnvio(false, 'Mais de um pedido ou evento terminal no envio.');
  if (m.mensagens > 1) throw new ResultadoEnvio(false, 'Entrega duplicada na caixa.');
  if (m.classeHttp === 5) throw new ResultadoEnvio(false, 'Erro de servidor no envio.');
  if (m.semTerminalNoPrazo || !m.terminais)
    throw new ResultadoEnvio(null, 'POST sem evento terminal no prazo.');
  if (m.mensagens === 0) throw new ResultadoEnvio(false, 'Envio sem entrega na caixa.');
  if (!m.campoVisivel) throw new ResultadoEnvio(false, 'Campo do código ausente após o envio.');
  if (m.contaCorreta === null) throw new ResultadoEnvio(null, 'Leitura da conta incompleta.');
  if (!m.contaCorreta) throw new ResultadoEnvio(false, 'Estado de conta divergente no envio.');
  if (m.cabecalhoMs === null || m.classeHttp !== 2 || (m.requestfailed && !m.falhouAposCabecalho))
    throw new ResultadoEnvio(null, 'Sem confirmação HTTP do envio.');
  if (!m.estavel) throw new ResultadoEnvio(null, 'Sem janela estável para observar a entrega.');

  m.entregaComprovada = true;
}

function contaAposEnvio(z) {
  if (!Number.isSafeInteger(z?.contas)) return null;
  if (z.contas !== 1) return false;
  const campos = [
    'mesma',
    'marcado',
    'pendente',
    'perfil',
    'vinculo',
    'confirmado',
    'login',
    'valido',
    'antigo',
  ];
  if (campos.some((k) => typeof z[k] !== 'boolean')) return null;
  return estadoPendente(z) && z.valido && !z.antigo;
}

export async function observarEnvio(
  p,
  base,
  c,
  botao,
  m,
  interromper = false,
  {
    prazo = PRAZO_POST_MS,
    passo = PASSO_MS,
    estabilidade = ESTABILIDADE_MS,
    agora = () => performance.now(),
    aguardar = esperar,
  } = {},
) {
  const campo = p.locator('#partner-code');
  exigir(c.caixa() === 0 && !(await limitar(() => campo.isVisible(), PRAZO_ESTADO_MS)));
  const inicio = agora();
  const ms = () => Math.round(agora() - inicio);
  Object.assign(m, {
    interrupcaoDeliberada: interromper,
    inicioUnixMs: Date.now(),
    pedidos: 0,
    postMs: null,
    cabecalhoMs: null,
    classeHttp: null,
    terminais: 0,
    terminalMs: null,
    requestfinished: false,
    requestfailed: false,
    falhouAposCabecalho: false,
    abortado: false,
    conexaoInterrompida: false,
    primeiroCampoMs: null,
    primeiraMensagemMs: null,
    semTerminalNoPrazo: false,
    entregaComprovada: false,
  });
  let pedido;
  const inicioPost = (req) => {
    if (req.method() !== 'POST') return;
    const endereco = req.url();
    if (!URL.canParse(endereco)) return;
    const url = new URL(endereco);
    if (url.origin !== base || url.pathname !== '/parceiro/convite') return;
    m.pedidos++;
    if (pedido) return;
    pedido = req;
    m.postMs = ms();
  };
  const resposta = (r) => {
    if (!pedido || r.request() !== pedido || m.terminais) return;
    m.cabecalhoMs = ms() - m.postMs;
    m.classeHttp = Math.trunc(r.status() / 100);
  };
  const terminal = (req, falhou) => {
    if (!pedido || req !== pedido) return;
    m.terminais++;
    if (m.terminais !== 1) return;
    m.terminalMs = ms() - m.postMs;
    m.requestfinished = !falhou;
    m.requestfailed = falhou;
    m.falhouAposCabecalho = falhou && m.cabecalhoMs !== null;
    if (falhou) {
      const erro = req.failure()?.errorText;
      m.abortado = erro === 'net::ERR_ABORTED';
      m.conexaoInterrompida =
        erro === 'net::ERR_CONNECTION_CLOSED' || erro === 'net::ERR_CONNECTION_RESET';
    }
  };
  const fim = (req) => terminal(req, false);
  const falha = (req) => terminal(req, true);
  p.on('request', inicioPost);
  p.on('response', resposta);
  p.on('requestfinished', fim);
  p.on('requestfailed', falha);
  try {
    await botao.click({ timeout: prazo });
    m.cliqueConcluido = true;
    let completaDesde = null;
    const observarTela = async () => {
      m.campoVisivel = await limitar(() => campo.isVisible(), PRAZO_ESTADO_MS);
      m.mensagens = c.caixa();
      exigir(Number.isSafeInteger(m.mensagens) && m.mensagens >= 0);
      if (m.campoVisivel) m.primeiroCampoMs ??= ms();
      if (m.mensagens) m.primeiraMensagemMs ??= ms();
    };
    while (true) {
      if (interromper) {

        if (m.cabecalhoMs !== null) return;
        exigir(!m.requestfailed && ms() < prazo);
      } else {
        await observarTela();
        if (m.terminais && m.campoVisivel && m.mensagens === 1) completaDesde ??= ms();
        else completaDesde = null;
        m.estavel = completaDesde !== null && ms() - completaDesde >= estabilidade;
        if (m.estavel || m.mensagens > 1 || m.pedidos > 1 || ms() >= prazo) break;
      }
      await aguardar(Math.min(passo, Math.max(1, prazo - ms())));
    }
    m.semTerminalNoPrazo = m.pedidos > 0 && !m.terminais && ms() >= prazo;
    m.contaCorreta = contaAposEnvio(await limitar(() => c.estado(), PRAZO_ESTADO_MS));
    await observarTela();
    conferirEnvio(m);
  } finally {
    p.off('request', inicioPost);
    p.off('response', resposta);
    p.off('requestfinished', fim);
    p.off('requestfailed', falha);
    m.observacaoMs = ms();
  }
}

const TOLERANCIA_MS = 250;
export function correlacionarPost(linhas, id, m) {
  const vazio = { vinculado: false };
  if (
    !Array.isArray(linhas) ||
    m.pedidos !== 1 ||
    ![m.inicioUnixMs, m.observacaoMs, m.postMs].every((x) => Number.isSafeInteger(x) && x >= 0)
  )
    return vazio;
  const inicio = m.inicioUnixMs + m.postMs,
    fim = m.inicioUnixMs + m.observacaoMs;
  const eventos = linhas.filter(
    (r) => r.caso === id && r.caminho === '/parceiro/convite' && r.metodo === 'POST',
  );
  const candidatos = eventos.filter(
    (r) =>
      r.lado === 'cliente' &&
      r.evento === 'inicio' &&
      Date.parse(r.hora) >= Math.max(m.inicioUnixMs, inicio - TOLERANCIA_MS) &&
      Date.parse(r.hora) <= fim + TOLERANCIA_MS,
  );
  if (candidatos.length !== 1) return vazio;
  const primeiro = candidatos[0],
    numero = primeiro.numero;
  const lista = linhas.filter((r) => r.numero === numero);
  if (
    !Number.isSafeInteger(numero) ||
    numero < 1 ||
    lista[0] !== primeiro ||
    !lista.every(
      (r, i) =>
        eventos.includes(r) &&
        r.pagina === primeiro.pagina &&
        Number.isSafeInteger(r.ms) &&
        r.ms >= 0 &&
        (!i || r.ms >= lista[i - 1].ms) &&
        Math.abs(Date.parse(r.hora) - Date.parse(primeiro.hora) - r.ms) <= TOLERANCIA_MS,
    )
  )
    return vazio;
  const tem = (lado, evento) => lista.some((x) => x.lado === lado && x.evento === evento);
  const cab = lista.filter((r) => r.lado === 'servidor' && r.evento === 'cabecalho');
  const corpo = lista.filter((r) => r.lado === 'servidor' && r.evento === 'fim-corpo');
  const cliente = lista.filter((r) => r.lado === 'cliente' && r.evento === 'fim-resposta');
  if (cab.length > 1 || corpo.length > 1 || cliente.length > 1) return vazio;
  const h = cab[0],
    z = corpo[0];
  if (
    h &&
    (!Number.isSafeInteger(h.status) ||
      h.status < 100 ||
      h.status > 599 ||
      !Number.isInteger(h.cabecalhoMs) ||
      (m.classeHttp !== null && Math.floor(h.status / 100) !== m.classeHttp))
  )
    return vazio;
  if (z && (!h || z.ms < h.ms || !Number.isInteger(z.fimCorpoMs) || z.fimCorpoMs < h.cabecalhoMs))
    return vazio;
  const corte = lista.some(
    (r) =>
      r.lado === 'cliente' &&
      ['aborto', 'erro-envio', 'erro', 'fechou-antes-do-fim', 'recusado'].includes(r.evento),
  );
  const erroOrigem = lista.some(
    (r) =>
      r.lado === 'servidor' &&
      ['aborto', 'erro-corpo', 'corpo-incompleto', 'erro', 'fechou-sem-resposta'].includes(
        r.evento,
      ),
  );
  const fimOrigem = !!z,
    fimCliente = cliente.length === 1;
  const corpoPendente =
    !!h &&
    !fimOrigem &&
    m.semTerminalNoPrazo === true &&
    !erroOrigem &&
    !corte &&
    !fimCliente &&
    !tem('servidor', 'fechou');
  const pontePendente = fimOrigem && !fimCliente && !corte;
  const caminhoCompleto =
    !!h &&
    fimOrigem &&
    fimCliente &&
    !corte &&
    !erroOrigem &&
    tem('servidor', 'pedido-enviado') &&
    tem('cliente', 'fim-envio');
  return {
    vinculado: true,
    numero,
    cabecalho: !!h,
    status: h?.status ?? null,
    tempoCabecalho: h?.cabecalhoMs ?? null,
    tempoCorpo: z?.fimCorpoMs ?? null,
    tempoCliente: cliente[0]?.ms ?? null,
    corte,
    erroOrigem,
    fimOrigem,
    fimCliente,
    corpoPendente,
    pontePendente,
    semEventoDoNavegador: caminhoCompleto && m.semTerminalNoPrazo === true,
    erroAposEntrega: caminhoCompleto && m.falhouAposCabecalho === true,
    caminhoCompleto,
    transporteConfirmado:
      caminhoCompleto &&
      m.requestfinished === true &&
      m.requestfailed === false &&
      m.terminais === 1,
  };
}
function diagnosticar(out, id, m) {
  try {
    const texto = readFileSync(join(out, 'convite-http.ndjson'), 'utf8');
    if (!texto.endsWith('\n')) return { vinculado: false };
    return correlacionarPost(
      texto
        .slice(0, -1)
        .split('\n')
        .map((x) => JSON.parse(x)),
      id,
      m,
    );
  } catch (e) {
    if (e.code === 'ENOENT' || e instanceof SyntaxError) return { vinculado: false };
    return { vinculado: false, erroLeitura: true };
  }
}

async function enviar(h, c, p, d, chave, interromper = false) {
  exigir(c.caixa() === 0);
  await ir(p, '/parceiro/convite#t=' + c.ref.token);
  const botao = unico(p, 'Enviar código para o meu e-mail');
  await botao.waitFor();
  const m = {};
  const clicar = async () => {
    try {
      await observarEnvio(p, h.base, c, botao, m, interromper);
    } finally {
      if (!interromper) m.ponte = diagnosticar(h.lab.out, atual().id, m);

      d[chave] = seguro(m);
      h.q.diario({
        id: atual().id,
        hora: new Date().toISOString(),
        estado: 'post-convite',
        medidas: seguro({ [chave]: m }),
      });
    }
    if (!interromper && !m.ponte.caminhoCompleto)
      throw new ResultadoEnvio(null, 'Sem percurso completo na ponte de envio.');
  };
  if (interromper) return (await h.lab.v2.janela('criar', clicar)).registro;
  await clicar();
}
async function confirmarPosse(h, c, p) {
  const valor = h.lab.caixa(c)[0]?.text.match(/^\s*(\d{6,10})\s*$/m)?.[1];
  exigir(valor);
  await p.locator('#partner-code').fill(valor);
  await unico(p, 'Confirmar código').click();
  await p.locator('#partner-password').waitFor();
}
async function cancelar(h, c) {
  await h.mudar(c.clinica, c.ref, 'cancelar');
  const [z] = await h.sql`select status='cancelado' and user_id is null ok
    from public.clinic_partner_links where id=${c.ref.linkId} and clinic_id=${c.clinica.id}`;
  const evento = await h.evento(c.ref, 'partner.invite.revoked', 'staff', c.clinica.owner);
  exigir(z?.ok && evento.n === 1 && evento.corretos === 1);
}

export async function convites(h, controle) {
  const v = h.lab.v2;
  await medir(h, 'S2-07', async (d, e) => {
    const c = await v.convite();
    exigir((await c.estado()).contas === 0);
    e('confirmação local da perda da resposta de criação');
    const j = await naTela(h, 'criar', (p) => enviar(h, c, p, d, 'interrupcao', true));
    d.janela = janelaValida(j, 'criar');
    if (!d.janela) return [null, 'Criação sem interrupção isolada.'];
    const antes = await c.estado();
    if (antes.contas === 1 && (!estadoPendente(antes) || !antes.valido))
      return [false, 'Estado intermediário fora do critério.'];
    if (antes.contas !== 1 || c.caixa() !== 0)
      return [null, 'Sem conta única anterior à retomada ou já houve entrega.'];
    e('retomar o mesmo convite em outro contexto');
    await naTela(h, 'reenvio', (p) => enviar(h, c, p, d, 'reenvio'));
    const depois = await c.estado();
    d.mesma = depois.mesma;
    d.unica = depois.contas === 1;
    d.referencia = depois.marcado === true && depois.pendente && depois.valido;
    d.semAtivacao = !depois.login && !depois.vinculo && !depois.confirmado;
    d.entregue = c.caixa() === 1;
    return resultado(
      reaproveitou(d),
      'Retomada e referência da mesma conta, um envio.',
      'A conta, a referência ou o envio divergiram na retomada.',
    );
  });
  const recentes = [];
  async function preparar(chave, cancelado, antigo, d) {
    const c = await v.convite();
    exigir((await c.estado()).contas === 0);
    await naTela(h, chave, (p) => enviar(h, c, p, d, chave));
    const antes = await c.estado();
    exigir(estadoPendente(antes) && antes.valido && !antes.antigo);
    if (cancelado) await cancelar(h, c);
    if (antigo) await c.envelhecer();
    const meio = await c.estado();
    exigir(estadoPendente(meio) && meio.valido === !cancelado && meio.antigo === antigo);
    return c;
  }
  const protegidos = [h.contas.semVinculo, h.contas.equipe];
  const fotografia = async () =>
    Promise.all(
      protegidos.map(async (u) => {
        const rec = await v.recuperacao(u),
          est = await h.estados(u);
        return {
          presente: rec.contas === 1,
          marca: rec.marcado,
          perfil: est.perfis,
          login: est.logins,
          ativos: est.ativos,
        };
      }),
    );
  let b, http, antes;
  await medir(h, 'S2-05.nascimento', async (d, e) => {
    e('cancelamento após criação e antes da ativação');
    b = await preparar('nascimento', true, false, d);
    const conferir = async (token) =>
      naTela(h, 'convite-revogado', async (p) => {
        await ir(p, '/parceiro/convite#t=' + token);
        return await visivel(p.getByText('Convite inválido ou expirado').first());
      });
    d.inexistente = await conferir('0'.repeat(64));
    if (!d.inexistente) return [null, 'Sem resposta neutra no controle inexistente.'];
    d.neutro = await conferir(b.ref.token);
    const apos = await b.estado();
    d.pendente = estadoPendente(apos) && !apos.valido;
    const [r] = await h.sql`select not exists(select 1 from partner_internal.partner_logins l
      join auth.users u on u.id=l.user_id where lower(u.email)=${b.email}) sem_login`;
    d.semLogin = r.sem_login;
    return resultado(
      d.neutro && d.pendente && d.semLogin,
      'Conta pendente marcada, convite cancelado recusado e nenhum acesso.',
      'Mudança de conta, resposta ou vínculo depois do cancelamento.',
    );
  });

  await medir(h, 'S2-07.prazo', async (d, e) => {
    e('preparar uma elegível e dois controles independentes');
    exigir(b && h.q.ids.get('S2-05.nascimento')?.estado === 'PASS');
    if (!controle) {
      const conta = await h.lab.authUser('protegida');
      const row = await h.convite(
        conta,
        await h.lab.clinic('Controle do lote'),
        'contabil',
        'protegida',
      );
      await h.finalizar(row);
      controle = conta;
    }
    protegidos.push(controle);
    antes = await fotografia();
    const elegivel = await b.envelhecer();
    exigir(estadoPendente(elegivel) && elegivel.antigo && !elegivel.valido);
    recentes.push(await preparar('recente', true, false, d));
    recentes.push(await preparar('valido', false, true, d));
    e('serviço de limpeza do produto');
    const r = await v.limpeza();
    http = r.http;
    return efeitoLimpeza(b, d);
  });
  async function efeitoLimpeza(c, d) {
    exigir(c && Number.isInteger(http));
    const fim = await c.estado();
    const [t] = await h.sql`select
      count(*) filter(where action='parceiro.conta.orfa_remocao_iniciada')::int iniciadas,
      count(*) filter(where action='parceiro.conta.orfa_removida')::int concluidas
      from public.audit_events where resource_id=${c.ref.linkId}::text and clinic_id=${c.clinica.id}
        and after->>'ator'='system'`;
    const [z] =
      await h.sql`select status='cancelado' and user_id is null ok from public.clinic_partner_links where id=${c.ref.linkId}`;
    Object.assign(d, {
      http,
      antes: 1,
      depois: fim.contas,
      iniciadas: t.iniciadas,
      concluidas: t.concluidas,
      zeroVinculos: z?.ok === true,
    });
    if (http !== 200) return [null, 'A rotina do laboratório não confirmou o lote.'];
    return resultado(
      saudeLote(d),
      'Remoção pelo serviço com início e conclusão auditados.',
      'Conta elegível ou auditoria divergente após o lote.',
    );
  }
  await medir(h, 'S2-05.limpeza', async (d) => {
    exigir(b && http === 200);
    const fim = await b.estado(),
      r = await h.lab.v2.recuperacao(b);
    d.contas = fim.contas;
    d.confirmacao = r.contas;
    const [v] =
      await h.sql`select status='cancelado' and user_id is null ok from public.clinic_partner_links
        where id=${b.ref.linkId} and clinic_id=${b.clinica.id}`;
    d.cancelado = v?.ok === true;
    return resultado(
      !d.contas && !d.confirmacao && d.cancelado,
      'O único lote removeu a mesma conta e preservou o cancelamento.',
      'A limpeza deixou a conta ou alterou o vínculo.',
    );
  });
  await medir(h, 'S2-07.validade', async (d) => {
    exigir(http === 200 && recentes.length === 2);
    const [recente, valida] = await Promise.all(recentes.map((c) => c.estado()));
    d.recente = estadoPendente(recente) && !recente.antigo && !recente.valido;
    d.valida = estadoPendente(valida) && valida.antigo && valida.valido;
    return resultado(
      d.recente && d.valida,
      'Recente cancelada e antiga com convite vigente preservadas.',
      'Um controle do prazo ou do convite desapareceu.',
    );
  });
  await medir(h, 'S2-07.protegidas', async (d) => {
    exigir(
      http === 200 &&
        antes?.length === 3 &&
        antes.every((x) => x.presente) &&
        !antes[0].marca &&
        antes[1].perfil === 1 &&
        antes[2].marca &&
        antes[2].ativos &&
        antes[2].login,
    );
    const depois = await fotografia();
    d.preservadas = JSON.stringify(antes) === JSON.stringify(depois);
    return resultado(
      d.preservadas,
      'Três contas preservadas em conjunto. Proteções concomitantes não foram isoladas.',
      'Os controles de conta, perfil, login ou vínculo mudaram.',
    );
  });
}
export async function cancelamentoEntreEtapas(h) {
  for (const vencido of [false,true]) await medir(h, vencido?'S2-08.vencido':'S2-08', async (d, e) => {
    const c = await h.lab.v2.convite();
    await naTela(h, 'intervalo', async (p) => {
      await enviar(h, c, p, d, 'cancelamento');
      await confirmarPosse(h, c, p);
      exigir((await c.estado()).mesma);
      exigir(estadoRecuperacao(await h.lab.v2.recuperacao(c), true));
      if (vencido) {
        e('intervalo vencido após confirmar a caixa');
        await h.gestao(c.clinica,async tx=>{
          await tx`select set_config('partner_internal.ator',${c.clinica.owner.id},true)`;
          const linhas=await tx`update public.clinic_partner_links set convite_expira_em=now()-interval '2 minutes'
            where clinic_id=${c.clinica.id} and id=${c.ref.linkId} and status='convidado'
            and convite_expira_em>now() and user_id is null returning id`;
          exigir(linhas.length===1);
        });
      } else {
        e('cancelamento após confirmar a caixa');
        await cancelar(h,c);
      }

      await reabrir(p, '/parceiro/convite#t=' + c.ref.token);
      d.neutro = await visivel(p.getByText('Convite inválido ou expirado').first());
      const depois = await c.estado();
      d.inativo = depois.contas === 1 && depois.mesma && depois.confirmado && depois.marcado && !depois.perfil && !depois.valido && !depois.vinculo;
    });
    const recarga = h.q.ids.get('S2-06.mantida');
    if (!recarga || ['INCONCLUSIVO', 'NÃO EXECUTADO'].includes(recarga.estado))
      return [null, 'Sem contraprova de recarga.'];
    return resultado(
      recarga.estado === 'PASS' && d.neutro && d.inativo,
      'Uma ativação na recarga legítima e nenhuma após cancelamento ou expiração.',
      'A ativação, o cancelamento ou a resposta do convite divergiram.',
    );
  });
}

export async function reabrir(p, rota, navegar = ir) {
  await p.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: 10000 });
  exigir(p.url() === 'about:blank');
  return navegar(p, rota);
}
