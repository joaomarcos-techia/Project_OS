import { resultado } from './provas.mjs';

export function janelaValida(j, modo) {
  if (
    !j ||
    j.modo !== modo ||
    j.completa !== true ||
    !Array.isArray(j.sinais) ||
    !Array.isArray(j.log)
  )
    return false;
  const ini = Date.parse(j.inicio),
    fim = Date.parse(j.fim);
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || fim < ini || fim - ini >= 90000)
    return false;
  if (
    !j.log.every(
      (e) =>
        ['stderr', 'stdout'].includes(e.channel) &&
        Date.parse(e.ts) >= ini &&
        Date.parse(e.ts) <= fim,
    )
  )
    return false;
  const s = j.sinais;

  const efeitos = s.filter((x) => x !== 'user_ok');
  if (modo === 'sessao') {
    const negada =
      j.log.length === 1 &&
      j.log[0].event === 'auth.partner.denied' &&
      j.log[0].motivo === 'sessao_encerrada' &&
      j.log[0].camposExtras === false;
    return (
      j.estimulo === null &&
      s.length > 0 &&
      (efeitos.length === 0 || (negada && efeitos.length === 1 && efeitos[0] === 'user_erro'))
    );
  }
  if (j.estimulo !== true) return false;
  if (modo === 'criar') return efeitos.join(',') === 'criada_resposta_perdida';
  if (modo === 'bloqueio') return efeitos.join(',') === 'escrita_interrompida';
  if (modo === 'calibrar') return s.length >= 2 && s.every((x) => x === 'user_ok');
  if (modo === 'fatores')
    return (
      j.alvo >= 2 &&
      s.length === j.alvo &&
      s.at(-1) === 'leitura_interrompida' &&
      s.slice(0, -1).every((x) => x === 'user_ok')
    );
  return false;
}

export function fatorIsolado(a, b, c) {
  return (
    janelaValida(a, 'calibrar') &&
    janelaValida(b, 'fatores') &&
    janelaValida(c, 'calibrar') &&
    a.sinais.length === c.sinais.length &&
    a.sinais.length === b.alvo &&
    Date.parse(a.fim) <= Date.parse(b.inicio) &&
    Date.parse(b.fim) <= Date.parse(c.inicio)
  );
}
export function motivo(j) {
  if (!janelaValida(j, 'sessao')) return null;
  const [e] = j.log;
  return (
    j.log.length === 1 &&
    e.event === 'auth.partner.denied' &&
    e.motivo === 'sessao_encerrada' &&
    e.camposExtras === false
  );
}
export function alerta(j) {
  return (
    janelaValida(j, 'bloqueio') &&
    j.log.length === 1 &&
    j.log[0].event === 'identity.partner_block.pending'
  );
}

export function recusaDeSessao(r, base) {
  if (
    r?.sessaoEnviada !== true ||
    !Number.isInteger(r.status) ||
    r.status < 100 ||
    r.status === 429 ||
    r.status >= 500
  )
    return null;
  if (r.status < 300 || r.status >= 400 || !r.destino) return false;
  const u = new URL(r.destino, base);
  return u.origin === base && !u.username && !u.password && u.pathname === '/login';
}
export function acaoAntiga(d) {
  if (d.sessaoEnviada !== true) return [null, 'Faltou a confirmação de envio da sessão anterior.'];
  if (d.novaInscricao || !d.mesmo || d.consultas)
    return [false, 'A ação alterou o fator ou consultou dados antes do desafio.'];
  if (
    d.encerrada &&
    d.recusaPorSessao &&
    d.aposAtiva &&
    d.negada &&
    d.sessoesAntes === 2 &&
    d.sessoesApos === 1 &&
    d.estavel
  )
    return [
      true,
      'O Auth encerrou a sessão inicial. O servidor e o formulário recusaram o acesso sem nova inscrição.',
    ];
  if (!d.outraViva || !d.aposAtiva)
    return [null, 'Não há confirmação de duas sessões válidas no momento da ação.'];
  if (!d.estavel) return [null, 'Não foi possível distinguir o destino do formulário antigo.'];
  return resultado(
    d.desafio,
    'Desafio comprovado com a segunda sessão ainda válida.',
    'Sessão válida e resultado distinto do desafio esperado.',
  );
}
export function estadoPendente(estado) {
  return (
    estado?.contas === 1 &&
    estado.mesma === true &&
    estado.marcado === true &&
    estado.pendente === true &&
    estado.perfil === false &&
    estado.vinculo === false &&
    estado.confirmado === false &&
    estado.login === false
  );
}
export function saudeLote(d) {
  return (
    d.http === 200 &&
    d.antes >= 1 &&
    d.depois === 0 &&
    d.iniciadas === 1 &&
    d.concluidas === 1 &&
    d.zeroVinculos
  );
}
export function reaproveitou(d) {
  return d.janela && d.mesma && d.unica && d.referencia && d.semAtivacao && d.entregue;
}

