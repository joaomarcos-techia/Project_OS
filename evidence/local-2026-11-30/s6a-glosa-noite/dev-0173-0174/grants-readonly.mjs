// SOMENTE LEITURA no DEV: privilégios efetivos de cada papel em user_identity_documents (e em auth_password_history, para comparar).
import { createRequire } from 'node:module';
import { devUrl } from './_dev-url.mjs';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const sql = postgres(devUrl({ limits: false }), { max: 1, prepare: false, connect_timeout: 45, idle_timeout: 5, onnotice: () => {} });
try {
  const rows = await sql.begin('READ ONLY', (tx) => tx`
    select t.tbl, r.rolname,
           string_agg(p.priv, ',' order by p.priv) filter (where has_table_privilege(r.rolname, t.tbl, p.priv)) as privs
      from (values ('public.user_identity_documents'), ('public.auth_password_history')) t(tbl)
      cross join (select rolname from pg_roles where rolname in ('anon','authenticated','service_role','qoro_runtime','postgres')) r
      cross join (values ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(priv)
     group by 1, 2 order by 1, 2`);
  for (const r of rows) console.log(`${r.tbl}\t${r.rolname}\t${r.privs ?? '(nenhum)'}`);
} finally { await sql.end(); }
