/**
 * A cadeia de migrations NA ORDEM DO DEV compartilhado: `main` 0000–0135 → #53 0136–0142
 * (lidas do commit do #53 por `git show`, sem tocar o worktree dele) → #55 0143+.
 * Usada pelos harnesses que precisam do schema que o DEV terá (gatilhos de trial do #53
 * em `lancamentos` ao lado dos do convênio). Só leitura do git; nada é aplicado fora do
 * Postgres descartável de quem chama.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import { MIGRATION_COMPOSITION_MANIFEST } from '../../src/lib/db/migration-composition.manifest';

import { readMigrations } from './scratch-schema';

export const PR53_DEFAULT_REF = '8c591c8f';

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20 });

export async function readDevOrderChain(
  ref = process.env.PR53_REF ?? PR53_DEFAULT_REF,
): Promise<{ file: string; body: string }[]> {
  const pr53Files = git('ls-tree', '--name-only', ref, 'drizzle/migrations/')
    .split('\n')
    .map((l) => l.trim().replace(/^drizzle\/migrations\//u, ''))
    .filter((f) => /^01(?:3[6-9]|4[0-2])_.*\.sql$/u.test(f));
  assert.equal(
    pr53Files.length,
    7,
    `esperava 0136–0142 no #53 (${ref}), achei ${pr53Files.join(',')}`,
  );
  const local = await readMigrations();
  // Integrada sobre o #53 (ordem real #53 → #56 → #55): a cadeia do DEV é o próprio journal. Só
  // aceita se as do #53 estiverem TODAS lá com os bytes fixados (nenhuma composição parcial).
  if (local.some((m) => /^01(?:3[6-9]|4[0-2])_/u.test(m.file))) {
    const pins = MIGRATION_COMPOSITION_MANIFEST.pinned.filter(
      (p) => p.owner === 'PR #53 (billing AbacatePay)',
    );
    for (const p of pins) {
      const m = local.find((x) => x.file === `${p.tag}.sql`);
      assert.ok(m, `integrada sem ${p.tag} do #53 (composição parcial)`);
      assert.equal(
        createHash('sha256').update(m.body).digest('hex'),
        p.sha256,
        `${p.tag} difere do fixado`,
      );
    }
    const sorted = [...local].sort((a, b) => a.file.localeCompare(b.file));
    sorted.forEach((m, i) =>
      assert.equal(Number(m.file.slice(0, 4)), i, `prefixo ${m.file} na posição ${i}`),
    );
    return sorted;
  }
  const chain = [
    ...local,
    ...pr53Files.map((file) => ({ file, body: git('show', `${ref}:drizzle/migrations/${file}`) })),
  ];
  // A 0159 do #53 está APLICADA no DEV (fora do journal dele, como candidata). Quando a
  // branch do convênio tem migration depois dela (0160+), a cadeia do DEV inclui a 0159
  // com os MESMOS bytes aplicados (sha256 conferido), senão o descartável não seria o DEV.
  if (local.some((m) => Number(m.file.slice(0, 4)) >= 160)) {
    const body = readPr53FinancialCandidate(process.env.PR53_CANDIDATE_REF ?? PR53_CANDIDATE_REF);
    assert.equal(
      createHash('sha256').update(body).digest('hex'),
      PR53_CANDIDATE_SHA256,
      'a 0159 candidata do #53 não é a aplicada no DEV',
    );
    chain.push({ file: '0159_saas_period_snapshot.sql', body });
  }
  chain.sort((a, b) => a.file.localeCompare(b.file));
  chain.forEach((m, i) =>
    assert.equal(Number(m.file.slice(0, 4)), i, `prefixo ${m.file} na posição ${i}`),
  );
  return chain;
}

/** Commit do #53 cuja 0159 candidata é byte a byte a aplicada no DEV (release-manifest). */
export const PR53_CANDIDATE_REF = '97e2c306';
export const PR53_CANDIDATE_SHA256 =
  'eb00a4e3dd45f89e7eef4dc2c95c577e7932f1f2131d5bfb4ff8f5e4570f5c74';

/** O SQL candidato do #53 (fora do journal dele), para a composição depois da cauda do TISS. */
export function readPr53FinancialCandidate(ref = process.env.PR53_REF ?? PR53_DEFAULT_REF): string {
  return git(
    'show',
    `${ref}:docs/decoupling/asaas-to-abacatepay/migrations/saas_period_snapshot.candidate.sql`,
  );
}

/** Texto de uma função `public.<name>()` como a migration a define (até o `END $$;`). */
export function functionText(body: string, name: string): string {
  const start = body.indexOf(`CREATE OR REPLACE FUNCTION public.${name}()`);
  assert.ok(start >= 0, `função ${name} ausente`);
  const end = body.indexOf('END $$;', start);
  return body.slice(start, end + 'END $$;'.length);
}

/**
 * A cadeia com uma migration candidata do #55. Depois da promoção (29/11/2026: 0169–0171 no journal, sobre a 0168 da
 * frente comercial), a cadeia do repositório JÁ a contém: devolve a cadeia sem aplicar de novo, conferindo que o
 * arquivo promovido tem os mesmos bytes da candidata. Antes da promoção, acrescenta a candidata no fim.
 */
export function chainWithCandidate(
  chain: readonly { file: string; body: string }[],
  tag: string,
  candidateBody: string,
): { file: string; body: string }[] {
  const promoted = chain.find((m) => m.file === `${tag}.sql`);
  if (promoted) {
    const sha = (s: string) => createHash('sha256').update(s).digest('hex');
    assert.equal(sha(promoted.body), sha(candidateBody), `${tag} promovida difere da candidata`);
    return [...chain];
  }
  return [...chain, { file: `${tag}.candidate.sql`, body: candidateBody }];
}
