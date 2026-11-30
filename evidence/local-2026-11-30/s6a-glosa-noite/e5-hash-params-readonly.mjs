// SOMENTE LEITURA (BEGIN READ ONLY): algoritmo e custo das senhas do Supabase Auth, só como CONTAGEM por prefixo
// ($2a$10$ = bcrypt custo 10). Nenhum hash, e-mail ou id sai daqui: o prefixo tem 7 caracteres e é agregado.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const env = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const pick = (key) => new URL(env.find((l) => new RegExp(`^\s*${key}\s*=`).test(l)).replace(new RegExp(`^\s*${key}\s*=\s*`), '').replace(/^['"]|['"]$/g, ''));
const out = {};
for (const [name, key, ref] of [['DEV', 'DATABASE_URL_DEV', 'pqhkirrszzpwezdaqrai'], ['PRODUCTION', 'DATABASE_URL_PROD', 'shlcbxawrxuaebazuiue']]) {
  const u = pick(key);
  if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes(ref)) throw new Error(`${name}: alvo inesperado`);
  if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
  const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
  try {
    out[name] = await sql.begin('READ ONLY', (tx) => tx`
      select case when encrypted_password is null or encrypted_password = '' then 'sem senha (convite/OTP)'
                  else concat('id=', split_part(encrypted_password, chr(36), 2), ' custo=', split_part(encrypted_password, chr(36), 3),
                              ' tamanho=', length(encrypted_password)) end as prefixo,
             count(*)::int as contas
        from auth.users group by 1 order by 2 desc`);
  } finally { await sql.end(); }
}
console.log(JSON.stringify({ lido_em: new Date().toISOString(), ...out }, null, 1));
