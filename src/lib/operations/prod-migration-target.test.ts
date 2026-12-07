import { describe, expect, it } from 'vitest';

import {
  FEEDBACK_BACKUP_MODE,
  FEEDBACK_MIGRATION,
  RELEASE_GATED_FROM_IDX,
  RECEIPT_BACKUP_MODE,
  RECEIPT_MIGRATION,
  assertPendingWithinTarget,
  decideBackupMode,
  feedbackGoFor,
  feedbackRecoveryAcceptanceFor,
  parseExpectTo,
  receiptGoFor,
  receiptRecoveryAcceptanceFor,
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
    for (const go of [
      undefined,
      '',
      'true',
      '1',
      'release-tiss-2026-12-01',
      'release-tiss-2026-12-03',
    ]) {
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

describe('db:migrate:prod — 0175 com GO e recuperação próprios', () => {
  const pending = [RECEIPT_MIGRATION];
  const backupAt = '2026-12-02T09:00:00Z';

  it('recusa 0175 sem seu GO, mesmo com o GO TISS', () => {
    expect(() =>
      assertPendingWithinTarget(
        pending,
        RECEIPT_MIGRATION.tag,
        {
          TISS_PRODUCTION_DDL_GO: releaseGoFor(NOW),
        },
        NOW,
      ),
    ).toThrow(/ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO/u);
    expect(() =>
      assertPendingWithinTarget(
        pending,
        RECEIPT_MIGRATION.tag,
        {
          ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
        },
        NOW,
      ),
    ).not.toThrow();
  });

  it('recusa aplicar a 0175 junto com TISS ou sob outra tag', () => {
    expect(() =>
      assertPendingWithinTarget(
        [tail(174, 174)[0]!, ...pending],
        RECEIPT_MIGRATION.tag,
        {
          TISS_PRODUCTION_DDL_GO: releaseGoFor(NOW),
          ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
        },
        NOW,
      ),
    ).toThrow(/única pendente/u);
    expect(() =>
      assertPendingWithinTarget(
        [{ idx: 175, tag: '0175_other' }],
        '0175_other',
        {
          ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
        },
        NOW,
      ),
    ).toThrow(/única pendente/u);
  });

  it('recusa migrations futuras sem gate próprio', () => {
    const allGo = {
      TISS_PRODUCTION_DDL_GO: releaseGoFor(NOW),
      ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
      FEEDBACK_0176_PRODUCTION_DDL_GO: feedbackGoFor(NOW),
    };
    expect(() => assertPendingWithinTarget(tail(177, 177), '0177_m177', allGo, NOW)).toThrow(
      /posterior à 0176/u,
    );
    // A 0176 sob outra tag não herda o gate da 0176.
    expect(() => assertPendingWithinTarget(tail(176, 176), '0176_m176', allGo, NOW)).toThrow(
      /0176 como única pendente/u,
    );
  });

  it('backup gerenciado da 0175 exige backup recente e aceite específico do risco de recuperação', () => {
    const env = {
      PROD_MIGRATION_BACKUP_MODE: RECEIPT_BACKUP_MODE,
      PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
    };
    expect(() => decideBackupMode(env, pending, NOW)).toThrow(
      /ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED/u,
    );
    const accepted = {
      ...env,
      ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED: receiptRecoveryAcceptanceFor(NOW),
    };
    expect(decideBackupMode(accepted, pending, NOW)).toEqual({
      mode: 'managed-receipt',
      managedBackupAt: '2026-12-02T09:00:00.000Z',
    });
    expect(() => decideBackupMode(accepted, tail(174, 175), NOW)).toThrow(/única pendente/u);
    expect(() =>
      decideBackupMode(
        { ...accepted, PROD_MANAGED_BACKUP_CONFIRMED_AT: '2026-11-30T09:00:00Z' },
        pending,
        NOW,
      ),
    ).toThrow(/36 h/u);
  });

  it('o aceite B2 não vale para 0175 e o aceite 0175 não vale para TISS', () => {
    expect(() =>
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: 'managed-b2-0169-0174',
          PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
        },
        pending,
        NOW,
      ),
    ).toThrow(/exatamente 0169–0174/u);
    expect(() =>
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: RECEIPT_BACKUP_MODE,
          PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
          ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED: receiptRecoveryAcceptanceFor(NOW),
        },
        tail(169, 174),
        NOW,
      ),
    ).toThrow(/única pendente/u);
  });
});

