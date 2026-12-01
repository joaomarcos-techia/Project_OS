import { readFileSync } from 'node:fs';
const envTxt = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8');
const lines = envTxt.split(/\r?\n/);
const get = (n) => { const l = lines.find((x) => new RegExp(`^\s*${n}\s*=`).test(x)); return l === undefined ? undefined : l.replace(new RegExp(`^\s*${n}\s*=\s*`), '').replace(/^['"]|['"]$/g, '').trim(); };
const t = get('SENTRY_AUTH_TOKEN'); const d = get('SENTRY_DSN'); const td = get('SENTRY_TEST_DSN');
const count = lines.filter((x) => /^\s*SENTRY_AUTH_TOKEN\s*=/.test(x)).length;
let host = null; try { host = new URL(t).hostname.replace(/^o\d+\./, 'o<org>.'); } catch {}
console.log(JSON.stringify({
  definitionsOfSentryAuthToken: count,
  startsWithHttp: /^https?:\/\//.test(t), hasAt: t.includes('@'), hasIngest: t.includes('ingest'),
  urlHostIfUrl: host, equalsSentryDsn: t === d, equalsSentryTestDsn: t === td,
  dsnLength: d?.length, tokenLength: t?.length,
  sameOrgHostAsDsn: (() => { try { return new URL(t).hostname === new URL(d).hostname; } catch { return null; } })(),
}, null, 2));