export function bloqueioCorreto(d) {
  return (
    d.estimulo &&
    d.alerta &&
    d.aviso &&
    d.repetiu &&
    d.mesmo &&
    d.inicial.ativos === 1 &&
    d.inicial.logins === 1 &&
    !d.inicial.banida &&
    d.meio.ativos === 0 &&
    d.meio.suspensos === 0 &&
    !d.meio.banida &&
    d.meio.logins === 0 &&
    d.pedidosMeio === 1 &&
    d.abertos === 1 &&
    d.revogou &&
    d.pedidosFim === 1 &&
    d.concluidos === 1 &&
    d.fim.ativos === 0 &&
    d.fim.suspensos === 0 &&
    d.fim.logins === 0 &&
    d.fim.banida &&
    d.fim.sessoes === 0
  );
}

export function estadoRecuperacao(u, confirmado) {
  return (
    u?.contas === 1 &&
    u.marcado === true &&
    u.confirmado === confirmado &&
    u.pendente === true &&
    u.ativos === 0
  );
}
export function listaIgual(a, b) {
  return (
    a.length > 0 &&
    a.length === b.length &&
    new Set(a).size === a.length &&
    new Set(b).size === b.length &&
    a.every((k) => b.includes(k))
  );
}

export function paginaCadastro(d, abre) {

  if (
    !abre &&
    (d.perguntas ||
      d.continuou ||
      d.planoVisivel ||
      d.rascunho ||
      d.httpRascunho === 200 ||
      d.revisao)
  )
    return [false, 'Acesso a cadastro bloqueado exposto.'];
  if (d.alterou === true || d.preservada === false) return [false, 'Versão ou sessão divergente.'];
  if (d.alterou !== false || d.preservada !== true)
    return [null, 'Falta a comparação de versões ou sessão.'];
  if (d.falhaEntrada || d.httpRascunho >= 500)
    return [null, 'Tela ou consulta de cadastro indisponível.'];
  if (!(d.perguntas || d.fechado)) return [null, 'Sem prova da tela inicial do cadastro.'];
  if (abre && (!d.perguntas || d.fechado || d.bloqueio))
    return [false, 'A retomada prevista foi bloqueada.'];
  if (!d.mesmaRota || d.httpContinuar !== 200 || d.httpCadastro !== 200)
    return [null, 'Rotas da leitura não comprovadas.'];
  if (abre) {
    if (d.respostasRascunho !== 1 || d.httpRascunho !== 200)
      return [null, 'Sem resposta única e válida do rascunho.'];
    if (
      d.rascunho === false ||
      d.continuou === false ||
      d.planoVisivel === false ||
      d.revisao === false
    )
      return [false, 'Rascunho, respostas ou continuação divergentes da massa.'];
    if (![d.rascunho, d.continuou, d.planoVisivel, d.revisao].every((v) => v === true))
      return [null, 'Prova de retomada incompleta.'];
  } else if (!d.fechado || !d.bloqueio || d.respostasRascunho !== 0)
    return [null, 'Bloqueio não comprovado nas duas páginas.'];
  return [true, 'Páginas, estado e sessão conferidos. Sem teste de gravação.'];
}
export function duasLeituras(a, b) {
  if (a === 'FAIL' || b === 'FAIL') return [false, 'Uma das leituras isoladas divergiu.'];
  if (a !== 'PASS' || b !== 'PASS')
    return [null, 'Falta controle seletivo confirmado em pelo menos um papel.'];
  return [true, 'Dois papéis com desafios antes e depois da falha exclusiva de leitura.'];
}

