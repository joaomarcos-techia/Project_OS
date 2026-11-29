/**
 * Integração da 0168 da frente comercial (`saas_pix_replacement_intents`, PR #64/#68) no journal, na integração do #55
 * sobre a `main`.
 *
 * Por que aqui: o `pix-release-manifest.json` do dono fixa a 0168 no idx 168, DEPOIS da cauda compartilhada 0160–0167
 * do #55 (que ele também fixa, arquivo a arquivo). A `main` não tem essa cauda (o journal dela para na 0142), então a
 * 0168 não entra contígua lá; ela está aplicada no DEV pelo operador do Pix com o hash e o `created_at` fixados. Ela
 * entra quando o #55 (com a cauda) é integrado na `main`, com os bytes do dono e a linha do manifesto dele. Mesmo
 * mecanismo da 0159 (`integrate-pr53-0159.ts`). Nada é renumerado e o SQL não muda. Isto NÃO aplica nada em banco
 * nenhum: a aplicação na Production continua com o operador e o GO do dono.
 *
 * Recusa (lança `Integrate0168Error`):
 *   - SQL com sha256 diferente do manifesto do Pix ou do fixado no manifesto de composição; SQL com CR;
 *   - linha do Pix diferente da fixada (idx, tag, `when`);
 *   - cauda compartilhada do manifesto do Pix diferente do journal (idx, tag, `when`) ou dos arquivos (sha256);
 *   - journal sem a 0159 integrada (a 0168 vem depois da composição com o #53);
 *   - idx 168 já ocupado por outra coisa (ou pela 0168 com outro conteúdo);
 *   - resultado fora do gate de ordem (idx contíguo, prefixo = posição, `when` estritamente crescente).
 * Idempotente: com a 0168 certa já no lugar, devolve `changed: false`.
 */
import { createHash } from 'node:crypto';

import { z } from 'zod';

import {
  journalOrderProblems,
  type DrizzleJournal,
  type DrizzleJournalEntry,
} from './integrate-pr53-0159';
import type { CompositionManifest } from './migration-composition';

export const T0168 = '0168_saas_pix_replacement_intents';

export class Integrate0168Error extends Error {
  override name = 'Integrate0168Error';
}

const hex64 = z.string().regex(/^[0-9a-f]{64}$/u);
const pixManifestSchema = z.object({
  version: z.literal(1),
  sharedTail: z
    .array(
      z.object({
        idx: z.number().int(),
        tag: z.string().min(6),
        when: z.number().int().positive(),
        sha256: hex64,
      }),
    )
    .min(1),
  pix: z.object({
    idx: z.literal(168),
    tag: z.literal(T0168),
    when: z.number().int().positive(),
    sha256: hex64,
  }),
});

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function integratePix0168(input: {
  journal: DrizzleJournal;
  /** sha256 de cada arquivo `<tag>.sql` presente. */
  fileSha256: ReadonlyMap<string, string>;
  /** Bytes do SQL do dono (sem conversão de fim de linha). */
  frozenSql: string;
  /** `pix-release-manifest.json` do dono, já lido. */
  pixManifest: unknown;
  manifest: CompositionManifest;
}): { journal: DrizzleJournal; sql: string; changed: boolean } {
  const fail = (m: string): never => {
    throw new Integrate0168Error(m);
  };
  const parsed = pixManifestSchema.safeParse(input.pixManifest);
  if (!parsed.success)
    fail(`pix-release-manifest inválido: ${parsed.error.issues[0]?.message ?? ''}`);
  const pm = parsed.data!;
  const pin =
    input.manifest.pinned.find((p) => p.tag === T0168) ??
    fail('0168 ausente do manifesto de composição');

  const body = input.frozenSql;
  if (body.includes('\r')) fail('o SQL da 0168 tem CR: o hash do Drizzle mudaria');
  const bodySha = sha(body);
  if (bodySha !== pm.pix.sha256) fail(`sha256 do SQL (${bodySha}) ≠ pix-release-manifest`);
  if (bodySha !== pin.sha256)
    fail(`sha256 do SQL (${bodySha}) ≠ fixado no manifesto de composição`);
  if (pm.pix.when !== pin.when || pm.pix.idx !== pin.idx)
    fail('linha do pix-release-manifest difere da fixada (idx/when)');

  const entries = input.journal.entries;
  for (const t of pm.sharedTail) {
    const e = entries.find((x) => x.idx === t.idx);
    if (!e || e.tag !== t.tag || e.when !== t.when)
      fail(`a cauda compartilhada fixada pelo dono não confere no journal: ${t.tag}`);
    if (input.fileSha256.get(t.tag) !== t.sha256)
      fail(`${t.tag}: arquivo ausente ou diferente do fixado pelo dono da 0168`);
  }
  const e0159 = entries.find((x) => x.idx === 159);
  if (!e0159 || e0159.tag !== '0159_saas_period_snapshot')
    fail('a 0168 só entra depois da 0159 integrada (rode scripts/integrate-pr53-0159.ts antes)');

  const existing = entries.filter((x) => x.idx === 168 || x.tag === T0168);
  if (existing.length > 0) {
    const e = existing[0]!;
    if (existing.length > 1 || e.tag !== T0168 || e.idx !== 168 || e.when !== pin.when)
      fail(`idx 168 já ocupado: ${existing.map((x) => `${x.idx}:${x.tag}`).join(', ')}`);
    if (input.fileSha256.get(T0168) !== pin.sha256)
      fail('a 0168 já está no journal com outro conteúdo');
    const order = journalOrderProblems(entries);
    if (order.length > 0) fail(`journal fora do gate de ordem: ${order[0]}`);
    return { journal: input.journal, sql: body, changed: false };
  }
  if (input.fileSha256.has(T0168)) fail('arquivo da 0168 existe sem a linha no journal');
  if (entries.some((x) => x.idx > 168))
    fail(
      'há migration depois do idx 168 sem a 0168 (integre a 0168 antes de promover as seguintes)',
    );

  const next: DrizzleJournalEntry[] = [
    ...entries,
    { idx: 168, version: '7', when: pm.pix.when, tag: T0168, breakpoints: true },
  ].sort((a, b) => a.idx - b.idx);
  const order = journalOrderProblems(next);
  if (order.length > 0) fail(`o journal integrado não passa no gate de ordem: ${order.join('; ')}`);
  return { journal: { ...input.journal, entries: next }, sql: body, changed: true };
}
