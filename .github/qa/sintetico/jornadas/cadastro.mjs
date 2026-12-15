import { cancelado } from '../observacoes.mjs';
import { ativo, aoSair, limitar } from './controle.mjs';
import { estadoRecuperacao, paginaCadastro, provaCaixa } from './regras.mjs';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import {
  hash,
  exigir,
  ir,
  visivel,
  unico,
  titulo,
  caminho,
  local,
  esperar,
  resultado,
  casos,
} from './provas.mjs';
const bytes = () => randomBytes(32).toString('hex');

const segredo = () => randomBytes(18).toString('hex') + 'Aa!2';
async function prepararRascunho(h, who) {
  const { sql } = h;

  const pepper = hash('pepper-' + h.lab.env.C9_JWT_SECRET);
  const mail = createHmac('sha256', pepper).update(who.email).digest('hex');
  const [plano] =
    await sql`select p.id from plans p join prices pr on p.id=pr.plan_id where p.code='clinica_2026_2' and pr.billing_cycle='monthly' and pr.active_until is null and pr.campaign_code is null limit 1`;
  exigir(plano);
  await sql`insert into public.signup_sessions(token_hash,status,auth_user_id,email_hash,auth_attempt_state,auth_attempted_at,auth_attempt_kind,consumed_at,idle_expires_at,absolute_expires_at,row_version,owner_name,clinic_name,accepted_at,answered_at,professionals_band,weekly_appointments_band,current_tooling,discovery_source)
 values(${bytes()},'email_verified',${who.id},${mail},'completed',now(),'initial',now(),now()+interval '20 minutes',now()+interval '1 day',7,'Operador fictício','Cadastro sintético',now(),now(),'2_5','21_50','outro_sistema','busca_google')`;
  return plano.id;
}
const PRAZO_CADASTRO = 12000;
const esperados = [
  'Operador fictício',
  'Cadastro sintético',
  '2 a 5 médicos',
  '21 a 50 por semana',
  'Outro sistema',
  'Busca no Google',
];
const caminhos = new Set([
  '/login',
  '/sem-acesso',
  '/parceiro',
  '/parceiro/convite',
  '/cadastro',
  '/cadastro/continuar',
  '/api/signup/draft',
  '/api/signup/sessions/me',
  '/api/signup/sessions',
]);
const metodos = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
export function rotaCadastro(url, base) {
  if (!URL.canParse(url)) return 'outra';
  const u = new URL(url);
  if (u.origin !== base) return 'outra';
  return caminhos.has(u.pathname)
    ? u.pathname
    : u.pathname.startsWith('/api/signup/')
      ? '/api/signup/outro'
      : 'outra';
}

