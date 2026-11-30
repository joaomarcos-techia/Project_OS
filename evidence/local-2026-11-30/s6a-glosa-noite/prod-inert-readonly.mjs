// SOMENTE LEITURA na Production: o módulo de Convênios está desligado em todas as clínicas e a disponibilidade
// comercial (`convenios.available`) está desligada? Só contagens e o valor booleano da chave.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const line = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL_PROD\s*=/.test(l));
const u = new URL(line.replace(/^\s*DATABASE_URL_PROD\s*=\s*/, '').replace(/^['"]|['"]$/g, ''));
if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes('shlcbxawrxuaebazuiue')) throw new Error('alvo inesperado');
if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
try {
  const out = await sql.begin('READ ONLY', async (tx) => {
    const [m] = await tx`select count(*)::int linhas, count(*) filter (where enabled)::int ligadas from public.hi_clinic_settings`;
    const ps = await tx`select key, value from public.platform_settings where key = 'convenios.available'`.catch((e) => [{ key: 'erro', value: e.code }]);
    const [g] = await tx`select count(*)::int guias from public.hi_guides`;
    return { modulo_por_clinica: m, convenios_available: ps, guias: g.guias };
  });
  console.log(JSON.stringify({ lido_em: new Date().toISOString(), ...out }, null, 1));
} finally { await sql.end(); }