describe('db:migrate:prod — backup B2 do release TISS 0169–0174 (decisão do fundador de 30/11)', () => {
  // `decideBackupMode` vem do mesmo módulo; importado aqui para não mexer no import do topo.
  const load = () => import('../../../scripts/prod-migration-target');
  const release = [
    { idx: 169, tag: '0169_hi_historical_coverages' },
    { idx: 170, tag: '0170_auth_password_history' },
    { idx: 171, tag: '0171_audit_trails_append_only' },
    { idx: 172, tag: '0172_super_admin_actions_append_only' },
    { idx: 173, tag: '0173_user_identity_documents' },
    { idx: 174, tag: '0174_hi_gloss_appeal_answer_date' },
  ];
  const AT = new Date('2026-12-01T09:00:00Z');

  it('sem a variável de modo, o dump local continua obrigatório (padrão)', async () => {
    const { decideBackupMode } = await load();
    expect(decideBackupMode({}, release, AT)).toEqual({ mode: 'local-dump' });
  });

  it('B2 com exatamente 0169–0174 e backup confirmado de até 36 h: sem dump local', async () => {
    const { decideBackupMode } = await load();
    expect(
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: 'managed-b2-0169-0174',
          PROD_MANAGED_BACKUP_CONFIRMED_AT: '2026-11-30T09:13:24Z',
        },
        release,
        AT,
      ),
    ).toEqual({ mode: 'managed-b2', managedBackupAt: '2026-11-30T09:13:24.000Z' });
  });

  it('B2 nunca vale para outra lista de pendentes (migration futura não herda a aceitação)', async () => {
    const { decideBackupMode } = await load();
    const env = {
      PROD_MIGRATION_BACKUP_MODE: 'managed-b2-0169-0174',
      PROD_MANAGED_BACKUP_CONFIRMED_AT: '2026-11-30T09:13:24Z',
    };
    expect(() => decideBackupMode(env, [...release, { idx: 175, tag: '0175_future' }], AT)).toThrow(
      /exatamente 0169–0174/u,
    );
    expect(() => decideBackupMode(env, release.slice(2), AT)).toThrow(/exatamente 0169–0174/u);
    expect(() => decideBackupMode(env, [], AT)).toThrow(/exatamente 0169–0174/u);
  });

  it('B2 exige o instante do backup gerenciado confirmado, com até 36 h e não no futuro', async () => {
    const { decideBackupMode } = await load();
    const mode = { PROD_MIGRATION_BACKUP_MODE: 'managed-b2-0169-0174' };
    expect(() => decideBackupMode(mode, release, AT)).toThrow(/CONFIRMED_AT/u);
    expect(() =>
      decideBackupMode({ ...mode, PROD_MANAGED_BACKUP_CONFIRMED_AT: 'ontem' }, release, AT),
    ).toThrow(/CONFIRMED_AT/u);
    expect(() =>
      decideBackupMode(
        { ...mode, PROD_MANAGED_BACKUP_CONFIRMED_AT: '2026-11-29T09:13:24Z' },
        release,
        AT,
      ),
    ).toThrow(/36 h/u);
    expect(() =>
      decideBackupMode(
        { ...mode, PROD_MANAGED_BACKUP_CONFIRMED_AT: '2026-12-01T10:00:00Z' },
        release,
        AT,
      ),
    ).toThrow(/36 h/u);
  });

  it('valor de modo desconhecido recusa (nenhum "true", "1" ou "skip")', async () => {
    const { decideBackupMode } = await load();
    for (const v of ['true', '1', 'skip', 'managed']) {
      expect(() => decideBackupMode({ PROD_MIGRATION_BACKUP_MODE: v }, release, AT)).toThrow(
        /desconhecido/u,
      );
    }
  });

  it('o migrador decide o modo antes de qualquer escrita e de novo dentro do lock; o dump segue o padrão', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('scripts/db-migrate-prod.ts', 'utf8');
    const decide = src.indexOf('const backup = decideBackupMode(');
    expect(decide).toBeGreaterThan(0);
    expect(decide).toBeLessThan(src.indexOf('takeEncryptedProdBackup(migrateUrl'));
    expect(src).toMatch(/if \(backup\.mode === 'local-dump'\) assertPgDump\(\);/u);
    expect(src).toMatch(
      /decideBackupMode\(process\.env, entries\(pendingInLock\), new Date\(\)\)\.mode !== backup\.mode/u,
    );
  });
});

