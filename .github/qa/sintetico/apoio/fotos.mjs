// Somente para a pilha efêmera do laboratório. Identidades, cookies e
// fotografias completas não saem destas funções.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual as iguais } from 'node:util';
import assert from 'node:assert/strict';

export function sessaoDaPagina(cookies, chave, usuario, nova) {
  try {
    const seletores = cookies.filter(x => x.name === 'qoro-auth-session');
    if (seletores.length !== 1 || !/^[a-f0-9]{32}$/.test(seletores[0].value)) return false;
    const nome = 'sb-127-auth-token-v2-' + seletores[0].value;
    const partes = cookies.filter(x => x.name === nome || x.name.startsWith(nome + '.'))
      .sort((a,b) => Number(a.name.slice(nome.length+1))-Number(b.name.slice(nome.length+1)));
    if (!partes.length || ![...seletores,...partes].every(x => x.httpOnly && x.secure &&
        x.domain === '127.0.0.1' && x.path === '/' && x.value)) return false;
    if (!(partes.length === 1 && partes[0].name === nome) &&
        !partes.every((x,i) => x.name === nome + '.' + i)) return false;
    const texto = partes.map(x => x.value).join('');
    const raw = texto.startsWith('base64-') ? Buffer.from(texto.slice(7),'base64url').toString() : texto;
    const jwt = JSON.parse(raw).access_token.split('.');
    if (jwt.length !== 3 || JSON.parse(Buffer.from(jwt[0],'base64url')).alg !== 'HS256') return false;
    const sig = createHmac('sha256',chave).update(jwt[0]+'.'+jwt[1]).digest();
    if (!timingSafeEqual(sig,Buffer.from(jwt[2],'base64url'))) return false;
    const payload = JSON.parse(Buffer.from(jwt[1],'base64url'));
    return !!nova && payload.sub === usuario && payload.session_id === nova;
  } catch { return false; }
}

const adicionados = (a,b) => b.filter(id => !a.includes(id));
export async function login(sql, conta, pepper) {
  const hash = createHmac('sha256',pepper).update(conta.email.trim().toLowerCase()).digest('hex');
  const [foto] = await sql`select
    exists(select 1 from public.profiles p join public.role_permissions r on r.role=p.role
      where p.id=${conta.id}::uuid and p.ativo and r.permission_code='view:conversations') as conversas,
    array(select id::text from auth.sessions where user_id=${conta.id}::uuid order by id) as sessoes,
    array(select id::text from public.login_attempts where email_hash=${hash} order by id) as tentativas,
    array(select id::text from public.login_attempts where email_hash=${hash} and success order by id) as sucessos`;
  return foto;
}

export function compararLogin(a,b,cookies,segredo,usuario,destino) {
  const novas = adicionados(a.sessoes,b.sessoes);
  const tentativas = adicionados(a.tentativas,b.tentativas);
  const sucessos = adicionados(a.sucessos,b.sucessos);
  return {
    novas: novas.length, tentativas: tentativas.length, sucessos: sucessos.length,
    mesmaTentativa: !!tentativas[0] && tentativas[0] === sucessos[0],
    anteriores: ['sessoes','tentativas','sucessos'].every(k => !adicionados(b[k],a[k]).length),
    conversas:a.conversas===true && b.conversas===true,
    cookie: sessaoDaPagina(cookies,segredo,usuario,novas[0]),
    destino: destino === '/dashboard' ? 'painel' : destino === '/parceiro/convite' ? 'convite' : 'outro',
  };
}

export async function docs(sql,conta,clinica) {
  const rows = await sql`select row_version as versao, docs_visited_at is not null as visitada,
    to_jsonb(p)::text as linha from public.onboarding_progress p
    where clinic_id=${clinica.id}::uuid and user_id=${conta.id}::uuid`;
  assert.ok(rows.length <= 1);
  return rows[0] ?? {versao:0,visitada:false,linha:null};
}

export function compararDocs(a,b) {
  return {antes:a.versao,depois:b.versao,visitadaAntes:a.visitada,
    visitadaDepois:b.visitada,igual:a.linha===b.linha};
}

// Uma consulta por limite da janela. Inclui as colunas de contar(), todos
// os fatores, desafios e a composição das sessões e dos papéis, em memória.
export async function parceiro(sql,{conta,clinica,vinculo}) {
  const id = conta.id;
  const [f] = await sql`with
    s as (select id,aal from auth.sessions where user_id=${id}::uuid),
    f as (select id,status from auth.mfa_factors where user_id=${id}::uuid),
    d as (select c.id,c.factor_id,c.verified_at from auth.mfa_challenges c join f on f.id=c.factor_id),
    l as (select role_name::text as nome from partner_internal.partner_logins where user_id=${id}::uuid),
    v as (select id,user_id,status,aceito_em from public.clinic_partner_links where clinic_id=${clinica.id}::uuid)
    select
      (select count(*)::int from public.clinics) as clinicas,
      (select count(*)::int from public.profiles where id=${id}::uuid) as perfis,
      (select count(*)::int from v) as vinculos,
      (select count(*)::int from v where id=${vinculo}::uuid and status='convidado') as pendentes,
      (select count(*)::int from v where id=${vinculo}::uuid and status='ativo'
        and user_id=${id}::uuid and aceito_em is not null) as ativos,
      array(select id::text from s order by id) as sessoes,
      array(select id::text from s where aal='aal2' order by id) as altas,
      array(select id::text from f where status='verified' order by id) as verificados,
      array(select id::text from f where status='unverified' order by id) as abertos,
      (select count(*)::int from f) as fatores,
      array(select id::text from d order by id) as desafios,
      array(select id::text from d where verified_at is not null order by id) as confirmados,
      array(select factor_id::text from d where verified_at is not null order by id) as por_fator,
      array(select nome from l order by nome) as logins,
      array(select rolname::text from pg_roles where rolname ~ '^qoro_p_' order by rolname) as papeis,
      raw_app_meta_data->'qoro_partner'->>'login' as marca
    from auth.users where id=${id}::uuid`;
  assert.ok(f);
  return f;
}

export function contagens(f) {
  const {clinicas,perfis,vinculos,pendentes,ativos,fatores} = f;
  const dados = {clinicas,perfis,vinculos,pendentes,ativos,fatores,marca:f.marca!==null};
  for (const k of ['sessoes','altas','verificados','abertos','desafios','confirmados','logins','papeis'])
    dados[k] = f[k].length;
  return dados;
}

export function compararParceiro(a,b) {
  const novos = adicionados(a.papeis,b.papeis);
  const desafios = adicionados(a.confirmados,b.confirmados);
  const fixos = ['sessoes','altas','verificados','desafios','confirmados','logins','papeis'];
  return {
    inicial:contagens(a), final:contagens(b), identico:iguais(a,b),
    preservados:fixos.every(k => adicionados(b[k],a[k]).length===0),
    novosAbertos:adicionados(a.abertos,b.abertos).length,
    removidos:adicionados(b.abertos,a.abertos).length,
    promocao:b.verificados.length===1 && (a.abertos.includes(b.verificados[0]) ||
      a.verificados.includes(b.verificados[0])),
    desafioDoFator:desafios.length===1 && b.por_fator[b.confirmados.indexOf(desafios[0])]===b.verificados[0],
    marcaDoPapel:novos.length===1 && /^qoro_p_[a-f0-9]{32}$/.test(novos[0]) &&
      b.logins.length===1 && b.logins[0]===novos[0] && b.marca===novos[0],
  };
}

export const escopoIgual = iguais;