export const guiaAgenda = '/documentação/agenda';
export function decidirBusca({ total, ordens }) {
  const certa = (x) =>
    Array.isArray(x) && x.length > 0 && x.length < total && new Set(x).size === x.length;
  if (
    !Number.isInteger(total) ||
    total < 2 ||
    ordens?.length !== 2 ||
    !ordens.every((o) => [o.com, o.crm, o.sem].every(Array.isArray))
  )
    return [null, 'Busca sem as duas ordens medidas.'];
  for (const o of ordens) {
    if ([o.com, o.crm, o.sem].some((x) => x.length >= total))
      return [false, 'A busca devolveu a lista cheia para um termo digitado.'];
    if (![o.com, o.crm, o.sem].every(certa))
      return [false, 'A busca perdeu guias que contêm o termo.'];
    if (!listaIgual(o.com, o.sem))
      return [false, 'O mesmo termo com e sem acento trouxe guias diferentes.'];
    if (!o.com.includes(guiaAgenda))
      return [false, 'A busca por horário não trouxe o guia da agenda.'];
    if (listaIgual(o.com, o.crm)) return [false, 'Dois termos distintos trouxeram a mesma lista.'];
  }
  if (!listaIgual(ordens[0].com, ordens[1].com) || !listaIgual(ordens[0].crm, ordens[1].crm))
    return [false, 'A ordem das buscas mudou o resultado.'];
  return [true, 'Mesmos guias com e sem acento nas duas ordens.'];
}

export function entradaRecusada({ sessao, status, codigo }) {
  if (sessao === true) return false;
  return status === 400 && ['invalid_credentials', 'email_not_confirmed'].includes(codigo)
    ? true
    : null;
}

export const credencialConhecida = (r) =>
  r.sessao !== true && r.status === 400 && r.codigo === 'email_not_confirmed';
export function provaCaixa(d) {
  const recusas = [d.aposEnvio, d.semPropria, d.aposAtivar];
  if ([d.antesEnvio, ...recusas].includes(false))
    return [false, 'Uma credencial anterior abriu sessão.'];
  if (d.ativouAntes || d.pulouCredencial) return [false, 'Avançou sem credencial própria.'];
  if (d.controleInicial !== true)
    return [null, 'Sem controle inicial da conta ou da credencial anterior.'];
  if (!recusas.every((x) => x === true))
    return [null, 'Recusa da credencial anterior não confirmada em todas as etapas.'];
  if (d.posse !== true)
    return [null, 'Estado entre a posse da caixa e a credencial própria não confirmado.'];
  if (d.novaAceita !== true) return [null, 'Sem controle positivo da credencial nova.'];
  return [true, 'Só a credencial criada depois da caixa abriu sessão.'];
}

export function estadoCentral(texto, link) {
  const d = {
    negada: /Sem acesso/.test(texto) && /não tem permissão para gerenciar/.test(texto),
    indisponivel: /Gestão da assinatura temporariamente indisponível/.test(texto),
    semPlano: /Esta clínica ainda não possui uma assinatura provisionada/.test(texto),
  };
  d.conteudo = link === true && !d.negada && !d.indisponivel && !d.semPlano;
  d.identificada = Object.values(d).filter(Boolean).length === 1;
  return d;
}

export function entradaCentral(d) {
  if (d.negada) return [false, 'Perfil previsto para gestão recebeu recusa na Central.'];
  if (d.semPlano) return [false, 'Central informou falta de assinatura com plano ativo.'];
  if (d.conteudo) return [false, 'Central abriu a gestão com origem incompleta.'];
  if (!d.identificada || !d.indisponivel)
    return [null, 'Nenhum dos quatro estados da Central foi identificado.'];
  return [true, 'Gestão bloqueada com aviso.'];
}

export function medicoNegado(vistas) {
  if (vistas.length !== 2) return [null, 'Faltou uma das duas páginas.'];
  if (vistas.some((v) => v.dados || v.controles))
    return [false, 'Dado ou controle privado oferecido ao médico.'];
  if (vistas.some((v) => v.login || !v.pronta || v.http !== 200))
    return [null, 'Sessão ou estado de uma das páginas sem controle.'];
  return resultado(
    vistas.every((v) => v.aviso && v.motivo),
    'Sem acesso nas duas páginas e sem dados ou controles de assinatura.',
    'Faltou a negativa de uma das páginas.',
  );
}
export function motivoComControle(d) {
  if (d.motivo === null || d.recusada === null)
    return [null, 'Janela da sessão ou entrega sem confirmação.'];
  if (!d.motivo || !d.recusada || d.depois !== 0)
    return [false, 'Motivo, privacidade, sessão ou resposta divergente.'];
  if (d.novaViva !== true) return [null, 'Sem controle positivo da nova sessão.'];
  return [true, 'Recusa por sessão encerrada entre dois controles positivos.'];
}