export function acompanharCadastro(pg, base, pagina, idAtual, diario) {
  const pedidos = new WeakMap();
  let numero = 0;
  const emitir = (estado, detalhes) =>
    diario({ estado, hora: new Date().toISOString(), pagina, ...detalhes });
  pg.on('request', (req) => {
    const metodo = req.method();
    pedidos.set(req, {
      id: idAtual(),
      numero: ++numero,
      metodo: metodos.has(metodo) ? metodo : 'outro',
      rota: rotaCadastro(req.url(), base),
    });
  });
  pg.on('response', (r) => {
    const detalhes = pedidos.get(r.request());
    if (detalhes) emitir('resposta-cadastro', { ...detalhes, status: r.status() });
  });
  pg.on('requestfailed', (req) => {
    const detalhes = pedidos.get(req);
    if (detalhes) emitir('pedido-falho-cadastro', { ...detalhes, cancelado: cancelado(req) });
  });
  pg.on('pageerror', (err) =>
    emitir('erro-pagina-cadastro', {
      id: idAtual(),
      rota: rotaCadastro(pg.url(), base),
      classe: ['TypeError', 'SyntaxError', 'RangeError', 'ReferenceError'].includes(err.name)
        ? err.name
        : 'Error',
    }),
  );
}
export function corpoRascunho(v, versao) {
  const a = v?.answers;
  return (
    v?.status === 'email_verified' &&
    Number.isSafeInteger(v.rowVersion) &&
    v.rowVersion === versao &&
    v.ownerName === esperados[0] &&
    v.clinicName === esperados[1] &&
    a?.professionalsBand === '2_5' &&
    a.weeklyAppointmentsBand === '21_50' &&
    a.currentTooling === 'outro_sistema' &&
    a.discoverySource === 'busca_google' &&
    Number.isFinite(Date.parse(v.idleExpiresAt)) &&
    Number.isFinite(Date.parse(v.absoluteExpiresAt))
  );
}
export function revisaoVisivel(valores) {
  return (
    Array.isArray(valores) &&
    valores.length === esperados.length &&
    esperados.every((x, i) => valores[i]?.trim() === x)
  );
}
async function porta(h, p, who, plano, abre, d, etapa) {
  const versao = async () => {
    const linhas =
      await h.sql`select row_version v,selected_plan_id is not distinct from ${plano}::uuid plano from public.signup_sessions where auth_user_id=${who.id}`;
    exigir(linhas.length === 1 && Number.isSafeInteger(Number(linhas[0].v)));
    return { v: Number(linhas[0].v), plano: linhas[0].plano };
  };
  etapa('cadastro por URL');
  d.antes = await versao();
  await p.goto('about:blank', { waitUntil: 'domcontentloaded', timeout: PRAZO_CADASTRO });
  d.httpCadastro = await ir(p, '/cadastro');
  await visivel(
    p.getByText(
      /Quantos médicos atendem|Cadastro indisponível|Vamos retomar daqui|Respostas salvas|E-mail confirmado/,
    ),
    PRAZO_CADASTRO,
  );
  const t = await titulo(p);
  d.fechado = t.includes('Cadastro indisponível no momento');
  d.falhaEntrada = t.includes('Vamos retomar daqui');
  d.perguntas =
    caminho(p) === '/cadastro' &&
    d.httpCadastro === 200 &&
    !d.falhaEntrada &&
    /Quantos médicos atendem|Respostas salvas|E-mail confirmado/.test(t);
  if (!abre && d.perguntas) return paginaCadastro(d, abre);
  etapa('continuação direta e rascunho desta conta');
  const requisicoes = new WeakSet(),
    respostas = [];
  const pedido = (req) => {
    if (req.method() === 'GET' && rotaCadastro(req.url(), h.base) === '/api/signup/draft')
      requisicoes.add(req);
  };
  const resposta = (r) => {
    if (requisicoes.has(r.request())) respostas.push(r);
  };
  p.on('request', pedido);
  p.on('response', resposta);
  try {
    d.httpContinuar = await ir(p, '/cadastro/continuar');
    d.mesmaRota = caminho(p) === '/cadastro/continuar';
    if (d.mesmaRota)
      await visivel(
        p.getByText(
          /Cadastro recuperado na conta verificada|Não foi possível retomar o cadastro|Não foi possível consultar seu cadastro|Não encontramos um cadastro em andamento|Entre novamente/,
        ),
        PRAZO_CADASTRO,
      );
    const tela = await titulo(p);
    d.bloqueio =
      d.mesmaRota &&
      tela.includes('Não foi possível retomar o cadastro') &&
      tela.includes('Não conseguimos confirmar o vínculo desta conta') &&
      respostas.length === 0;
    d.continuou =
      d.mesmaRota &&
      d.httpContinuar === 200 &&
      tela.includes('Cadastro recuperado na conta verificada');
    if (!abre && d.continuou) return paginaCadastro(d, abre);
    const link = p.locator('a[href="/cadastro/plano"]');
    d.planoVisivel = await link.isVisible();
    if (!abre && d.planoVisivel) return paginaCadastro(d, abre);
    const campos = p.locator('dl dd:visible');
    d.revisao = revisaoVisivel(await campos.allInnerTexts());
    d.respostasRascunho = respostas.length;
    d.httpRascunho = respostas.length === 1 ? respostas[0].status() : null;
    d.rascunho = false;
    if (!abre && (d.revisao || d.httpRascunho === 200)) return paginaCadastro(d, abre);
    if (d.httpRascunho === 200) {
      const r = respostas[0];
      if (
        !r.fromServiceWorker() &&
        !r.request().redirectedFrom() &&
        /^application\/json\b/i.test((await r.headerValue('content-type')) ?? '')
      ) {
        const v = await limitar(() => r.json(), PRAZO_CADASTRO);
        d.rascunho = corpoRascunho(v, d.antes.v);
      }
    }
  } finally {
    p.off('request', pedido);
    p.off('response', resposta);
  }
  d.preservada = (await h.estados(who)).sessoes > 0 && caminho(p) !== '/login';
  const vivo = await h.lab.pedir(p, local('/sem-acesso'));
  exigir(Number.isInteger(vivo.status) && vivo.status < 500 && vivo.status !== 429);
  d.preservada =
    d.preservada && vivo.status === 200 && vivo.corpo.includes('Nenhum acesso disponível');
  d.depois = await versao();
  d.alterou = d.antes.v !== d.depois.v || d.antes.plano !== d.depois.plano;
  return paginaCadastro(d, abre);
}

