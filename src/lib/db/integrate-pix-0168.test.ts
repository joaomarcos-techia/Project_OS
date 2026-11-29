/**
 * Integração da 0168 do Pix (scripts/integrate-pix-0168.ts) com os bytes e o manifesto REAIS do dono, que estão
 * nesta árvore desde a integração com a `main` (29/11/2026).
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { Integrate0168Error, T0168, integratePix0168 } from './integrate-pix-0168';
import type { DrizzleJournal } from './integrate-pr53-0159';
import { MIGRATION_COMPOSITION_MANIFEST } from './migration-composition.manifest';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const dir = resolve(process.cwd(), 'drizzle/migrations');
const owner = resolve(process.cwd(), 'docs/decoupling/asaas-to-abacatepay/migrations');
const real = JSON.parse(readFileSync(resolve(dir, 'meta/_journal.json'), 'utf8')) as DrizzleJournal;
const realSha = new Map(
  readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => [f.replace(/\.sql$/u, ''), sha(readFileSync(resolve(dir, f), 'utf8'))] as const),
);
const BODY = readFileSync(resolve(owner, `${T0168}.sql`), 'utf8');
const PIX = JSON.parse(readFileSync(resolve(owner, 'pix-release-manifest.json'), 'utf8')) as {
  sharedTail: Array<{ idx: number; tag: string; when: number; sha256: string }>;
  pix: { idx: number; when: number; sha256: string };
};

/** O journal integrado sobre a main ANTES da 0168: até a 0167, com a 0159. */
const before: DrizzleJournal = { ...real, entries: real.entries.filter((e) => e.idx <= 167) };
const beforeSha = new Map([...realSha].filter(([tag]) => Number(tag.slice(0, 4)) <= 167));
const run = (over: Partial<Parameters<typeof integratePix0168>[0]> = {}) =>
  integratePix0168({
    journal: before,
    fileSha256: beforeSha,
    frozenSql: BODY,
    pixManifest: PIX,
    manifest: MIGRATION_COMPOSITION_MANIFEST,
    ...over,
  });

describe('integração da 0168 do Pix (frente comercial)', () => {
  it('o journal real desta branch já tem a 0168 do dono, com os bytes e a linha fixados', () => {
    const e = real.entries.find((x) => x.idx === 168);
    expect(e).toMatchObject({ tag: T0168, when: PIX.pix.when });
    expect(realSha.get(T0168)).toBe(PIX.pix.sha256);
    expect(MIGRATION_COMPOSITION_MANIFEST.pinned.find((p) => p.tag === T0168)?.sha256).toBe(
      PIX.pix.sha256,
    );
  });

  it('integra depois da 0167 com a linha do dono e o gate de ordem', () => {
    const out = run();
    expect(out.changed).toBe(true);
    expect(out.sql).toBe(BODY);
    expect(out.journal.entries.at(-1)).toEqual({
      idx: 168,
      version: '7',
      when: PIX.pix.when,
      tag: T0168,
      breakpoints: true,
    });
  });

  it('é idempotente sobre o journal real (a 0168 certa já no lugar)', () => {
    expect(run({ journal: real, fileSha256: realSha }).changed).toBe(false);
  });

  it('recusa bytes diferentes, CR e linha do dono divergente', () => {
    expect(() => run({ frozenSql: `${BODY}-- extra\n` })).toThrow(Integrate0168Error);
    expect(() => run({ frozenSql: BODY.replace(/\n/gu, '\r\n') })).toThrow(/CR/u);
    expect(() =>
      run({ pixManifest: { ...PIX, pix: { ...PIX.pix, when: PIX.pix.when + 1 } } }),
    ).toThrow(/idx\/when|inválido/u);
  });

  it('recusa quando a cauda compartilhada fixada pelo dono não confere (journal ou arquivo)', () => {
    const tail = PIX.sharedTail[0]!;
    const shaWrong = new Map(beforeSha);
    shaWrong.set(tail.tag, 'f'.repeat(64));
    expect(() => run({ fileSha256: shaWrong })).toThrow(/diferente do fixado pelo dono/u);
    const journalWrong: DrizzleJournal = {
      ...before,
      entries: before.entries.map((e) => (e.idx === tail.idx ? { ...e, when: e.when + 1 } : e)),
    };
    expect(() => run({ journal: journalWrong })).toThrow(/cauda compartilhada/u);
  });

  it('recusa sem a 0159 integrada, com idx 168 ocupado ou com migration depois do 168 sem ela', () => {
    expect(() =>
      run({ journal: { ...before, entries: before.entries.filter((e) => e.idx !== 159) } }),
    ).toThrow(/0159/u);
    expect(() =>
      run({
        journal: {
          ...before,
          entries: [
            ...before.entries,
            {
              idx: 168,
              version: '7',
              when: PIX.pix.when,
              tag: '0168_outra_coisa',
              breakpoints: true,
            },
          ],
        },
      }),
    ).toThrow(/já ocupado/u);
    expect(() =>
      run({
        journal: {
          ...before,
          entries: [
            ...before.entries,
            { idx: 169, version: '7', when: PIX.pix.when + 1, tag: '0169_x', breakpoints: true },
          ],
        },
      }),
    ).toThrow(/depois do idx 168/u);
  });
});
