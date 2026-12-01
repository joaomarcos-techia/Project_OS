// REPRODUÇÃO NO DEV (nunca na Production): o GoTrue aceita o MESMO código TOTP em dois challenges novos?
// Conta sintética de super admin do E2E (SUPER_ADMIN_*_DEV), segredo do fator lido do banco de DEV como o E2E faz.
// Nada é impresso além de status e booleanos; segredo, código e tokens ficam só em memória. Sai com logout.
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const { createClient } = require('@supabase/supabase-js');

const PROD_REF = 'shlcbxawrxuaebazuiue';
const lines = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const get = (n) => lines.find((l) => new RegExp(`^\\s*${n}\\s*=`).test(l))?.replace(new RegExp(`^\\s*${n}\\s*=\\s*`), '').replace(/^['"]|['"]$/g, '').trim();
const url = get('NEXT_PUBLIC_SUPABASE_URL_DEV') ?? get('NEXT_PUBLIC_SUPABASE_URL');
const key = get('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_DEV') ?? get('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const email = get('SUPER_ADMIN_EMAIL_DEV');
const password = get('SUPER_ADMIN_PASSWORD_DEV');
const dbUrl = get('DATABASE_URL_DEV') ?? get('DATABASE_URL');
for (const [n, v] of Object.entries({ url, key, email, password, dbUrl })) if (!v) throw new Error(`${n} ausente`);
if (url.includes(PROD_REF) || dbUrl.includes(PROD_REF)) throw new Error('alvo é a Production: abortado');
const dbHost = new URL(dbUrl);
const projectRef = new URL(url).hostname.split('.')[0];
if (!(dbHost.hostname + decodeURIComponent(dbHost.username)).includes(projectRef)) throw new Error('banco e Auth de projetos diferentes: abortado');

function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, t = Date.now()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(t / 1000 / 30)));
  const h = createHmac('sha1', base32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}

const sql = postgres(dbUrl, { max: 1, ssl: 'require', prepare: false, onnotice: () => {} });
const out = { project: 'DEV', at: new Date().toISOString() };
try {
  const [f] = await sql.begin('READ ONLY', (tx) => tx`
    SELECT f.id, f.secret FROM auth.mfa_factors f JOIN auth.users u ON u.id = f.user_id
     WHERE f.status = 'verified' AND f.factor_type = 'totp' AND u.email = ${email} LIMIT 1`);
  if (!f) throw new Error('sem fator TOTP verificado na conta sintética');
  const supa = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const login = await supa.auth.signInWithPassword({ email, password });
  out.login = login.error ? `erro: ${login.error.code ?? login.error.message}` : 'ok';
  if (!login.error) {
    // Espera o início de uma janela nova, para os dois verify caírem com folga dentro da validade do código.
    const msIntoStep = Date.now() % 30000;
    if (msIntoStep > 20000) await new Promise((r) => setTimeout(r, 30000 - msIntoStep + 500));
    const code = totp(f.secret);
    const first = await supa.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    out.primeiroVerify = first.error ? `recusado: ${first.error.code ?? first.error.message}` : 'aceito';
    const second = await supa.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    out.segundoVerifyMesmoCodigo = second.error ? `recusado: ${second.error.code ?? second.error.message}` : 'aceito';
    out.mesmaJanela = Math.floor(Date.now() / 30000) === Math.floor((Date.now() - 1000) / 30000);
    const aal = await supa.auth.mfa.getAuthenticatorAssuranceLevel();
    out.aalFinal = aal.data?.currentLevel ?? null;
    await supa.auth.signOut();
    out.logout = 'ok';
  }
} finally {
  await sql.end();
}
console.log(JSON.stringify(out, null, 1));
