// Backup do DEV antes das 0173 e 0174 (fica SÓ no scratchpad; nunca no repositório). As duas são aditivas: índice e
// tabela novos (0173), função e gatilho novos (0174); nenhuma linha existente muda. Backup proporcional:
//  - estrutura completa dos schemas public e drizzle (sem dados);
//  - o ledger do Drizzle e o _schema_version (metadados).
// Recuperação: docs/convenios/migrations/0174_*.rollback.sql, depois 0173_*.rollback.sql, e remover as 2 linhas do ledger.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { devUrl } from './_dev-url.mjs';

const dir = new URL('./backup-0173-0174/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
mkdirSync(dir, { recursive: true });
const u = new URL(devUrl({ limits: false }));
const env = { ...process.env, PGPASSWORD: decodeURIComponent(u.password), PGSSLMODE: 'require', PGCONNECT_TIMEOUT: '45', PGGSSENCMODE: 'disable' };
delete env.DATABASE_URL_PROD;
const base = ['-h', u.hostname, '-p', u.port, '-U', decodeURIComponent(u.username), '-d', u.pathname.slice(1)];
const PG = 'C:/Program Files/PostgreSQL/17/bin/pg_dump.exe';
const run = (file, args) => {
  const t = performance.now();
  execFileSync(PG, [...base, ...args, '-f', dir + file], { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const buf = readFileSync(dir + file);
  return { file, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), ms: Math.round(performance.now() - t) };
};
const out = { at: new Date().toISOString(), target: { host: u.hostname, user: decodeURIComponent(u.username).replace(/\..*$/, '.<ref DEV>') }, files: [] };
out.files.push(run('schema-public-drizzle.sql', ['--schema-only', '--schema=public', '--schema=drizzle', '--no-owner']));
out.files.push(run('data-ledger-schema-version.sql', ['--data-only', '-t', 'drizzle.__drizzle_migrations', '-t', 'public._schema_version']));
const schema = readFileSync(dir + 'schema-public-drizzle.sql', 'utf8');
const ledger = readFileSync(dir + 'data-ledger-schema-version.sql', 'utf8');
let ledgerRows = 0;
{
  const lines = ledger.split(/\r?\n/u);
  for (let i = 0; i < lines.length; i++) {
    if (!/^COPY drizzle\.__drizzle_migrations /u.test(lines[i])) continue;
    for (i++; i < lines.length && lines[i] !== '\\.'; i++) ledgerRows++;
  }
}
out.verify = {
  ledger_rows_173: ledgerRows === 173,
  has_0172: ledger.includes('76ae66a44e5100742a8946600a5f62efa12344b117b74c1dc9b7eca04b5fc76b'),
  no_0173_yet: !schema.includes('TABLE public.user_identity_documents') && !schema.includes('hi_professional_profiles_council_key_uniq'),
  no_0174_yet: !schema.includes('hi_gloss_appeal_answer_date_guard'),
  professional_profiles_in_dump: schema.includes('TABLE public.hi_professional_profiles'),
};
out.ledgerRows = ledgerRows;
process.exitCode = Object.values(out.verify).every(Boolean) ? 0 : 1;
writeFileSync(dir + 'manifest.json', JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
