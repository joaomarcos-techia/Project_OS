import { readFileSync } from 'node:fs';
const lines = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const get = (n) => lines.find((x) => new RegExp(`^\s*${n}\s*=`).test(x))?.replace(new RegExp(`^\s*${n}\s*=\s*`), '').replace(/^['"]|['"]$/g, '').trim();
const u = new URL(get('SENTRY_AUTH_TOKEN')); const d = new URL(get('SENTRY_DSN'));
console.log(JSON.stringify({
  pathShape: u.pathname.replace(/\d{6,}/g, '<id>'),
  queryKeys: [...u.searchParams.keys()],
  sameProjectIdAsDsn: u.pathname.includes(d.pathname.replace(/\//g, '')),
  queryKeyEqualsDsnPublicKey: u.searchParams.get('sentry_key') === d.username,
}, null, 2));
