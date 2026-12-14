import {readFileSync as ler} from 'node:fs';
import {join} from 'node:path';
import {P,build,hash,exigir,local} from './provas.mjs';
export async function identidade(h) {
  const {
    lab,
    sql,
    contas: C,
    clinicas: { alfa, beta },
    q,
  } = h;
  return q.caso(
    'P01',
    'Produto e build servidos, PG17, efeitos de 0176 a 0180, papéis e contas descartáveis.',
    async (d, e) => {
      exigir(
        lab.receipt.codigo.sha === P &&
          lab.receipt.codigo.buildId === build &&
          lab.receipt.codigo.alteracoesForaDoCommit === 0,
      );
      const rota = '/_next/static/' + build + '/_buildManifest.js';
      const resp = await fetch(local(rota), {
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      const bytes = Buffer.from(await resp.arrayBuffer());
      d.servido =
        resp.status === 200 &&
        bytes.length > 0 &&
        hash(bytes) === hash(ler(join(process.cwd(), '.next', 'static', build, '_buildManifest.js')));
      e('instalação e efeitos de banco');
      const [a] = await sql`select current_setting('server_version_num')::int / 10000 as pg,
   (select count(*)::int from public._schema_version where version in ('0176-feedback-least-privilege','0177-partner-links','0178-partner-api')) as registro,
   not has_column_privilege('authenticated','public.feedback_suggestions','admin_notes','SELECT') and has_column_privilege('authenticated','public.feedback_suggestions','title','SELECT') as minimo,
   (select relrowsecurity from pg_class where oid='partner_internal.partner_block_requests'::regclass) as rls,
   to_regprocedure('partner_api.acessos()') is not null as portal,
   (select relrowsecurity from pg_class where oid='partner_internal.mfa_recovery_requests'::regclass) as suporte,
   (select p.prosecdef and not exists (select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where grantee=0 and privilege_type='EXECUTE')
    from pg_proc p where oid='public.bump_plan_claims_version()'::regprocedure) as priv,
   (select count(*)::int from public.subscriptions where clinic_id in (${alfa.id},${beta.id}) and billing_status='active') as planos`;
      d.banco = a;
      e('papéis e confirmação');
      const users = Object.values(C);
      exigir(users.every((x) => x.email.endsWith('@c9.example.invalid')));
      d.distintos = new Set(users.map((x) => x.id)).size;
      const [v] =
        await sql`select count(*)::int total, count(*) filter(where email_confirmed_at is null and id=${C.naoConfirmada.id})::int pendente, count(*) filter(where email_confirmed_at is not null)::int confirmadas from auth.users where id in ${sql(users.map((x) => x.id))}`;
      d.contas = v;
      const esperados = {
        titularA: ['owner', alfa.id],
        titularB: ['owner', beta.id],
        gestor: ['gestor', alfa.id],
        medico: ['doctor', alfa.id],
        equipe: ['doctor', beta.id],
        admin1: ['super_admin', null],
        admin2: ['super_admin', null],
      };
      const rows =
        await sql`select id,role::text,clinic_id,ativo from public.profiles where id in ${sql(users.map((x) => x.id))}`;
      d.papeis =
        rows.length === 7 &&
        Object.entries(esperados).every(([k, [role, cli]]) =>
          rows.some((x) => x.id === C[k].id && x.role === role && x.clinic_id === cli && x.ativo),
        );
      const bom =
        d.servido &&
        a.pg === 17 &&
        a.registro === 3 &&
        a.minimo &&
        a.rls &&
        a.portal &&
        a.suporte &&
        a.priv &&
        a.planos === 2 &&
        alfa.id !== beta.id &&
        v.total === 12 &&
        v.pendente === 1 &&
        v.confirmadas === 11 &&
        d.distintos === 12 &&
        d.papeis;
      return [
        bom ? true : null,
        bom
          ? 'Manifesto idêntico, três versões registradas e efeitos das cinco migrações, doze contas e sete perfis.'
          : 'Instalação ou massa não coincide com o contrato. Não prosseguir.',
      ];
    },
  );
}