describe('db:migrate:prod — hotfix 0176 (Feedback com privilégio mínimo) com GO e recuperação próprios', () => {
  const pending = [FEEDBACK_MIGRATION];
  const backupAt = '2026-12-02T09:00:00Z';
  const go = { FEEDBACK_0176_PRODUCTION_DDL_GO: feedbackGoFor(NOW) };

  it('a 0176 sozinha e com o GO do dia passa; o GO tem o formato combinado', () => {
    expect(feedbackGoFor(NOW)).toBe('hotfix-feedback-0176-2026-12-02');
    expect(() => assertPendingWithinTarget(pending, FEEDBACK_MIGRATION.tag, go, NOW)).not.toThrow();
  });

  it('recusa a 0176 sem o GO do dia, mesmo com os GOs TISS e comercial', () => {
    for (const value of [
      undefined,
      '',
      'true',
      'hotfix-feedback-0176-2026-12-01',
      'hotfix-feedback-0176-2026-12-03',
      receiptGoFor(NOW),
    ]) {
      expect(() =>
        assertPendingWithinTarget(
          pending,
          FEEDBACK_MIGRATION.tag,
          {
            TISS_PRODUCTION_DDL_GO: releaseGoFor(NOW),
            ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
            FEEDBACK_0176_PRODUCTION_DDL_GO: value,
          },
          NOW,
        ),
      ).toThrow(/FEEDBACK_0176_PRODUCTION_DDL_GO=hotfix-feedback-0176-2026-12-02/u);
    }
  });

  it('recusa a 0176 junto com a 0175, com migration posterior ou parando antes dela', () => {
    const allGo = {
      ...go,
      ABACATEPAY_RECEIPT_PRODUCTION_DDL_GO: receiptGoFor(NOW),
    };
    expect(() =>
      assertPendingWithinTarget(
        [RECEIPT_MIGRATION, FEEDBACK_MIGRATION],
        FEEDBACK_MIGRATION.tag,
        allGo,
        NOW,
      ),
    ).toThrow(/única pendente/u);
    expect(() =>
      assertPendingWithinTarget(
        [FEEDBACK_MIGRATION, { idx: 177, tag: '0177_m177' }],
        '0177_m177',
        allGo,
        NOW,
      ),
    ).toThrow(/única pendente/u);
    expect(() =>
      assertPendingWithinTarget(
        [FEEDBACK_MIGRATION, { idx: 177, tag: '0177_m177' }],
        FEEDBACK_MIGRATION.tag,
        allGo,
        NOW,
      ),
    ).toThrow(/além do alvo/u);
  });

  it('backup gerenciado da 0176: só ela pendente, backup de até 36 h e o aceite do dia do recuo por DDL', () => {
    const env = {
      PROD_MIGRATION_BACKUP_MODE: FEEDBACK_BACKUP_MODE,
      PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
    };
    expect(FEEDBACK_BACKUP_MODE).toBe('managed-feedback-0176');
    expect(feedbackRecoveryAcceptanceFor(NOW)).toBe('accept-0176-ddl-rollback-2026-12-02');
    expect(() => decideBackupMode(env, pending, NOW)).toThrow(/FEEDBACK_0176_RECOVERY_ACCEPTED/u);
    expect(() =>
      decideBackupMode(
        { ...env, FEEDBACK_0176_RECOVERY_ACCEPTED: 'accept-0176-ddl-rollback-2026-12-01' },
        pending,
        NOW,
      ),
    ).toThrow(/FEEDBACK_0176_RECOVERY_ACCEPTED/u);
    const accepted = {
      ...env,
      FEEDBACK_0176_RECOVERY_ACCEPTED: feedbackRecoveryAcceptanceFor(NOW),
    };
    expect(decideBackupMode(accepted, pending, NOW)).toEqual({
      mode: 'managed-feedback-0176',
      managedBackupAt: '2026-12-02T09:00:00.000Z',
    });
    expect(() => decideBackupMode(accepted, [RECEIPT_MIGRATION, ...pending], NOW)).toThrow(
      /única pendente/u,
    );
    expect(() => decideBackupMode(accepted, [{ idx: 176, tag: '0176_outra' }], NOW)).toThrow(
      /única pendente/u,
    );
    for (const at of ['2026-11-30T09:00:00Z', '2026-12-02T11:00:00Z', 'ontem', undefined]) {
      expect(() =>
        decideBackupMode({ ...accepted, PROD_MANAGED_BACKUP_CONFIRMED_AT: at }, pending, NOW),
      ).toThrow(/36 h|CONFIRMED_AT/u);
    }
  });

  it('os aceites de outros modos não valem para a 0176, e o da 0176 não vale para eles', () => {
    expect(() =>
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: RECEIPT_BACKUP_MODE,
          PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
          ABACATEPAY_RECEIPT_RECOVERY_RISK_ACCEPTED: receiptRecoveryAcceptanceFor(NOW),
        },
        pending,
        NOW,
      ),
    ).toThrow(/0175 como única pendente/u);
    expect(() =>
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: 'managed-b2-0169-0174',
          PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
        },
        pending,
        NOW,
      ),
    ).toThrow(/exatamente 0169–0174/u);
    expect(() =>
      decideBackupMode(
        {
          PROD_MIGRATION_BACKUP_MODE: FEEDBACK_BACKUP_MODE,
          PROD_MANAGED_BACKUP_CONFIRMED_AT: backupAt,
          FEEDBACK_0176_RECOVERY_ACCEPTED: feedbackRecoveryAcceptanceFor(NOW),
        },
        [RECEIPT_MIGRATION],
        NOW,
      ),
    ).toThrow(/0176 como única pendente/u);
  });
});