export async function conferirMotivo(h, pg, who, d, esperaConvite, mesmaConta, urlNeutra) {
  const destino = await h.login(pg, who);
  const exato = pg.url() === h.base + destino;
  d.mesmaConta = mesmaConta === true;
  d.destino = exato && destino === '/sem-acesso';
  d.convite = exato && destino === '/parceiro/convite';
  d.indisponivel = destino === '/login';
  const vivo = await h.lab.pedir(pg, urlNeutra);
  d.preservada =
    vivo.sessaoEnviada === true &&
    vivo.status === 200 &&
    vivo.corpo.includes('Nenhum acesso disponível') &&
    (await h.estados(who)).sessoes > 0;
  if (d.indisponivel && esperaConvite)
    return [null, 'A entrada não distinguiu a recusa da indisponibilidade.'];
  return resultado(
    (esperaConvite ? d.convite : d.destino) && d.preservada,
    'Sessão preservada no destino correto.',
    'Sessão ou destino divergiu.',
  );
}

export async function cadastro(h, grupo, ids) {
  const { q, lab, sql, estados, login, mudar } = h;
  let casoAtual,
    seq = 0;
  const incidentes = new Map();
  const pagina = async (tag) => {
    const pg = await h.pagina(tag);
    acompanharCadastro(
      pg,
      h.base,
      ++seq,
      () => casoAtual,
      (r) => {
        q.diario(r);
        const d = incidentes.get(r.id);
        if (d) {
          if (r.estado === 'resposta-cadastro' && r.status >= 500) d.respostas5xx++;
          if (r.estado === 'erro-pagina-cadastro') d.errosDePagina++;
          if (r.estado === 'pedido-falho-cadastro' && !r.cancelado) d.pedidosFalhos++;
        }
      },
    );
    return pg;
  };
  const registrar = (id, fn) =>
    q.caso(id, casos[id], async (d, e) => {
      casoAtual = id;
      const med = { respostas5xx: 0, errosDePagina: 0, pedidosFalhos: 0 };
      incidentes.set(id, med);
      const r = await fn(d, e);
      d.verificacoes = r[0];
      d.ocorrencias = { ...med };
      if (r[0] === true && (med.respostas5xx || med.errosDePagina || med.pedidosFalhos))
        return [null, 'Ocorrência na página ou no transporte. Conferir as trilhas do bloco.'];
      return r;
    });
  let who,
    vizinho,
    cl,
    inv,
    plano,
    p,
    estado = 'livre',
    alterada = false,
    suspendeu = false;
  async function opcao(valor) {
    const [v] =
      await sql`update public.platform_settings set value=${sql.json(valor)} where key='parceiros' returning value`;
    exigir(v?.value === valor);
    await esperar(31200);
  }
  async function restaurar() {
    if (!alterada) return;
    await limitar(() => opcao(true), 45000);
    alterada = false;
  }
  async function conferir(estado) {

    const [qtd] = await sql`select
      count(*) filter(where status='convidado' and convite_expira_em>now())::int abertos,
      count(*) filter(where status='ativo')::int ativos,
      count(*) filter(where status='suspenso')::int suspensos
      from public.clinic_partner_links where convidado_email=lower(${who.email}) or user_id=${who.id}`;
    const z = await estados(who);
    exigir(
      !z.perfis &&
        !z.marca &&
        z.confirmada &&
        qtd.abertos === Number(estado === 'pendente') &&
        qtd.ativos === Number(estado === 'ativo') &&
        qtd.suspensos === Number(estado === 'suspenso') &&
        z.ativos === qtd.ativos &&
        z.suspensos === qtd.suspensos,
    );
    return qtd;
  }
  async function preparar(alvo) {
    ativo();
    if (!who) {
      who = await lab.authUser('roteiro');
      await conferir('livre');
      if (grupo !== 'ilegivel') {
        plano = await prepararRascunho(h, who);
        p = h.manter(await pagina('cadastro'));
        exigir((await login(p, who)) === '/cadastro/continuar');
        // Terminar a primeira leitura antes de mudar o estado do vínculo.
        exigir(await visivel(p.getByText('Cadastro recuperado na conta verificada').first(), PRAZO_CADASTRO));
      }
    }
    if (['cancelado', 'expirado'].includes(alvo)) {
      await conferir('livre');
      const ctrl = await lab.clinic('Controle de prazo');
      const ref = await lab.invite(ctrl, who.email);
      if (alvo === 'cancelado') {
        await mudar(ctrl, ref, 'cancelar');
        const [r] =
          await sql`select status='cancelado' ok from public.clinic_partner_links where id=${ref.linkId}`;
        exigir(r?.ok);
      } else {
        await sql.begin(async (tx) => {
          await tx`select set_config('partner_internal.ator',${ctrl.owner.id},true)`;
          const [r] =
            await tx`update public.clinic_partner_links set convite_expira_em=now()-interval '2 minutes'
          where id=${ref.linkId} and clinic_id=${ctrl.id} and status='convidado' and convidado_email=lower(${who.email})
          returning convite_expira_em<now() as ok`;
          exigir(r?.ok);
        });
      }
      return;
    }
    if (alvo === 'ilegivel') {
      alterada = true;
      await opcao('indisponivel-qa');
      return;
    }
    if (alvo !== 'livre' && estado === 'livre') {
      cl = await lab.clinic('Controle exclusivo');
      inv = await lab.invite(cl, who.email);
      estado = 'pendente';
    }
    if (grupo === 'desligada' && !alterada) {
      alterada = true;
      await opcao(false);
    }
    if (alvo === 'livre' || alvo === 'pendente') return;
    if (estado === 'pendente') {
      ativo();
      await sql`select public.parceiro_convite_aceitar(decode(${hash(inv.token)},'hex'),${who.id}::uuid)`;
      estado = 'ativo';
    }
    if (estado === 'ativo' && (alvo === 'suspenso' || (grupo === 'ligada' && !suspendeu))) {
      await mudar(cl, inv, 'suspender');
      estado = 'suspenso';
      suspendeu = true;
    }
    if (estado === 'suspenso' && alvo !== 'suspenso') {
      await mudar(cl, inv, 'reativar');
      estado = 'ativo';
    }
    if (alvo === 'revogado' && estado === 'ativo') {
      await mudar(cl, inv, 'revogar');
      estado = 'revogado';
    }
  }
  try {
    const abertos = ids.filter((id) => !q.ids.has(id));
    for (const id of abertos) {
      await registrar(id, async (d, e) => {
        const alvo =
          id === 'S2-02.volta' || id === 'S2-20.transicao'
            ? 'ativo'
            : id.split('.').at(id.includes('.login.') ? 2 : 1);
        if (alvo === 'neutro') {
          e('precondicao');
          const u = h.contas.semVinculo;
          const antes = await estados(u);
          exigir(!antes.marca && !antes.ativos && !antes.perfis && antes.confirmada);
          const neutra = await pagina('neutra');
          e('entrada');
          const caminho = await login(neutra, u);
          e('destino');
          d.destino = caminho === '/sem-acesso';
          if (d.destino) {
            e('titulo');
            d.titulo = (await titulo(neutra)).includes('Nenhum acesso disponível');
            if (d.titulo) {
              e('saida');
              d.saida = await visivel(unico(neutra, 'Sair'));
            }
          }
          d.neutra = Boolean(d.destino && d.titulo && d.saida);
          return resultado(
            d.neutra,
            'Conta neutra com saída.',
            'Entrada desviou do destino neutro.',
          );
        }
        e('massa sintética isolada por bloco');
        aoSair(async (falhou) => {
          if (falhou || id === abertos.at(-1)) await restaurar();
          if (falhou) {
            const aberta = p;
            p = who = plano = inv = cl = undefined;
            estado = 'livre';
            suspendeu = false;
            await h.fechar(aberta);
          }
        });
        await preparar(alvo);
        d.massa = await conferir(alvo);
        if (id === 'S2-20.transicao') {
          d.antesDaMarca = !(await estados(who)).marca;
          return resultado(d.antesDaMarca, 'Ativo antes da marca.', 'Preparação incompatível.');
        }
        if (id === 'S2-02.volta') {
          d.suspensao = await h.evento(inv, 'partner.link.suspended', 'staff', cl.owner);
          d.volta = await h.evento(inv, 'partner.link.resumed', 'staff', cl.owner);
          d.ativacao = await h.evento(inv, 'partner.link.activated', 'partner', who);
          return resultado(
            [d.suspensao, d.volta, d.ativacao].every((v) => v.n === 1 && v.corretos === 1),
            'Três nomes, atores e correlações distintos.',
            'Transição incorreta na auditoria.',
          );
        }
        if (alvo === 'ilegivel') {
          const pg = await pagina('opcao');
          d.aviso =
            (await login(pg, who)) === '/login' &&
            (await titulo(pg)).includes('Não foi possível verificar seu acesso agora');
          d.preservada = (await ir(pg, '/sem-acesso')) === 200 && caminho(pg) === '/sem-acesso';
          return resultado(
            d.aviso && d.preservada,
            'Opção ilegível preservou sessão.',
            'Aviso ou sessão divergente.',
          );
        }
        if (id.includes('.login.')) {
          const ref = id.replace('.login.', '.');
          const mesma =
            vizinho?.id === ref && vizinho.conta === who && q.ids.get(ref)?.estado === 'PASS';
          e('entrada sem convite concorrente');
          const r = await conferirMotivo(
            h,
            await pagina('entrada'),
            who,
            d,
            false,
            mesma,
            local('/sem-acesso'),
          );
          d.massaApos = await conferir(alvo);
          return r;
        }
        const abre = ['livre', 'cancelado', 'expirado', 'revogado'].includes(alvo);
        const titular = who;
        const leitura = await porta(h, p, titular, plano, abre, d, e);
        if (abre || leitura[0] !== true) return leitura;
        if (id !== 'S2-20.pendente.sim' && id !== 'S2-20.ativo.sim') {
          vizinho = { id, conta: who };
          return leitura;
        }
        e('entrada de controle na mesma conta e estado');
        d.controle = {};
        const controle = await conferirMotivo(
          h,
          await pagina('entrada'),
          titular,
          d.controle,
          true,
          titular === who,
          local('/sem-acesso'),
        );
        d.controle.massaApos = await conferir(alvo);
        return controle[0] === true ? leitura : controle;
      });
    }
  } finally {
    await restaurar();
  }
}

