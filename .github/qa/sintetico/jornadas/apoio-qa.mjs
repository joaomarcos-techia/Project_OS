import { fecharPagina } from '../observacoes.mjs';
import { atual, ativo, aoSair, limitar } from './controle.mjs';
import { recusaDeSessao, entradaRecusada, credencialConhecida } from './regras.mjs';

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { esperar, exigir, ir, local, caminho, unico, titulo, piso, resultado } from './provas.mjs';
export function apoio({ lab: original, base, contas, clinicas }, q) {

  const lab = {
    ...original,
    async pedir(p, url) {
      ativo();
      const r = await original.pedir(p, url);
      ativo();
      exigir(Number.isInteger(r.status) && r.status !== 429 && r.status < 500);
      exigir(r.sessaoEnviada === (atual().id !== 'AJ.anonimo'));
      return r;
    },
    v2: {
      ...original.v2,
      janela: (modo, acao, alvo) => original.v2.janela(modo, () => limitar(acao, 75000), alvo),
    },
  };
  const { sql } = lab;
  const req = createRequire(join(process.cwd(), 'package.json'));
  const usadas = new WeakMap(),
    abertas = new Set(),
    cedidas = new WeakSet();
  const manter = (p) => {
    ativo();
    cedidas.add(p);
    return p;
  };
  const emUso = (p) => {
    ativo();
    exigir(abertas.has(p) && !p.isClosed());
    aoSair(async (falhou) => {
      if (falhou) await fechar(p);
    });
  };
  const aguardarJanela = q.entrada;
  const sdk = () =>
    req('@supabase/supabase-js').createClient('http://127.0.0.1:55713', lab.jwt('anon'), {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    }).auth;
  const conta = (who) => exigir(who?.email?.endsWith('@c9.example.invalid') && who.password);

  async function testarEntrada(who, valor) {
    exigir(who?.email?.endsWith('@c9.example.invalid') && valor);
    const auth = sdk(),
      r = await auth.signInWithPassword({ email: who.email, password: valor });
    const z = {
      sessao: Boolean(r.data?.session),
      status: Number(r.error?.status) || 0,
      codigo: r.error?.code ?? '',
    };
    if (z.sessao) exigir(!(await auth.signOut({ scope: 'local' })).error);
    return { recusada: entradaRecusada(z), conhecida: credencialConhecida(z) };
  }
  async function pagina(tag) {
    piso();
    ativo();
    const pg = await lab.person(tag, {
      viewport: { width: 1152, height: 860 },
      serviceWorkers: 'block',
    });
    if (atual().sinal.aborted) {
      await pg.context().close();
      ativo();
    }
    aoSair(async (falhou) => {
      if (falhou || !cedidas.has(pg)) await fechar(pg);
    });
    pg.setDefaultTimeout(18000);
    pg.setDefaultNavigationTimeout(45000);
    abertas.add(pg);
    return pg;
  }
  async function fechar(p) {
    if (p && abertas.has(p)) {
      fecharPagina(p);
      await limitar(() => p.context().close(), 7500, new AbortController().signal);
    }
    abertas.delete(p);
  }
  async function fecharTudo(exceto = []) {
    const fins = await Promise.allSettled([...abertas].filter((p) => !exceto.includes(p)).map(fechar));
    exigir(fins.every((z) => z.status === 'fulfilled'));
  }
  async function login(p, who, abrir = true) {
    conta(who);
    if (abrir) await ir(p, '/login');
    exigir(caminho(p) === '/login');
    await p.locator('#email').fill(who.email);
    await p.locator('#password').fill(who.password);
    await aguardarJanela(who);
    await unico(p, 'Entrar').click();
    try {
      await p.waitForURL((u) => u.pathname !== '/login', { timeout: 19000 });
    } catch (err) {
      if (err.name !== 'TimeoutError' || caminho(p) !== '/login') throw err;
    }
    await p.waitForLoadState('domcontentloaded');
    local(p.url());
    if (caminho(p) === '/parceiro') {
      await p.locator('#mfa-code, form[action="/logout"] button').first().waitFor({ timeout: 18000 });
      local(p.url());
    }
    if (caminho(p) === '/login') {
      const msg = await titulo(p);
      if (/muitas tentativas|aguarde|limite de|tente mais tarde|temporariamente/i.test(msg))
        throw Error('infra');
      if (!/verificar seu acesso agora/.test(msg)) throw Error('precondicao');
    }
    return caminho(p);
  }
  async function codigo(ref) {
    exigir(ref?.valor);
    let n = Date.now();
    if (usadas.get(ref) === Math.floor(n / 30000) || n % 30000 > 21500)
      await esperar(31100 - (n % 30000));
    usadas.set(ref, Math.floor(Date.now() / 30000));
    return lab.totp(ref.valor);
  }
  async function confirmar(p, ref, input = '#mfa-code') {
    await p.locator(input).waitFor();
    await p.locator(input).fill(await codigo(ref));
    await unico(p, 'Confirmar').click();
  }
  async function criarFator(p) {
    await p.locator('#partner-totp').waitFor();
    const ref = { valor: (await p.locator('p.font-mono').first().textContent()).trim() };
    exigir(/^[A-Z2-7=\s]{12,}$/i.test(ref.valor));
    await confirmar(p, ref, '#partner-totp');
    return ref;
  }
  async function estados(who) {
    const [v] = await sql`select
   (select count(*)::int from auth.sessions where user_id=${who.id}) sessoes,
   (select count(*)::int from auth.sessions where user_id=${who.id} and aal='aal2') altas,
   (select count(*)::int from auth.mfa_factors where user_id=${who.id} and status='verified') verificados,
   (select count(*)::int from public.profiles where id=${who.id}) perfis,
   (select count(*)::int from public.clinic_partner_links where user_id=${who.id} and status='ativo') ativos,
   (select count(*)::int from public.clinic_partner_links where user_id=${who.id} and status='suspenso') suspensos,
   (select count(*)::int from partner_internal.partner_logins where user_id=${who.id} and estado='ativo') logins,
   (select count(*)::int from public.clinics) clinicas,
   (raw_app_meta_data->'qoro_partner'->>'login') is not null marca,
   coalesce(banned_until>now(),false) banida, email_confirmed_at is not null confirmada
   from auth.users where id=${who.id}`;
    exigir(v);
    return v;
  }
  async function prepararSA(who) {
    conta(who);
    const auth = sdk(),
      login = await auth.signInWithPassword({ email: who.email, password: who.password });
    exigir(!login.error && login.data.user.id === who.id);
    try {
      const f = await auth.mfa.enroll({ factorType: 'totp' });
      exigir(!f.error);
      const ref = { valor: f.data.totp.secret };
      exigir(
        !(await auth.mfa.challengeAndVerify({ factorId: f.data.id, code: await codigo(ref) })).error,
      );
      const rows =
        await sql`update public.profiles set mfa_enrolled_at=now() where id=${who.id} and role='super_admin' and clinic_id is null returning 1`;
      exigir(rows.length === 1);
      return { ref, who };
    } finally {
      exigir(!(await auth.signOut({ scope: 'local' })).error);
    }
  }
  async function abrirSA(pre, tag) {
    const p = await pagina(tag);
    exigir((await login(p, pre.who)) === '/login/mfa');
    await confirmar(p, pre.ref);
    await p.waitForURL((u) => u.pathname.startsWith('/admin'));
    exigir((await ir(p, '/admin/suporte')) === 200 && (await estados(pre.who)).altas === 1);
    await p.locator('input[name=partnerUserId]').first().waitFor();
    return { ...pre, p: manter(p) };
  }
  async function convite(who, cl, kind, tag) {
    conta(who);
    const inv = await lab.invite(cl, who.email, kind),
      p = await pagina(tag);
    await ir(p, '/parceiro/convite#t=' + inv.token);
    await p.getByRole('link', { name: 'Ir para o login' }).click();
    await p.waitForURL((u) => u.pathname === '/login');
    exigir((await login(p, who, false)) === '/parceiro/convite');
    await unico(p, 'Configurar autenticador').click();
    const ref = await criarFator(p);
    await unico(p, 'Aceitar convite').waitFor();
    return { who, cl, inv, p, ref };
  }
  async function finalizar(row) {
    const { p, cl } = row;
    await unico(p, 'Aceitar convite').click();
    await unico(p, 'Continuar').click();
    await p.waitForURL((u) => u.pathname === '/parceiro');
    await p
      .getByRole('link', { name: new RegExp(cl.nome) })
      .first()
      .waitFor();
  }
  async function evento(inv, acao, ator, who) {
    const [e] = await sql`select count(*)::int n, count(*) filter (where (a.after->>'ator')=${ator}
   and a.request_id=a.correlation_id::text and a.user_id is not distinct from ${who?.id ?? null}::uuid)::int corretos
   from public.audit_events a where resource_type='clinic_partner_link' and resource_id=${inv.linkId}::text and action=${acao}`;
    return e;
  }
  async function gestao(cl, fn) {
    return sql.begin(async (tx) => {
      await tx`select set_config('app.current_clinic',${cl.id},true), set_config('app.current_user',${cl.owner.id},true)`;
      return fn(tx);
    });
  }
  async function mudar(cl, inv, tipo) {
    const k = randomUUID();
    await gestao(
      cl,
      (tx) =>
        tx`select public.parceiro_vaga_mudar(${cl.id}::uuid,${inv.linkId}::uuid,${tipo},'ensaio local',${cl.owner.id}::uuid,${k}::uuid)`,
    );
  }
  async function medir(tag, fn, d) {
    ativo();
    let ativoRegistro = true;
    const terminar = async () => {
      if (ativoRegistro) {
        await lab.desligarRegistro();
        ativoRegistro = false;
      }
    };
    aoSair(terminar);
    await lab.ligarRegistro();
    ativo();
    try {
      const { resultado: ret, consultas: t } = await lab.contarConsultas(tag, fn);
      d.contagem = {
        dedicadas: t.parceiro.length,
        demais: t.app.length,
        auth: t.auth,
        api: [...t.app, ...t.parceiro].filter((x) => /partner_api/i.test(x)).length,
        financeiro: t.parceiro.filter((x) => /financeiro_mes/i.test(x)).length,
      };
      return ret;
    } finally {
      await terminar();
    }
  }
  async function transicao(op, acao, want) {
    const p = op.p,
      bt =
        acao === 'abrir'
          ? unico(p, 'Abrir pedido')
          : p.locator('button[name=operation][value=' + acao + ']');
    const campo = bt.locator('xpath=ancestor::form[1]').locator('input[name=stepUpCode]');
    await campo.waitFor();
    await campo.fill(await codigo(op.ref));
    await bt.click();
    const passo = p.getByText(want).first(),
      erro = p
        .getByText(
          /Você não pode realizar|Não foi possível confirmar o resultado|Confira os dados e use um código novo/,
        )
        .first();
    await passo.or(erro).first().waitFor({ timeout: 28000 });
    exigir(await passo.isVisible());
  }
  async function suporte(row, sa, d, etapa) {
    const { who, cl } = row;
    d.antes = await estados(who);
    exigir(d.antes.ativos > 0 && d.antes.verificados === 1);
    etapa('inscrição real das duas contas de suporte');
    for (const [key, tag, who] of [
      ['um', 'SA1', contas.admin1],
      ['dois', 'SA2', contas.admin2],
    ]) {
      if (!sa[key]) sa[key] = await abrirSA(await prepararSA(who), tag);
      else {
        exigir((await estados(who)).altas === 1);
        await ir(sa[key].p, '/admin/suporte');
        await sa[key].p.locator('input[name=partnerUserId]').first().waitFor();
      }
    }
    const { um, dois } = sa;
    exigir(um.who.id !== dois.who.id && um.p.context() !== dois.p.context());
    etapa('abertura pelo primeiro administrador');
    await um.p.locator('input[name=partnerUserId]').first().fill(who.id);
    await transicao(um, 'abrir', /Aguardando conferência/);
    const id = await um.p.locator('input[name=requestId]:visible').first().inputValue();
    exigir(/^[a-f\d-]{36}$/i.test(id));
    etapa('verificação de identidade');
    await um.p.locator('select[name=method]').selectOption('video');
    await um.p.locator('select[name=verified]').selectOption('sim');
    await transicao(um, 'verificar', /Aguardando aprovação/);
    d.semAutoAprovacao = (await um.p.locator('button[value=aprovar]').count()) === 0;
    etapa('aprovação por outra pessoa');
    await dois.p.locator('input[name=requestId]:visible').fill(id);
    await dois.p
      .locator('form')
      .filter({ has: dois.p.locator('input[value=consultar]') })
      .locator('button')
      .click();
    await dois.p
      .getByText(/Aguardando aprovação/)
      .first()
      .waitFor();
    await transicao(dois, 'aprovar', /Aprovado\. A recuperação/);
    etapa('remoção e encerramento');
    await transicao(dois, 'executar', /Recuperação concluída/);
    d.depois = await estados(who);
    const [n] = await sql`select
    (select count(*)::int from partner_internal.mfa_recovery_requests where id=${id} and status='executado' and partner_id=${who.id} and operator_id=${um.who.id} and approver_id=${dois.who.id}) finais,
    (select count(*)::int from public.audit_events where clinic_id=${cl.id} and action='partner.mfa.recovered' and resource_id=${who.id}::text and user_id=${dois.who.id} and correlation_id=${id}::uuid and after->>'ator'='platform_admin') trilha,
    (select count(*)::int from public.outbox where event_type='identity.partner_mfa.recovered' and correlation_id=${id} and payload->>'recipient'='partner') pessoais,
    (select count(*)::int from public.outbox where event_type='identity.partner_mfa.recovered' and correlation_id=${id} and payload->>'recipient'='clinic' and clinic_id=${cl.id}) clinica`;
    d.fecho = n;
    const antigo = await lab.pedir(row.p, base + '/parceiro');
    d.httpAnterior = Number(antigo.status) || 0;
    d.sessaoEnviada = antigo.sessaoEnviada === true;
    d.antigaNegada = recusaDeSessao(antigo, base);
    if (d.antigaNegada === null)
      return [null, 'Sessão original não confirmada na leitura após recuperação.'];
    return resultado(
      d.semAutoAprovacao &&
        Object.values(n).every((k) => k === 1) &&
        d.depois.sessoes === 0 &&
        d.depois.verificados === 0 &&
        d.depois.ativos === 1 &&
        d.antigaNegada,
      'Dois operadores, uma conclusão, avisos na fila, sessão anterior recusada.',
      'Conclusão, trilha, sessões ou avisos divergiram depois da remoção.',
    );
  }
  return {
    lab,
    sql,
    base,
    contas,
    clinicas,
    q,
    manter,
    emUso,
    pagina,
    fechar,
    fecharTudo,
    login,
    codigo,
    confirmar,
    criarFator,
    estados,
    convite,
    finalizar,
    evento,
    gestao,
    mudar,
    medir,
    suporte,
    sdk,
    testarEntrada,
    prepararSA,
    abrirSA,
  };
}
