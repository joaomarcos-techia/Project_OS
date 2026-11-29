/**
 * Integra a 0168 da frente comercial (Pix, PR #64/#68) no journal DEPOIS de o #55 estar sobre a `main` e da 0159.
 * Regras e recusas: src/lib/db/integrate-pix-0168.ts. Sem banco e sem rede: só arquivos do repositório integrado.
 * Não renumera nada e não altera o SQL do dono (copia os bytes conferidos). Não aplica nada em banco nenhum.
 *
 *   npx tsx scripts/integrate-pix-0168.ts            # grava drizzle/migrations/0168_*.sql e o journal
 *   npx tsx scripts/integrate-pix-0168.ts --check    # só confere (sai 1 se faltar ou divergir)
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { DrizzleJournal } from '../src/lib/db/integrate-pr53-0159';
import { T0168, integratePix0168 } from '../src/lib/db/integrate-pix-0168';
import { MIGRATION_COMPOSITION_MANIFEST } from '../src/lib/db/migration-composition.manifest';

const root = process.cwd();
const dir = path.join(root, 'drizzle/migrations');
const journalPath = path.join(dir, 'meta/_journal.json');
const owner = path.join(root, 'docs/decoupling/asaas-to-abacatepay/migrations');
const check = process.argv.includes('--check');

if (!existsSync(path.join(owner, 'pix-release-manifest.json'))) {
  console.error(
    '[0168] sem o pix-release-manifest do dono nesta árvore: a 0168 só entra com a main integrada',
  );
  process.exit(1);
}
const raw = readFileSync(journalPath, 'utf8');
const journal = JSON.parse(raw) as DrizzleJournal;
const fileSha256 = new Map<string, string>();
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')))
  fileSha256.set(
    f.replace(/\.sql$/u, ''),
    createHash('sha256')
      .update(readFileSync(path.join(dir, f), 'utf8'))
      .digest('hex'),
  );

const out = integratePix0168({
  journal,
  fileSha256,
  frozenSql: readFileSync(path.join(owner, `${T0168}.sql`), 'utf8'),
  pixManifest: JSON.parse(readFileSync(path.join(owner, 'pix-release-manifest.json'), 'utf8')),
  manifest: MIGRATION_COMPOSITION_MANIFEST,
});
if (!out.changed) {
  console.log(`[0168] já integrada: ${journal.entries.length} entradas, contíguas e em ordem`);
  process.exit(0);
}
if (check) {
  console.error('[0168] falta integrar a 0168 da frente comercial (rode sem --check)');
  process.exit(1);
}
writeFileSync(path.join(dir, `${T0168}.sql`), out.sql);
writeFileSync(
  journalPath,
  `${JSON.stringify(out.journal, null, 2)}${raw.endsWith('\n') ? '\n' : ''}`,
);
console.log(`[0168] integrada: ${out.journal.entries.length} entradas, contíguas, when crescente`);
