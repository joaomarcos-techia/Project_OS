import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { sair } from './observacoes.mjs';
import { contexto } from './apoio/comum.mjs';
import { emitirClinicos } from './clinicos.mjs';
import { fotografia, guardar, hash, janela } from './origem.mjs';
import { iniciar, base } from './ponte.mjs';
import { carregarInfra, comContador } from './contador.mjs';
import { observar } from './clinica/observador.mjs';
import { produto, arvore } from './clinica/provas.mjs';

const [entrada, out] = process.argv.slice(2);
const meta = {
  host: '127.0.0.1', sintetico: true, execucao: randomUUID(), sha: produto, tree: arvore,
  build: process.env.QA_BUILD_ID, saidaBuild: 0,
};
const integridade = {}, objetos = {}, paginas = {}, direitos = [], protocolos = {};
const label = randomBytes(6).toString('hex');
const design = {centavos: 12345, marcador: 'Controle QA ' + label};
const stats = {limite: 0, erros: 0};
const etapa = (nome) => writeFileSync(resolve(out,'etapa'),nome);
async function preparar(c) {
  const { encryptForTenant, hashForLookup } = await import(
    pathToFileURL(resolve('src/lib/crypto/encryption.ts')).href
  );
  const {sql} = c;
  for(const tag of ['A','B']) {
    const i = Number(tag === 'B');
    const marca = (i ? 'Beta ' : 'Alfa ') + label;
    const cl = await c.clinic('Clínica ' + marca);
    const medico = await c.membro(cl,'doctor','Dra. Sintética');
    const [papel] = await sql`select role::text papel, ativo, clinic_id=${cl.id}::uuid propria
      from public.profiles where id=${cl.owner.id}::uuid`;
    assert.ok(papel.ativo && papel.propria && papel.papel === 'owner');
    direitos.push({tag,...papel});
    const cpf='0000000000'+i;
    const paciente = await sql`insert into public.patients(clinic_id,nome,cpf_encrypted,cpf_hash)
      values(${cl.id},${'Paciente '+marca},${await encryptForTenant(cl.id,cpf)},${await hashForLookup(cpf)}) returning id`;
    const conteudo=await encryptForTenant(cl.id,JSON.stringify({observacoes:'QA '+tag}));
    const [pr] = await sql`insert into public.prontuarios(clinic_id,patient_id,doctor_id,status,signed_at,signed_by,content_encrypted)
      values(${cl.id},${paciente[0].id},${medico.id},'assinado',now(),${medico.id},${conteudo}) returning id`;
    const [dados] = await sql`select c.timezone,p.nome from public.clinics c
      join public.profiles p on p.clinic_id=c.id and p.id=${medico.id} and p.role='doctor' and p.ativo
      where c.id=${cl.id}`;
    const ref=await emitirClinicos(sql,{clinicId:cl.id,doctorId:medico.id,patientId:paciente[0].id},
      marca,process.env.QORO_LAB_DIR,dados);
    integridade[tag]=ref.integridade;
    objetos[tag]={id:cl.id,marca,paciente:paciente[0].id,prontuario:pr.id,...ref.ids};
    await c.pagamentos(cl,[i?222.22:111.11]);
    const gravado=await sql`update public.lancamentos set descricao=${'Contabilidade '+marca}
      where clinic_id=${cl.id} and descricao='Sintético' returning 1`;
    assert.equal(gravado.length,1);
    etapa('entrada');
    const p=await c.person(tag);
    p.on('response',r=>{if (r.status()===429) stats.limite++;});
    await sair(p,'goto',()=>p.goto(base+'/login',{waitUntil:'load'}));
    await c.signIn(p,cl.owner);
    await p.waitForURL(base+'/dashboard');
    paginas[tag]=p;
  }
  meta.permissoes=guardar(out,'direitos.json',{...meta,direitos});
  meta.inventario=guardar(out,'massa.json',{...meta,marcadores:hash(JSON.stringify({design,objetos,protocolos}))});
  guardar(out,'pdfs-clinicos.json',{...meta,identificadoresDistintos:4,integridade});
}
etapa('recursos');
const iniciarContador=await carregarInfra();
etapa('contador');
await comContador(iniciarContador,async vars=>{
  etapa('origem');
  const tls=await iniciar(out,()=>{stats.erros++;});
  try {
    tls.medidor.selecionar('clinica');
    etapa('ambiente');
    const c=await contexto(process.cwd(),entrada,out,'ambiente.json',{tls,vars,stats});
    try {
      etapa('subida');
      const s=await c.subir('clinica',3100,{contador:55716});
      assert.equal(s.base,base);
      assert.equal(s.paginaServida,true);
      meta.buildServido=c.receipt.codigo.buildId;
      Object.assign(process.env,c.ambienteDaApp(3100));
      etapa('massa');
      await preparar(c);
      const massa={alfa:objetos.A.id,beta:objetos.B.id,marcador:design.marcador};
      etapa('leituras');
      const financeiro=c.entrega.acompanharFinanceiro(paginas.A,design.marcador);
      const medicao=await observar({
        meta,base,out,paginas,objetos,design,protocolos,
        financeiroId:c.entrega.financeiroId, abortar:c.entrega.abortar,
        medirFinanceiro:acao=>c.entrega.janelas.executar(paginas.A,'financeiro',{},acao),
        fotografia:chave=>fotografia(c.sql,{...massa,chave}),
        janela:(chave,ler,enviar,original)=>{
          financeiro.vincular(chave,original);
          return janela({out,stream:s.trilha,sql:c.sql,massa,chave,ler,enviar,meta});
        },
      },c.sql);
      assert.equal(medicao.estado,'PASS');
      financeiro.concluir(medicao.csrf);
      const vinculo=c.entrega.provaFinanceira();
      if(vinculo)writeFileSync(resolve(out,'efeito.json'),JSON.stringify(vinculo),{flag:'wx',mode:0o600});
      assert.equal(c.problems.length,0);
      assert.equal(stats.limite,0);
      assert.equal(stats.erros,0);
    } finally {await c.encerrar();}
  } finally {await tls.fechar();}
},etapa);
assert.equal(stats.limite,0);
assert.equal(stats.erros,0);
