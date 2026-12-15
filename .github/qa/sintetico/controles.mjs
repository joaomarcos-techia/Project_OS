
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { abrir } from './janelas.mjs';

import {origem as baseLocal} from './origem-local.mjs';
const endereco = () => 'v2-' + randomBytes(10).toString('hex') + '@c9.example.invalid';
const sintetico = email => typeof email==='string' && /^[a-z0-9._+-]+@c9\.example\.invalid$/.test(email);

export function controles(lab,base,limpar,dir) {
  assert.equal(base,baseLocal);
  const sql=lab.sql;
  const janela=abrir(dir,lab.out);
  const primeiras=new Set();

  async function convite() {
    const email=endereco();
    const clinica=await lab.clinic('Controle local de convite');
    const ref=await lab.invite(clinica,email);
    let primeiro;
    async function estado() {
      const rows=await sql`select u.id,u.email_confirmed_at is not null confirmado,
        u.last_sign_in_at is not null login,u.created_at < now()-interval '7 days' antigo,
        (u.raw_app_meta_data->'qoro_partner'->>'invite')=l.id::text marcado,
        (u.raw_app_meta_data->'qoro_partner'->>'password')='pending' pendente,
        exists(select 1 from public.profiles p where p.id=u.id) perfil,
        exists(select 1 from public.clinic_partner_links v where v.user_id=u.id) vinculo,
        exists(select 1 from public.clinic_partner_links a where a.convidado_email=l.convidado_email
          and a.status='convidado' and a.convite_expira_em>now()) valido
        from public.clinic_partner_links l join auth.users u on lower(u.email)=l.convidado_email
        where l.id=${ref.linkId} and l.clinic_id=${clinica.id} and l.convidado_email=${email}`;
      if(rows.length!==1) return {contas:rows.length};
      const [{id,...flags}]=rows;
      if(!primeiro) primeiro=id;
      return {contas:1,mesma:primeiro===id,...flags};
    }
    async function envelhecer() {
      const antes=await estado();
      assert.ok(antes.contas===1 && antes.mesma && antes.marcado && !antes.antigo);
      const rows=await sql`update auth.users u set created_at=now()-interval '8 days'
        where u.id=${primeiro} and lower(u.email)=${email}
        and u.raw_app_meta_data->'qoro_partner'->>'invite'=${ref.linkId}
        and u.created_at>now()-interval '1 day'
        and exists(select 1 from public.clinic_partner_links l where l.id=${ref.linkId}
          and l.clinic_id=${clinica.id} and l.convidado_email=${email}) returning true alterada`;
      assert.equal(rows.length,1);
      primeiras.add(ref.linkId);
      return estado();
    }
    return {email,clinica,ref,estado,envelhecer,caixa:()=>lab.caixa({email}).length};
  }
  async function limpeza() {
    assert.ok(primeiras.size>0,'sem convite próprio envelhecido');

    const fora=await sql`select 1 from auth.users u join public.clinic_partner_links l
      on l.id::text=u.raw_app_meta_data->'qoro_partner'->>'invite'
      where u.email_confirmed_at is null and u.last_sign_in_at is null
        and u.created_at < now()-interval '7 days'
        and l.id not in ${sql([...primeiras])} limit 1`;
    assert.equal(fora.length,0,'há outros cenários no lote');
    return limpar();
  }
  function troca(conta) {
    const anterior=conta.email, novo=endereco();
    assert.ok(sintetico(anterior));
    const caixas=()=>[anterior,novo].map(email=>lab.caixa({email}).length);
    const inicio=caixas();
    return {novo,async estado(){
      const [atual]=await sql`select lower(email)=${anterior} anterior, lower(email)=${novo} novo,
        lower(email_change)=${novo} em_troca, email_confirmed_at is not null confirmado,
        (select count(*)::int from public.clinic_partner_links where user_id=u.id and status='ativo') ativos
        from auth.users u where u.id=${conta.id} and lower(u.email) in (${anterior},${novo})`;
      assert.ok(atual);
      return {...atual,mensagens:caixas().map((n,i)=>n-inicio[i])};
    }};
  }
  async function recuperacao({email}) {
    assert.ok(sintetico(email));
    const rows=await sql`select u.email_confirmed_at is not null confirmado,
      u.raw_app_meta_data->'qoro_partner' is not null marcado,
      u.raw_app_meta_data->'qoro_partner'->>'password'='pending' pendente,
      (select count(*)::int from public.clinic_partner_links where user_id=u.id and status='ativo') ativos,
      (select count(*)::int from auth.mfa_factors where user_id=u.id and status='verified') fatores,
      (select count(*)::int from auth.sessions where user_id=u.id) sessoes
      from auth.users u where lower(u.email)=${email}`;
    assert.ok(rows.length<=1);
    return {contas:rows.length,...rows[0],mensagens:lab.caixa({email}).length};
  }
  return Object.freeze({janela,convite,limpeza,troca,recuperacao});
}
