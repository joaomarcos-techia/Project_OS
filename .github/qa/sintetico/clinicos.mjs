// Massa sintética de leitura. Mesmo esquema, cifra e renderizadores do build congelado.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {publicarPdf,sha} from './arquivos.mjs';

const carregar=nome=>import(pathToFileURL(join(process.cwd(),'src',nome)));
const tipos=['documento','receita'];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
function caminho(clinica,tipo,id){
  assert.ok(uuid.test(clinica)&&uuid.test(id)&&tipos.includes(tipo));
  return clinica+(tipo==='documento'?'/documents/declaracao/':'/prescriptions/')+id+'.pdf';
}
export function conferirClinicos(objetos,integridade){
  const ids=[],hashes=[],rotas=[];
  for(const tag of ['A','B']){
    const o=objetos[tag];
    ids.push(o.solicitacao,o.arquivo,o.comprovante);
    for(const tipo of tipos){
      const ref=caminho(o.id,tipo,o[tipo]);
      ids.push(o[tipo]);
      const registro=integridade[tag][tipo];
      assert.ok(Number.isSafeInteger(registro.bytes)&&registro.bytes>5&&/^[a-f0-9]{64}$/.test(registro.pdfSha256));
      hashes.push(registro.pdfSha256);
      assert.deepEqual(registro.caminhosSha256,['','authenticated/'].map(p=>
        sha('/storage/v1/object/'+p+'clinical-pdfs/'+ref)));
      rotas.push(...registro.caminhosSha256);
    }
  }
  assert.ok(ids.every(v=>uuid.test(v))&&new Set(ids).size===10);
  assert.equal(new Set(hashes).size,4);
  assert.equal(new Set(rotas).size,8);
}

export async function emitirClinicos(sql,{clinicId,doctorId,patientId},marca,dir,autoridade){
  assert.ok([clinicId,doctorId,patientId].every(v=>uuid.test(v))&&/^(Alfa|Beta) [0-9a-f]{12}$/.test(marca));
  const {CreateMedicalDocumentSchema,CreatePrescriptionSchema}=await carregar('contexts/clinical/types.ts');
  const {encryptJson,decryptJson}=await carregar('contexts/clinical/internal/content-crypto.ts');
  const {renderDeclaracaoPDF,renderPrescriptionPDF}=await carregar('lib/pdf/index.ts');
  const doctor={nome:autoridade.nome,crm:'12345',crmUf:'SP',especialidade:null};
  assert.equal(doctor.nome,'Dra. Sintética');
  const branding={nome:'Clínica '+marca,logoUrl:null,primaryColor:null,endereco:null,telefone:null,cnpj:null,cnes:null};
  const patientNome='Paciente '+marca,issuedAt=new Date().toISOString();
  const comum={patientNome,issuedAt,timeZone:autoridade.timezone};
  const doc=CreateMedicalDocumentSchema.parse({patientId,type:'declaracao',content:{texto:'Documento fictício '+marca}});
  const rec=CreatePrescriptionSchema.parse({patientId,kind:'simples',medicamentos:[{nome:'Receita fictícia '+marca}]});
  const ids={documento:randomUUID(),receita:randomUUID()};
  const d=caminho(clinicId,'documento',ids.documento),r=caminho(clinicId,'receita',ids.receita);
  const conteudo=await encryptJson(clinicId,doc.content);
  const itens=await encryptJson(clinicId,rec.medicamentos);
  const {texto}=await decryptJson(clinicId,clinicId,conteudo);
  const medicamentos=await decryptJson(clinicId,clinicId,itens);
  const documento=await renderDeclaracaoPDF({...comum,texto,periodo:null},branding,doctor);
  const receita=await renderPrescriptionPDF({...comum,medicamentos,observacoes:null},branding,doctor);
  const integridade={documento:publicarPdf(dir,d,documento),receita:publicarPdf(dir,r,receita)};
  await sql.begin(async tx=>{
    const [a]=await tx`insert into public.medical_documents
      (id,clinic_id,patient_id,doctor_id,type,content_encrypted,pdf_storage_path,snapshot_patient_nome,
       snapshot_doctor_nome,snapshot_doctor_crm,snapshot_doctor_crm_uf,created_by,created_at)
      values(${ids.documento},${clinicId},${patientId},${doctorId},${doc.type},${conteudo},${d},${patientNome},
        ${doctor.nome},${doctor.crm},${doctor.crmUf},${doctorId},${issuedAt})
      returning id,clinic_id,patient_id,pdf_storage_path,snapshot_patient_nome`;
    const [b]=await tx`insert into public.prescriptions
      (id,clinic_id,patient_id,doctor_id,kind,medicamentos_encrypted,pdf_storage_path,snapshot_patient_nome,
       snapshot_doctor_nome,snapshot_doctor_crm,snapshot_doctor_crm_uf,created_by,created_at)
      values(${ids.receita},${clinicId},${patientId},${doctorId},${rec.kind},${itens},${r},${patientNome},
        ${doctor.nome},${doctor.crm},${doctor.crmUf},${doctorId},${issuedAt})
      returning id,clinic_id,patient_id,pdf_storage_path,snapshot_patient_nome`;
    for(const [linha,id,ref] of [[a,ids.documento,d],[b,ids.receita,r]]){
      assert.ok(linha.id===id&&linha.clinic_id===clinicId&&linha.patient_id===patientId&&
        linha.pdf_storage_path===ref&&linha.snapshot_patient_nome===patientNome);
    }
  });
  return {ids,integridade};
}
