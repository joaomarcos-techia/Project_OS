import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { contexto } from './apoio/comum.mjs';
import { fecharPagina } from './observacoes.mjs';
import { observar, configuracoes } from './criterio9.mjs';
import { preparar, estrutura } from './c9/observadorC9.mjs';
import { carregarInfra, comContador } from './contador.mjs';
const [root, entrada, out] = process.argv.slice(2);
const fase = nome => writeFileSync(join(out,'etapa'),nome);
const ler = nome => JSON.parse(readFileSync(join(out,nome+'.json'),'utf8'));
await comContador(await carregarInfra(),async vars=>{
  fase('ambiente');
  const lab=await contexto(root,entrada,out,'ambiente.json',{vars});
  const {sql}=lab;
  try {
    const {base}=await lab.subir('combinada',3100,{contador:55716});
    await lab.ligarParceiros();
    const alfa=await lab.clinic('Alfa sintética'), beta=await lab.clinic('Beta sintética');
    const contador=await lab.authUser('primeiro'), semVinculo=await lab.authUser('controle');
    async function login(usuario,cl,id,ativo) {
      const [r]=await sql`select m.role_name::text papel, m.estado, l.status, r.rolcanlogin,
        pg_has_role(r.oid,'qoro_partner','MEMBER') membro, r.rolsuper or r.rolbypassrls or
        r.rolcreaterole or r.rolcreatedb as privilegio,
        u.raw_app_meta_data->'qoro_partner'->>'login' marca,
        exists(select 1 from pg_stat_activity where usesysid=r.oid) as conectada
        from partner_internal.partner_logins m join pg_roles r on r.oid=m.role_oid and r.rolname=m.role_name
        join public.clinic_partner_links l on l.user_id=m.user_id join auth.users u on u.id=m.user_id
        where m.user_id=${usuario.id}::uuid and l.clinic_id=${cl.id}::uuid and l.id=${id}::uuid`;
      assert.ok(r && /^qoro_p_[a-f0-9]{32}$/.test(r.papel) && r.privilegio===false);
      assert.equal(r.estado,ativo?'ativo':'desligado');
      assert.equal(r.status,ativo?'ativo':'revogado');
      assert.equal(r.rolcanlogin,ativo);
      assert.equal(r.membro,ativo);
      assert.equal(r.marca,ativo?r.papel:null);
      if(!ativo)assert.equal(r.conectada,false);
      return r.papel;
    }
    async function portal(p,a,b,id,ativo){
      for (const [rota,caminho] of [['lista','/parceiro'],['detalhe','/parceiro/'+id]]){
        const r=await lab.pedir(p,base+caminho);
        const d=estrutura(r.corpo,rota,a.nome,b.nome,r.status,id);
        assert.ok(r.sessaoEnviada && !d.outra);
        if(ativo)assert.ok(r.status===200 && d.propria);
        else assert.ok(!d.qualquerVinculo && (rota==='lista'?r.status===200 && d.semVinculo:d.ausente));
      }
    }
    async function depois(pg,id){
      fase('papel');
      const a=await login(contador,alfa,id,true);
      const provas=lab.comprovados;
      assert.deepEqual(provas.map(x=>x.rotulo),['c9-correta-lista','c9-correta-detalhe']);
      assert.ok(provas.every(x=>x.conta===contador.id && x.papel===a && x.total>0));
      assert.ok(provas[0].sessao && provas[0].identidade);
      fase('isolamento');
      await lab.subir('controle',3100,{contador:55716});
      const outro=await lab.authUser('segundo'), p=await lab.person('outro');
      try {
        const bId=await preparar({lab,clinicas:{alfa:beta},contas:{contador:outro}},p);
        const b=await login(outro,beta,bId,true);
        assert.notEqual(a,b);
        await portal(pg,alfa,beta,id,true);
        await portal(p,beta,alfa,bId,true);
        for (const [pagina,alheio] of [[pg,bId],[p,id]]) {
          const r=await lab.pedir(pagina,base+'/parceiro/'+alheio);
          const d=estrutura(r.corpo,'detalhe',alfa.nome,beta.nome,r.status,alheio);
          assert.ok(r.sessaoEnviada && d.ausente && !d.outra && !d.qualquerVinculo);
        }
        fase('revogacao');
        await sql.begin(async tx=>{
          await tx`select set_config('app.current_clinic',${alfa.id},true),
            set_config('app.current_user',${alfa.owner.id},true)`;
          await tx`select public.parceiro_vaga_mudar(${alfa.id}::uuid,${id}::uuid,'revogar',
            'ensaio local',${alfa.owner.id}::uuid,${randomUUID()}::uuid)`;
        });
        await portal(pg,alfa,beta,id,false);
        fase('reconciliacao');
        assert.equal((await lab.rotinaLocal()).http,200);
        assert.equal(await login(contador,alfa,id,false),a);
        assert.equal(await login(outro,beta,bId,true),b);
        await portal(pg,alfa,beta,id,false);
        await portal(p,beta,alfa,bId,true);
      } finally {
        fecharPagina(p);
        await p.context().close();
      }
    }
    fase('modos');
    await observar({lab,base,out,contas:{contador,semVinculo},clinicas:{alfa,beta},depois});
    const modos=configuracoes.map(modo=>{
      const r=ler('pool-'+modo);
      return {modo,partidaRecusada:r.partidaRecusada,completo:r.completo,
        pedidos:r.pedidos.map(({rota,status,parceiro,aplicacao,auth})=>({rota,status,parceiro,aplicacao,auth}))};
    });
    writeFileSync(join(out,'provas.json'),JSON.stringify({modos,
      loginIndividual:true,semPrivilegio:true,identidadeRecomposta:true,isolamento:true,revogacao:true,limpezaAuth:true}),{flag:'wx'});
    fase('encerramento');
  } finally {await lab.encerrar();}
  assert.equal(lab.problems.length,0);
},fase);
