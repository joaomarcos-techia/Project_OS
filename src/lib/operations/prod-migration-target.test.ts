import { describe, expect, it } from 'vitest';

import {
  RELEASE_GATED_FROM_IDX,
  assertPendingWithinTarget,
  parseExpectTo,
  releaseGoFor,
} from '../../../scripts/prod-migration-target';

const NOW = new Date('2026-12-02T10:00:00Z');
const tail = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    idx: from + i,
    tag: `0${from + i}_m${from + i}`,
  }));

describe('db:migrate:prod — alvo declarado e GO do release TISS', () => {
  it('sem --expect-to, recusa (o Drizzle aplicaria todo pendente)', () => {
    expect(() => assertPendingWithinTarget(tail(160, 168), null, {}, NOW)).toThrow(/obrigatório/u);
  });

  it('janela comercial 0160–0168 com o journal terminando nela: passa sem GO nenhum', () => {
    expect(() => assertPendingWithinTarget(tail(160, 168), '0168_m168', {}, NOW)).not.toThrow();
  });

  it('a main com o #55 (journal até a 0172) e alvo 0168: recusa e nomeia o que passaria do alvo', () => {
    expect(() => assertPendingWithinTarget(tail(160, 172), '0168_m168', {}, NOW)).toThrow(
      /além do alvo 0168_m168: 0169_m169, 0170_m170, 0171_m171, 0172_m172/u,
    );
  });

  it('alvo fora das pendentes (já aplicado ou inexistente): recusa', () => {
    expect(() => assertPendingWithinTarget(tail(169, 170), '0168_m168', {}, NOW)).toThrow(
      /não está entre as pendentes/u,
    );
    expect(() => assertPendingWithinTarget([], '0168_m168', {}, NOW)).toThrow(/nada pendente/u);
  });

  it(`da ${RELEASE_GATED_FROM_IDX} em diante: só com o GO do DIA; ontem, true ou vazio não ligam`, () => {
    const pending = tail(169, 172);
    for (const go of [undefined, '', 'true', '1', 'release-tiss-2026-12-01', 'release-tiss-2026-12-03']) {
      expect(() =>
        assertPendingWithinTarget(pending, '0172_m172', { TISS_PRODUCTION_DDL_GO: go }, NOW),
      ).toThrow(/TISS_PRODUCTION_DDL_GO=release-tiss-2026-12-02/u);
    }
    expect(() =>
      assertPendingWithinTarget(
        pending,
        '0172_m172',
        { TISS_PRODUCTION_DDL_GO: releaseGoFor(NOW) },
        NOW,
      ),
    ).not.toThrow();
  });

  it('--expect-to: lê a tag; formato inválido recusa', () => {
    expect(parseExpectTo(['x', '--expect-to', '0168_saas_pix_replacement_intents'])).toBe(
      '0168_saas_pix_replacement_intents',
    );
    expect(parseExpectTo(['x'])).toBeNull();
    expect(() => parseExpectTo(['--expect-to', '168'])).toThrow(/tag do journal/u);
    expect(() => parseExpectTo(['--expect-to'])).toThrow(/tag do journal/u);
  });
});
