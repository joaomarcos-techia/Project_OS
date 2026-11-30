// Pré-voo / pós-voo da 0173 (S6-A) e da 0174 (data da resposta ao recurso) no DEV. Porta de sessão 5432.
//   pre : SÓ LEITURA (BEGIN READ ONLY): ledger, ausência dos objetos, duplicidade de conselho, sessões longas e locks.
//   post: catálogo (ledger 175 com os hashes dos arquivos, RLS, privilégios, índice, gatilho, contagens iguais) e duas
//         recusas numa transação que termina em ROLLBACK (CPF em claro e resposta no futuro): nada fica gravado.
//   node prepost-0173-0174.mjs pre|post
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { devUrl } from './_dev-url.mjs';

const mode = process.argv[2];
if (mode !== 'pre' && mode !== 'post') throw new Error('pre | post');
const REPO = 'C:/dev/Qoro_convenios_tiss_20261110';
const require = createRequire(`${REPO}/package.json`);
const postgres = require('postgres');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const FILES = {
  '0173': { when: '1796246573857', sha: sha(readFileSync(`${REPO}/drizzle/migrations/0173_user_identity_documents.sql`).toString()) },
  '0174': { when: '1796332973857', sha: sha(readFileSync(`${REPO}/drizzle/migrations/0174_hi_gloss_appeal_answer_date.sql`).toString()) },
};
const sql = postgres(devUrl({ limits: false }), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });
const out = { mode, at: new Date().toISOString(), checks: {} };
try {
  const cat = await sql.begin('READ ONLY', async (tx) => {
    const [led] = await tx`select count(*)::int n, max(created_at)::text last from drizzle.__drizzle_migrations`;
    const tail = await tx`select hash, created_at::text from drizzle.__drizzle_migrations order by created_at desc limit 2`;
    const [obj] = await tx`select to_regclass('public.user_identity_documents') is not null t,
        to_regclass('public.hi_professional_profiles_council_key_uniq') is not null i,
        to_regprocedure('public.hi_clinic_today(uuid, timestamptz)') is not null f,
        exists (select 1 from pg_trigger where tgname = 'hi_gloss_appeals_answer_date_guard' and not tgisinternal) g`;
    const [dup] = await tx`select count(*)::int grupos from (select 1 from public.hi_professional_profiles
        group by clinic_id, council, council_uf,
                 coalesce(nullif(ltrim(upper(regexp_replace(coalesce(council_number, ''), '[^0-9A-Za-z]', '', 'g')), '0'), ''), '0')
        having count(*) > 1) d`;
    const [cnt] = await tx`select (select count(*)::int from public.hi_professional_profiles) pp, (select count(*)::int from public.hi_gloss_appeals) ap,
        (select count(*)::int from public.hi_gloss_appeals where answered_on is not null) answered`;
    const [sess] = await tx`select count(*) filter (where xact_start < now() - interval '30 seconds' and pid <> pg_backend_pid())::int longas_30s,
        count(*) filter (where state = 'idle in transaction')::int idle_in_tx from pg_stat_activity where datname = current_database()`;
    const [locks] = await tx`select count(*)::int n from pg_locks l join pg_class c on c.oid = l.relation
        where c.relname in ('hi_professional_profiles', 'hi_gloss_appeals') and l.pid <> pg_backend_pid()`;
    let sec = null;
    if (obj.t) {
      [sec] = await tx`select c.relrowsecurity rls, c.relforcerowsecurity force_rls,
          (select count(*)::int from pg_policies where tablename = 'user_identity_documents') policies,
          has_table_privilege('authenticated', 'public.user_identity_documents', 'SELECT') auth_select,
          has_table_privilege('anon', 'public.user_identity_documents', 'SELECT') anon_select,
          has_table_privilege('service_role', 'public.user_identity_documents', 'SELECT,INSERT,UPDATE') service_rw,
          has_table_privilege('service_role', 'public.user_identity_documents', 'DELETE') service_delete,
          (select count(*)::int from public.user_identity_documents) rows
        from pg_class c where c.oid = 'public.user_identity_documents'::regclass`;
    }
    return { led, tail, obj, dup, cnt, sess, locks, sec };
  });
  out.catalog = cat;
  if (mode === 'pre') {
    out.checks = {
      ledger_173: cat.led.n === 173,
      objects_absent: !cat.obj.t && !cat.obj.i && !cat.obj.f && !cat.obj.g,
      no_duplicate_council: cat.dup.grupos === 0,
      no_long_tx: cat.sess.longas_30s === 0 && cat.sess.idle_in_tx === 0,
      no_locks_on_targets: cat.locks.n === 0,
    };
  } else {
    const pre = JSON.parse(readFileSync(new URL('./pre-0173-0174.json', import.meta.url), 'utf8')).catalog;
    const hasRow = (k) => cat.tail.some((r) => r.created_at === FILES[k].when && r.hash === FILES[k].sha);
    out.checks = {
      ledger_175: cat.led.n === 175,
      ledger_0173_hash: hasRow('0173'),
      ledger_0174_hash: hasRow('0174'),
      objects_present: cat.obj.t && cat.obj.i && cat.obj.f && cat.obj.g,
      rls_forced_no_policy: cat.sec?.rls === true && cat.sec?.force_rls === true && cat.sec?.policies === 0,
      app_roles_no_access: cat.sec?.auth_select === false && cat.sec?.anon_select === false,
      service_role_rw_no_delete: cat.sec?.service_rw === true && cat.sec?.service_delete === false,
      table_empty: cat.sec?.rows === 0,
      counts_unchanged: cat.cnt.pp === pre.cnt.pp && cat.cnt.ap === pre.cnt.ap && cat.cnt.answered === pre.cnt.answered,
    };
    // Recusas numa transação revertida (nada fica): CPF em claro na coluna cifrada; resposta no futuro do calendário.
    const refusals = {};
    await sql
      .begin(async (tx) => {
        await tx`set local lock_timeout = '2s'`;
        await tx`set local statement_timeout = '10s'`;
        const [p] = await tx`select id, clinic_id from public.profiles where clinic_id is not null and deleted_at is null limit 1`;
        try {
          await tx`savepoint s1`;
          await tx`insert into public.user_identity_documents (profile_id, clinic_id, lookup_hash, ciphertext, suffix, created_by, updated_by)
            values (${p.id}, ${p.clinic_id}, ${'f'.repeat(64)}, '52998224725', '25', ${p.id}, ${p.id})`;
          refusals.plaintext_cpf = 'ACEITO (falha)';
        } catch (e) {
          refusals.plaintext_cpf = String(e.message).includes('ciphertext_chk') ? 'recusado (CHECK)' : `outro erro: ${e.code}`;
          await tx`rollback to savepoint s1`;
        }
        const [ap] = await tx`select id from public.hi_gloss_appeals where answered_on is not null limit 1`;
        if (ap) {
          try {
            await tx`savepoint s2`;
            await tx`update public.hi_gloss_appeals set answered_on = public.hi_clinic_today(clinic_id) + 1 where id = ${ap.id}`;
            refusals.future_answer = 'ACEITO (falha)';
          } catch (e) {
            refusals.future_answer = String(e.message).includes('futuro') ? 'recusado (gatilho)' : `outro erro: ${e.code}`;
            await tx`rollback to savepoint s2`;
          }
        } else refusals.future_answer = 'sem recurso respondido para testar';
        throw Object.assign(new Error('ROLLBACK proposital'), { rollback: true });
      })
      .catch((e) => {
        if (!e.rollback) throw e;
      });
    out.refusals = refusals;
    out.checks.refusals = refusals.plaintext_cpf === 'recusado (CHECK)' && refusals.future_answer === 'recusado (gatilho)';
  }
} finally {
  await sql.end();
}
out.ok = Object.values(out.checks).every(Boolean);
writeFileSync(new URL(`./${mode}-0173-0174.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ mode, ok: out.ok, checks: out.checks, refusals: out.refusals }, null, 1));
process.exitCode = out.ok ? 0 : 1;
