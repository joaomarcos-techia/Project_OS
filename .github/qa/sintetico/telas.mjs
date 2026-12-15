import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import { contexto,sleep } from './apoio/comum.mjs';
import { fecharPagina, sair } from './observacoes.mjs';
import { comContador,carregarInfra } from './contador.mjs';
const [entrada,out]=process.argv.slice(2);
const etapa=nome=>writeFileSync(join(out,'etapa'),nome);
await comContador(await carregarInfra(),async vars=>{
  const c=await contexto(process.cwd(),entrada,out,'ambiente.json',{vars});
  const {record,confere,subir,person,shot,texto,signIn,pedir,sql}=c;
  try {
    etapa('ajuda');
const ACENTUADO = '/documenta%C3%A7%C3%A3o';
const TELAS = {
  computador: { viewport: { width: 1280, height: 800 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

  const A = await c.clinic('Clínica Sintética da Ajuda');
  const pessoas = {
    gestor: await c.membro(A, 'gestor', 'Gestor sintético'),
    medico: await c.membro(A, 'doctor', 'Médico sintético'),
  };
  const inst = await subir('central', 3100, { contador: 55716 });
  const APP = inst.base;

  for (const [papel, quem] of Object.entries(pessoas)) {
    for (const [tela, opcoes] of Object.entries(TELAS)) {
      const rotulo = `${papel}-${tela}`;
      const page = await person(rotulo, opcoes);
      await sair(page,'goto',()=>page.goto(APP+'/login'));
      await signIn(page, quem);
      await page.waitForLoadState('networkidle');
      const get = (url) => pedir(page, new URL(url, APP).href);
      const acentuado = await get(ACENTUADO);
      confere(`${rotulo}: endereço com acento responde 200 sem salto`, acentuado.status === 200, {
        status: acentuado.status,
        destino: acentuado.destino,
      });
      await c.entrega.janelas.executar(page,'docs',{docs:quem,clinica:A},
        ()=>sair(page,'goto',()=>page.goto(APP+ACENTUADO)));
      await page.waitForLoadState('networkidle');
      await page.locator('#help-search').fill('remarcar');
      const resultado = page.getByRole('link', { name: /Agendar, remarcar e cancelar/ }).first();
      await resultado.waitFor();
      await shot(page, `${rotulo}-busca`);
      await sair(page,'clique',async()=>{
        await resultado.click();
        await page.waitForURL(/agenda$/);
      });
      await page.waitForLoadState('networkidle');
      const visivel = await texto(page);
      const endereco = decodeURIComponent(new URL(page.url()).pathname);
      confere(
        `${rotulo}: busca leva ao guia de agenda`,
        visivel.includes('Agendar, remarcar e cancelar') && endereco === '/documentação/agenda',
        { endereco },
      );
      await shot(page, `${rotulo}-guia`);
      fecharPagina(page);
      await page.context().close();
    }
  }
  etapa('assinatura');
  // Assinatura do plano sintético já criada pelo roteiro. Somente leitura.
  const rota = APP + '/configuracoes/assinatura?visao=detalhes';
  const contrato = async () => {
    const rows = await c.sql`select id, plan_id, price_id, billing_status, billing_provider, current_period_end
      from public.subscriptions where clinic_id = ${A.id}::uuid`;
    if (rows.length !== 1) throw new Error('Esperada uma assinatura sintética');
    return rows[0];
  };
  const antes = await contrato();
  const adm = await person('assinatura-titular');
  await sair(adm,'goto',()=>adm.goto(APP + '/login'));
  await signIn(adm, A.owner);
  const resposta = await sair(adm,'goto',()=>adm.goto(rota));
  const bloco = adm.getByRole('region', { name: 'Condições do contrato' });
  await bloco.waitFor();
  const condicoes = await bloco.innerText();
  const cabecalho = await bloco.getByRole('heading', { level: 2 }).innerText();
  confere('assinatura: titular consulta o contrato ativo com plano', resposta?.status() === 200 &&
    cabecalho.trim().length > 0 && condicoes.includes('Ativo') && antes.billing_status === 'active');
  const opcoes = adm.getByRole('region', { name: 'Opções da assinatura' });
  await opcoes.waitFor();
  const incompleto = (await texto(adm)).includes('Faltam dados para identificar a conta ou a assinatura de origem.');
  confere('assinatura: origem incompleta mostra aviso e não oferece cobrança ou gestão',
    condicoes.includes('Origem em revisão') && incompleto && await opcoes.locator('a,button,form').count() === 0);
  await sair(adm,'reload',()=>adm.reload());
  await bloco.waitFor();
  confere('assinatura: recarregar mantém plano e condições do banco', await bloco.innerText() === condicoes &&
    JSON.stringify(antes) === JSON.stringify(await contrato()));
  fecharPagina(adm);
  await adm.context().close();
  const semDireito = await person('assinatura-medico');
  await sair(semDireito,'goto',()=>semDireito.goto(APP + '/login'));
  await signIn(semDireito, pessoas.medico);
  await sair(semDireito,'goto',()=>semDireito.goto(rota));
  const negada = await texto(semDireito);
  confere('assinatura: médico recebe negativa sem dados do contrato', negada.includes('Sem acesso') &&
    negada.includes('não tem permissão para consultar a assinatura') &&
    await semDireito.locator('[aria-label="Condições do contrato"],[aria-label="Opções da assinatura"]').count() === 0);
  fecharPagina(semDireito);
  await semDireito.context().close();
  confere('assinatura: contrato idêntico após nova sessão e negativa',
    JSON.stringify(antes) === JSON.stringify(await contrato()));


    assert.ok(c.receipt.afirmacoes.every(a=>a.ok));
    etapa('interrupcao');
    {

  const modo='retomada';
  await c.ligarParceiros();
    const A = await c.clinic(`Clínica Retomada ${modo}`);
    const conta = await c.authUser('convidado');
    const { token,linkId } = await c.invite(A, conta.email);
    const parceiro = {conta,clinica:A,vinculo:linkId};
    const passo = (p,tipo,acao) => c.entrega.janelas.executar(p,tipo,{parceiro},acao);
    const abrir = (p) => passo(p,'abrir',()=>sair(p,'goto',()=>p.goto(APP+'/parceiro/convite#t='+token)));
    const verificar = (p) => passo(p,'verificar',async()=>{
      await p.getByRole('button', { name: 'Confirmar', exact: true }).click();
      await p.getByRole('button', { name: 'Aceitar convite' }).waitFor();
    });
    const contar = async () => {
      const [n] = await sql`select
        (select count(*)::int from public.clinics) as clinicas,
        (select count(*)::int from public.profiles where id = ${conta.id}::uuid) as perfis,
        (select count(*)::int from public.clinic_partner_links where clinic_id = ${A.id}::uuid) as vinculos,
        (select string_agg(status, ',') from public.clinic_partner_links where clinic_id = ${A.id}::uuid) as situacao,
        (select count(*)::int from partner_internal.partner_logins where user_id = ${conta.id}::uuid) as logins,
        (select count(*)::int from auth.mfa_factors where user_id = ${conta.id}::uuid and status = 'verified') as fatores,
        (select raw_app_meta_data->'qoro_partner'->>'login' is not null from auth.users where id = ${conta.id}::uuid) as marca`;
      return n;
    };
    const antes = await contar();
    confere(`${modo}: conta começa sem perfil nem marca`, antes.perfis === 0 && !antes.marca, antes);

    // ── 1. Primeiro acesso até o aceite, com o provisionamento interrompido ──
    const p1 = await person(`${modo}-1`);
    await abrir(p1);
    await p1.getByRole('link', { name: 'Ir para o login' }).waitFor();
    await sair(p1,'clique',async()=>{
      await p1.getByRole('link', { name: 'Ir para o login' }).click();
      await p1.waitForURL(/\/login/);
    });
    await signIn(p1,conta,parceiro,true);
    await p1.waitForURL(/\/parceiro\/convite/);
    record(`${modo} primeiro-login`, { destino: new URL(p1.url()).pathname });
    await passo(p1,'inscrever',async()=>{
      await p1.getByRole('button', { name: 'Configurar autenticador' }).click();
      await p1.locator('#partner-totp').waitFor();
    });
    const seed = (await p1.locator('p.font-mono').textContent()).trim();
    if (Date.now()%30000>22000) await sleep(31000-Date.now()%30000);
    await p1.locator('#partner-totp').fill(c.totp(seed));
    await verificar(p1);
    await sql.unsafe(`create function public.c9_para_provisionamento() returns trigger language plpgsql as
      $$ begin raise exception 'c9-sintetico: provisionamento interrompido'; end $$`);
    await sql.unsafe(`create trigger c9_para_provisionamento before insert on partner_internal.partner_logins
      for each row execute function public.c9_para_provisionamento()`);
    await passo(p1,'interromper',async()=>{
      await p1.getByRole('button', { name: 'Aceitar convite' }).click();
      await p1.getByText('Não foi possível concluir agora').waitFor();
    });
    await shot(p1, `${modo}-01-provisionamento-interrompido`);
    await sql.unsafe('drop trigger c9_para_provisionamento on partner_internal.partner_logins');
    await sql.unsafe('drop function public.c9_para_provisionamento()');
    const interrompido = await contar();
    confere(
      `${modo}: aceito no banco, sem login de parceiro e sem marca`,
      interrompido.situacao === 'ativo' && interrompido.logins === 0 && !interrompido.marca,
      interrompido,
    );

    // ── 2. Sessão encerrada no servidor ──
    // Fechar a leitura antes de alterar as sessões. A aba mantém os cookies
    // para o controle de sessão antiga na mesma origem.
    await sair(p1,'goto',()=>p1.goto('about:blank'));
    const removidas = await sql`delete from auth.sessions where user_id = ${conta.id}::uuid returning id`;
    assert.ok(removidas.length>0);
    await sair(p1,'goto',()=>p1.goto(`${APP}/parceiro`));
    await p1.waitForLoadState('networkidle');
    confere(`${modo}: sessão antiga deixa de valer (vai ao login)`, new URL(p1.url()).pathname === '/login', {
      sessoesRemovidas: removidas.length,
      destino: new URL(p1.url()).pathname,
    });
    fecharPagina(p1);
    await p1.context().close();

    // Volta pelo login com uma sessão nova.
    etapa('login');
    const p2 = await person(`${modo}-2`);
    await sair(p2,'goto',()=>p2.goto(`${APP}/login`));
    await signIn(p2,conta,parceiro);
    await p2.waitForURL((url) => url.pathname !== '/login');
    await p2.waitForLoadState('networkidle');
    const destino = new URL(p2.url()).pathname;
    confere(`${modo}: nova tentativa pelo login leva ao convite`, destino === '/parceiro/convite', { destino });
    await shot(p2, `${modo}-03-convite-sem-o-link`);

    // ── 4. Abre o primeiro link (já aceito) e termina ──
    etapa('mfa');
    await sair(p2,'goto',()=>p2.goto('about:blank'));
    await abrir(p2);
    await p2.locator('#partner-totp').waitFor();
    await passo(p2,'reabrir',()=>sair(p2,'reload',()=>p2.reload()));
    await p2.locator('#partner-totp').waitFor();
    await sleep(31000-Date.now()%30000); // não reaproveitar o código do segundo fator na mesma janela
    await p2.locator('#partner-totp').fill(c.totp(seed));
    await verificar(p2);
    await passo(p2,'aceitar',async()=>{
      await p2.getByRole('button', { name: 'Aceitar convite' }).click();
      await p2.getByRole('button', { name: 'Continuar' }).waitFor();
    });
    await sair(p2,'continuar',async()=>{
      await p2.getByRole('button', { name: 'Continuar' }).click();
      await p2.waitForURL(/\/parceiro$/);
    });
    await p2.getByRole('link', { name: new RegExp(A.nome) }).first().waitFor();
    await shot(p2, `${modo}-04-acesso-retomado`);
    const fim = await contar();
    confere(
      `${modo}: retomado com um vínculo, um login, um segundo fator, nenhuma clínica nova e nenhum perfil`,
      fim.vinculos === 1 && fim.situacao === 'ativo' && fim.logins === 1 && fim.fatores === 1 && fim.marca === true &&
        fim.perfis === 0 && fim.clinicas === interrompido.clinicas,
      fim,
    );


      fecharPagina(p2);
      await p2.context().close();
    }
    assert.ok(c.receipt.afirmacoes.every(a=>a.ok));
  } finally {await c.encerrar();}
  assert.equal(c.problems.length,0);
  writeFileSync(join(out,'provas.json'),JSON.stringify({ajuda:2,larguras:2,assinatura:3,retomada:2,
    afirmacoes:c.receipt.afirmacoes.length}),{flag:'wx'});
},etapa);