async function encerrada(h, antiga) {
  const [r]=await h.sql`select not exists(select from auth.sessions where id=${antiga.id})
    and not exists(select from auth.refresh_tokens where session_id=${antiga.id} and not revoked) ok`;
  return r.ok === true;
}

export async function novasContas(h) {
  const id='S2-06.mantida';
  await h.q.caso(id,casos[id],async(d,e)=>{
    e('precondicao');
    const who=await h.lab.authUser('mantida');
    const auth=h.sdk();
    const r=await auth.signInWithPassword({email:who.email,password:who.password});
    exigir(!r.error && r.data.user.id===who.id && r.data.session);
    const [antiga]=await h.sql`select s.id from auth.sessions s where s.user_id=${who.id}
      and exists(select from auth.refresh_tokens where session_id=s.id and not revoked)`;
    exigir(antiga);
    const preparadas=await h.sql`update auth.users set email_confirmed_at=null
      where id=${who.id} and email=${who.email} and last_sign_in_at is not null and email_confirmed_at is not null
      returning id`;
    exigir(preparadas.length===1 && !(await encerrada(h,antiga)));
    return caixaNova(h,who,antiga,d,e);
  });
}
async function caixaNova(h, who, antiga, d, etapa) {
  const { lab, sql } = h;
  const cl = await lab.clinic('Conta em verificação');
  const inv = await lab.invite(cl, who.email);
  const p = await h.pagina('caixa');

  const velha = who.password,
    caixa = {};
  try {
    etapa('controle antes do envio');
    const [previa] =
      await sql`select count(*)::int n from auth.users where lower(email)=${who.email} and deleted_at is null`;
    const primeira = await h.testarEntrada(who, velha);
    caixa.antesEnvio = primeira.recusada;
    caixa.controleInicial = previa.n === 1 && primeira.conhecida;
    d.caixa = caixa;
    etapa('enviar confirmação para caixa sintética');
    await ir(p, '/parceiro/convite#t=' + inv.token);
    await unico(p, 'Enviar código para o meu e-mail').click();
    for (let i = 0; i < 40 && !lab.caixa(who).length; i++) await esperar(250);
    d.mensagens = lab.caixa(who).length;
    const [m] = lab.caixa(who);
    exigir(m && d.mensagens === 1);
    const valor = m.text.match(/^\s*(\d{6,10})\s*$/m)?.[1];
    exigir(valor);
    const [ini] = await sql`select id, email_confirmed_at is null pendente,
   (raw_app_meta_data->'qoro_partner'->>'password')='pending' as marcado,
   (select count(*)::int from auth.sessions s where s.user_id=u.id) sessoes,
   (select count(*)::int from public.clinic_partner_links where id=${inv.linkId} and status='ativo') ativos
   from auth.users u where lower(email)=${who.email} and deleted_at is null`;
    exigir(ini);
    const [origemConta] = await sql`select last_sign_in_at is null sem_entrada
      from auth.users where id=${ini.id}`;
    d.semLogin = origemConta?.sem_entrada === true;

    d.nova = ini.id !== who.id;
    d.pendente = ini.pendente;
    d.semSessao = !ini.sessoes;

    d.marcada = Boolean(ini.marcado);
    const estado = await lab.v2.recuperacao(who);
    d.pendenteConfirmada = estadoRecuperacao(estado, false);
    if (!d.pendenteConfirmada && estado?.contas !== 1)
      return [null, 'Sem confirmação da conta sintética.'];
    if (!ini.pendente || ini.ativos || d.nova || d.semLogin || !d.marcada || !d.pendenteConfirmada)
      return [false, 'A identidade anterior ou o estado pendente não foram preservados.'];
    caixa.aposEnvio = (await h.testarEntrada(who, velha)).recusada;
    etapa('confirmar e interromper antes da ativação');
    await p.locator('#partner-code').fill(valor);
    await unico(p, 'Confirmar código').click();
    await p.locator('#partner-password').waitFor();
    const meio = await lab.v2.recuperacao(who);
    caixa.posse = estadoRecuperacao(meio, true);
    caixa.ativouAntes = Number(meio?.ativos) > 0;
    caixa.pulouCredencial =
      (await unico(p, 'Aceitar convite').isVisible()) ||
      (await unico(p, 'Configurar autenticador').isVisible());
    etapa('codigo');
    caixa.semPropria = (await h.testarEntrada(who, velha)).recusada;
    etapa('senha');
    const nova = segredo();
    await p.locator('#partner-password').fill(nova);
    await p.locator('#partner-confirm').fill(nova);
    await unico(p, 'Criar senha').click();
    await unico(p, 'Configurar autenticador').click();
    const ref = await h.criarFator(p);
    await unico(p, 'Aceitar convite').waitFor();
    const alvo = { id: ini.id, email: who.email, password: nova },
      row = { p, cl, inv, who: alvo, ref };
    d.antes = await h.estados(alvo);
    exigir(d.antes.confirmada && !d.antes.ativos);
    d.fechadaAntes = await encerrada(h, antiga);
    etapa('sessao');
    if (!d.fechadaAntes) return [false, "Sessão anterior ainda ativa."];
    etapa('recarga');
    await p.reload({ waitUntil: 'domcontentloaded' });
    etapa('ativacao');
    await h.finalizar(row);
    d.depois = await h.estados(alvo);
    d.ativacao = await h.evento(inv, 'partner.link.activated', 'partner', alvo);

    const activou =
      d.depois.ativos === 1 &&
      d.depois.verificados === 1 &&
      d.depois.altas === 1 &&
      d.depois.marca &&
      d.ativacao.n === 1 &&
      d.ativacao.corretos === 1;
    if (!activou) return [false, 'Número de ativações ou trilha divergente.'];
    etapa('credencial anterior e nova depois da ativação');
    caixa.aposAtivar = (await h.testarEntrada(who, velha)).recusada;
    caixa.novaAceita = (await h.testarEntrada(who, nova)).recusada === false;
    const [certo, frase] = provaCaixa(caixa);
    if (certo !== true) return [certo, frase];
    d.fechadaDepois=await encerrada(h,antiga);
    const [conta]=await sql`select count(*)::int n from auth.users where lower(email)=${who.email} and deleted_at is null`;
    d.unica=conta.n===1;
    return resultado(d.fechadaAntes && d.fechadaDepois && d.unica && !d.nova && !d.semLogin &&
      d.pendenteConfirmada && !d.depois.perfis,
      'Identidade mantida. Sessão antiga encerrada antes de ativar e só a nova credencial entrou.',
      'Identidade, ativação ou encerramento da sessão não conferem.');
  } finally {
    await h.fechar(p);
  }
}

