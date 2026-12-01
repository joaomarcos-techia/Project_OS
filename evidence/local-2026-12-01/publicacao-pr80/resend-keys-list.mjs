// SOMENTE LEITURA com a chave DEV autorizada: lista nomes e datas das chaves da conta (sem tokens) e o domínio da
// caixa interna de teste. Nada é enviado.
import { readFileSync } from 'node:fs';
const lines = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const get = (n) => lines.find((x) => new RegExp(`^\s*${n}\s*=`).test(x))?.replace(new RegExp(`^\s*${n}\s*=\s*`), '').replace(/^['"]|['"]$/g, '').trim();
const key = get('RESEND_API_KEY_DEV');
const r = await fetch('https://api.resend.com/api-keys', { headers: { Authorization: `Bearer ${key}` } });
const b = await r.json().catch(() => null);
const inbox = get('E2E_RESEND_INBOX_ADDRESS');
console.log(JSON.stringify({
  status: r.status,
  keys: Array.isArray(b?.data) ? b.data.map((k) => ({ name: k.name, created_at: k.created_at, last_used_at: k.last_used_at ?? null })) : b,
  inboxDomain: inbox ? inbox.split('@')[1] : 'ausente',
}, null, 2));
