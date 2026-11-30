// DEV: o qoro_runtime (login do app, NOBYPASSRLS) não lê nem grava user_identity_documents, apesar do GRANT herdado
// do privilégio padrão: RLS forçada sem política. Tudo numa transação que termina em ROLLBACK; nada fica.
import { createRequire } from 'node:module';
import { devUrl } from './_dev-url.mjs';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const sql = postgres(devUrl({ limits: false }), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });
const out = {};
try {
  const roles = await sql`select rolname, rolbypassrls, rolsuper from pg_roles where rolname in ('qoro_runtime','service_role','authenticated','postgres') order by 1`;
  out.roles = roles.map((r) => `${r.rolname}: bypassrls=${r.rolbypassrls} super=${r.rolsuper}`);
  await sql.begin(async (tx) => {
    await tx`set local lock_timeout = '2s'`;
    await tx`set local statement_timeout = '10s'`;
    // Uma linha legítima do dono (postgres), para provar que o runtime não a vê.
    const [p] = await tx`select id, clinic_id from public.profiles where clinic_id is not null and deleted_at is null limit 1`;
    await tx`insert into public.user_identity_documents (profile_id, clinic_id, lookup_hash, ciphertext, suffix, created_by, updated_by)
      values (${p.id}, ${p.clinic_id}, ${'e'.repeat(64)}, ${'A'.repeat(56)}, '00', ${p.id}, ${p.id})`;
    try {
      await tx`savepoint r`;
      await tx.unsafe('set local role qoro_runtime');
      const [{ n }] = await tx`select count(*)::int n from public.user_identity_documents`;
      out.runtime_select_rows = n;
      try {
        await tx`savepoint w`;
        await tx`insert into public.user_identity_documents (profile_id, clinic_id, lookup_hash, ciphertext, suffix, created_by, updated_by)
          values (${p.id}, ${p.clinic_id}, ${'d'.repeat(64)}, ${'B'.repeat(56)}, '01', ${p.id}, ${p.id})`;
        out.runtime_insert = 'ACEITO (falha)';
      } catch (e) { out.runtime_insert = /row-level security/i.test(e.message) ? 'recusado (RLS)' : `outro erro ${e.code}`; await tx`rollback to savepoint w`; }
      const upd = await tx`update public.user_identity_documents set suffix = '99' returning 1`;
      out.runtime_update_rows = upd.length;
      const del = await tx`delete from public.user_identity_documents returning 1`;
      out.runtime_delete_rows = del.length;
    } catch (e) { out.set_role = `não foi possível assumir qoro_runtime: ${e.code}`; }
    throw Object.assign(new Error('rollback'), { rollback: true });
  }).catch((e) => { if (!e.rollback) throw e; });
  const [{ n }] = await sql`select count(*)::int n from public.user_identity_documents`;
  out.rows_after_rollback = n;
} finally { await sql.end(); }
console.log(JSON.stringify(out, null, 1));