export async function vinculos(h) {
  const {lab,q,sql,clinicas:{alfa,beta},contas:{contador:who}}=h;
  const fazer=(id,fn)=>q.caso(id,casos[id],fn);
  const fatores=()=>sql`select id from auth.mfa_factors where user_id=${who.id}
    and factor_type='totp' and status='verified' order by id`;
  const ler=async(p,inv)=>lab.pedir(p,local('/parceiro/'+inv.linkId));
  let a,b,p,ref,principal;
  await fazer('S2-14.reemissao',async d=>{
    const row=await h.convite(who,alfa,'contabil','contador');
    await h.finalizar(row);
    p=h.manter(row.p);
    a=row.inv;
    ref=row.ref;
    const antes=await fatores();
    exigir(antes.length===1);
    principal=antes[0].id;
    b=await lab.invite(beta,who.email);
    const novo=bytes();
    await h.gestao(beta,tx=>tx`select public.parceiro_convite_reenviar(${beta.id},${b.linkId},
      ${Buffer.from(hash(novo),'hex')},${beta.owner.id},${randomUUID()})`);
    const depois=await fatores();
    const ev=await h.evento(b,'partner.invite.resent','staff',beta.owner);
    d.mantido=depois.length===1 && depois[0].id===principal;
    d.reemissao=ev.n===1 && ev.corretos===1;
    const comum=await h.pagina('contador');
    d.desafio=await h.login(comum,who)==='/login/mfa' && await visivel(comum.locator('#mfa-code'));
    const r=await ler(comum,a);
    d.oculto=[303,307,308].includes(r.status) && r.destino && new URL(r.destino,h.base).pathname==='/login/mfa' && !r.corpo.includes(alfa.nome);
    if(!d.desafio||!d.oculto||!d.mantido)return [false,'O reenvio alterou o fator ou o desafio.'];
    b={...b,token:novo};
    await ir(p,'/parceiro/convite#t='+novo);
    await h.finalizar({p,cl:beta});
    d.vinculos=(await h.estados(who)).ativos;
    return resultado(d.reemissao && d.vinculos===2,'Fator mantido após reemissão.','Trilha ou vínculos divergentes.');
  });
  await fazer('S2-14.outro',async d=>{
    exigir(q.ids.get('S2-14.reemissao')?.estado==='PASS');
    const entrar=async()=>{
      const auth=h.sdk();
      const r=await auth.signInWithPassword({email:who.email,password:who.password});
      exigir(!r.error && r.data.user.id===who.id);
      return auth;
    };
    const usar=async(auth,fator,chave)=>{
      const r=await auth.mfa.challengeAndVerify({factorId:fator,code:await h.codigo(chave)});
      exigir(!r.error && r.data.user.id===who.id);
    };
    const auth=await entrar();
    await usar(auth,principal,ref);
    const outro=await auth.mfa.enroll({factorType:'totp',friendlyName:'Reserva'});
    exigir(!outro.error && outro.data.id!==principal);
    const reserva={valor:outro.data.totp.secret};
    await usar(auth,outro.data.id,reserva);
    exigir(!(await auth.signOut({scope:'local'})).error);
    const nova=await entrar();
    const nivel=async()=>{
      const z=await nova.mfa.getAuthenticatorAssuranceLevel();
      exigir(!z.error);
      return z.data.currentLevel;
    };
    d.inicial=await nivel()==='aal1';
    await usar(nova,outro.data.id,reserva);
    d.elevada=await nivel()==='aal2';
    const xs=await fatores();
    d.ambos=xs.length===2 && [principal,outro.data.id].every(id=>xs.some(x=>x.id===id));
    exigir(!(await nova.signOut({scope:'local'})).error);
    return resultado(d.inicial && d.elevada && d.ambos,'Entrada independente com o segundo fator.','Nível ou fatores divergentes.');
  });
  await fazer('S2-17.detalhes',async d=>{
    exigir(q.ids.get('S2-14.reemissao')?.estado==='PASS');
    const pares=[[alfa,a],[beta,b]];
    for (const [cl,inv] of pares) {
      const r=await ler(p,inv);
      exigir(r.status===200 && r.corpo.includes(cl.nome));
    }
    for(const [cl,inv] of pares)await h.mudar(cl,inv,'revogar');
    d.neutra=await ir(p,'/parceiro')===200 && caminho(p)==='/parceiro' && (await titulo(p)).includes('não tem acesso a nenhuma clínica');
    d.recusados=0;
    const expoe=texto=>pares.some(([cl])=>texto.includes(cl.nome)) ||
      /Resumo financeiro do mês|Lançamentos do mês|Total recebido|Pagamentos|Vinculados|Resumo do mês corrente|ferramentas desta clínica|Trocar de clínica/i.test(texto);
    for(const [,inv] of pares){
      const url=local('/parceiro/'+inv.linkId);
      const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
      exigir(r && r.status()<500 && r.status()!==429);
      const corpo=await r.text();
      const aviso=await visivel(p.getByText('Página não encontrada',{exact:true}));
      const tela=await titulo(p);
      if(expoe(corpo) || expoe(tela))return [false,'Conteúdo de clínica após revogação.'];
      if([200,404].includes(r.status()) && !r.request().redirectedFrom() && r.url()===url && p.url()===url &&
        aviso && tela.includes('O endereço não existe ou foi movido.'))d.recusados++;
    }
    d.fim=await h.estados(who);
    return resultado(d.neutra && d.recusados===2 && d.fim.ativos===0 && d.fim.marca && d.fim.altas>0,
      'Ambos os detalhes recusados com sessão confirmada.','Acesso divergente após revogar os dois vínculos.');
  });
  await fazer('S2-20.marca',async d=>{
    const antes=await h.estados(who);
    exigir(p && antes.marca && !antes.ativos && !antes.perfis && !antes.suspensos);
    const [pendentes]=await sql`select count(*)::int n from public.clinic_partner_links
      where convidado_email=${who.email} and status='convidado' and convite_expira_em>now()`;
    exigir(!pendentes.n);
    d.fechado=await ir(p,'/cadastro')===200 && caminho(p)==='/cadastro' && (await titulo(p)).includes('Cadastro indisponível no momento');
    d.portal=await ir(p,'/parceiro')===200 && caminho(p)==='/parceiro' && (await titulo(p)).includes('não tem acesso a nenhuma clínica');
    const depois=await h.estados(who);
    d.semCriacao=depois.clinicas===antes.clinicas && !depois.perfis && !depois.ativos && depois.marca;
    return resultado(d.fechado && d.portal && d.semCriacao,'Sem vínculo, a marca impediu o cadastro.','Cadastro ou redirecionamento divergente.');
  });
  await fazer('S2-18.revogado',async d=>{
    const [rev]=await sql`select status from public.clinic_partner_links where id=${a.linkId} and clinic_id=${alfa.id}`;
    exigir(rev.status==='revogado');
    const novo=await lab.invite(alfa,who.email);
    const pg=await h.pagina('contador');
    await ir(pg,'/parceiro/convite#t='+a.token);
    d.invalido=await visivel(pg.getByText('Convite inválido ou expirado'));
    await ir(pg,'/login');
    await ir(pg,'/parceiro/convite#t='+novo.token);
    d.aceitavel=await visivel(pg.getByText('Entre na sua conta'));
    const [x]=await sql`select count(*) filter(where id=${a.linkId} and status='revogado')::int antigo,
      count(*) filter(where id=${novo.linkId} and status='convidado')::int novo,
      count(*)::int n from public.clinic_partner_links where clinic_id=${alfa.id} and convidado_email=${who.email}`;
    d.distinta=a.linkId!==novo.linkId && a.token!==novo.token && x.antigo===1 && x.novo===1 && x.n===2;
    return resultado(d.invalido && d.aceitavel && d.distinta,'Outra linha, só a nova referência abre.','Histórico ou convite divergente.');
  });
}
