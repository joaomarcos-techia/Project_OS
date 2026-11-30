import { describe, expect, it } from 'vitest';

import {
  assertCardMinimizationAllowed,
  assertCardMinimizationExecutionGate,
  CardMinimizationBlocked,
  cardMinimizationDryRun,
  cardMinimizationExecutionEnabled,
  evaluateCardMinimization,
  type CardMinimizationFacts,
} from './card-minimization';

const clean: CardMinimizationFacts = {
  membershipId: 'm1',
  patientId: 'p1',
  patientAnonymized: true,
  guides: 0,
  openAuthorizations: 0,
  activeCoverages: 0,
  openCopayments: 0,
  openSadtRequests: 0,
  holds: 0,
  medicalRecordLink: false,
};

describe('minimização da carteirinha (B6, decisão 1)', () => {
  it('elegível só com todas as condições', () => {
    expect(evaluateCardMinimization(clean)).toEqual({
      membershipId: 'm1',
      patientId: 'p1',
      elegivel: true,
      bloqueios: [],
    });
  });

  it.each([
    [{ patientAnonymized: false }, 'paciente_nao_anonimizado'],
    [{ guides: 1 }, 'referenciada_por_guia'],
    [{ openAuthorizations: 1 }, 'autorizacao_pendente'],
    [{ activeCoverages: 2 }, 'cobertura_ativa'],
    [{ openCopayments: 1 }, 'cobranca_pendente'],
    [{ openSadtRequests: 1 }, 'solicitacao_aberta'],
    [{ holds: 1 }, 'bloqueio_ativo'],
    [{ medicalRecordLink: true }, 'vinculo_prontuario'],
  ] as const)('%o bloqueia com %s', (over, blocker) => {
    const d = evaluateCardMinimization({ ...clean, ...over });
    expect(d.elegivel).toBe(false);
    expect(d.bloqueios).toEqual([blocker]);
  });

  it('acumula todos os motivos (nenhum esconde outro)', () => {
    const d = evaluateCardMinimization({ ...clean, patientAnonymized: false, guides: 3, holds: 1 });
    expect(d.bloqueios).toEqual([
      'paciente_nao_anonimizado',
      'referenciada_por_guia',
      'bloqueio_ativo',
    ]);
  });

  it('dry-run lista elegíveis e bloqueadas, e nunca executa', () => {
    const r = cardMinimizationDryRun(
      [clean, { ...clean, membershipId: 'm2', guides: 1 }],
      new Date('2026-11-29T00:00:00Z'),
    );
    expect(r).toEqual({
      geradoEm: '2026-11-29T00:00:00.000Z',
      avaliadas: 2,
      elegiveis: ['m1'],
      bloqueadas: [{ membershipId: 'm2', bloqueios: ['referenciada_por_guia'] }],
      executado: false,
    });
  });

  it('portão da execução: exige elegível, aprovação humana com referência e execução ligada', () => {
    const ok = evaluateCardMinimization(clean);
    const approval = { approvedBy: 'gestora', reference: 'T-1' };
    expect(() =>
      assertCardMinimizationAllowed(evaluateCardMinimization({ ...clean, guides: 1 }), {
        approval,
        executionEnabled: true,
      }),
    ).toThrow(/não elegível \(referenciada_por_guia\)/u);
    expect(() =>
      assertCardMinimizationAllowed(ok, { approval: null, executionEnabled: true }),
    ).toThrow(CardMinimizationBlocked);
    expect(() =>
      assertCardMinimizationAllowed(ok, {
        approval: { approvedBy: ' ', reference: 'T-1' },
        executionEnabled: true,
      }),
    ).toThrow(CardMinimizationBlocked);
    expect(() => assertCardMinimizationAllowed(ok, { approval, executionEnabled: false })).toThrow(
      /execução desligada/u,
    );
    expect(() =>
      assertCardMinimizationAllowed(ok, { approval, executionEnabled: true }),
    ).not.toThrow();
  });

  it('documento ENCERRADO que referencia a carteirinha também bloqueia (a FK da autorização é em cascata)', () => {
    expect(evaluateCardMinimization({ ...clean, retainedAuthorizations: 1 }).bloqueios).toEqual([
      'autorizacao_retida',
    ]);
    expect(evaluateCardMinimization({ ...clean, retainedCoverages: 2 }).bloqueios).toEqual([
      'cobertura_historica',
    ]);
    expect(evaluateCardMinimization({ ...clean, retainedSadtRequests: 1 }).bloqueios).toEqual([
      'solicitacao_retida',
    ]);
    expect(
      evaluateCardMinimization({
        ...clean,
        retainedAuthorizations: 0,
        retainedCoverages: 0,
        retainedSadtRequests: 0,
      }).elegivel,
    ).toBe(true);
  });

  it('portão sem carteirinha: aprovação com quem e referência, e a chave ligada', () => {
    expect(() =>
      assertCardMinimizationExecutionGate({
        approval: { approvedBy: ' ', reference: 'T' },
        executionEnabled: true,
      }),
    ).toThrow(/aprovação humana/u);
    expect(() =>
      assertCardMinimizationExecutionGate({
        approval: { approvedBy: 'gestão', reference: 'T' },
        executionEnabled: false,
      }),
    ).toThrow(CardMinimizationBlocked);
  });

  it('chave por ambiente: fora da Production só a flag; na Production só com a janela do dia (UTC)', () => {
    const now = new Date('2026-11-29T23:30:00Z');
    const base = { vercelEnv: undefined, productionWindow: undefined, now };
    expect(cardMinimizationExecutionEnabled({ ...base, flag: undefined })).toEqual({
      enabled: false,
      reason: 'flag_desligada',
    });
    expect(cardMinimizationExecutionEnabled({ ...base, flag: ' TRUE ' }).enabled).toBe(true);
    expect(
      cardMinimizationExecutionEnabled({ ...base, flag: 'true', vercelEnv: 'preview' }).enabled,
    ).toBe(true);
    const prod = { flag: 'true', vercelEnv: 'production', now };
    expect(cardMinimizationExecutionEnabled({ ...prod, productionWindow: undefined }).reason).toBe(
      'production_sem_janela_do_dia',
    );
    expect(
      cardMinimizationExecutionEnabled({ ...prod, productionWindow: 'janela-2026-11-28' }).enabled,
    ).toBe(false);
    expect(
      cardMinimizationExecutionEnabled({ ...prod, productionWindow: 'janela-2026-11-29' }).enabled,
    ).toBe(true);
    expect(
      cardMinimizationExecutionEnabled({
        ...prod,
        productionWindow: 'janela-2026-11-29',
        now: new Date('2026-11-30T00:00:01Z'),
      }).enabled,
    ).toBe(false);
    expect(
      cardMinimizationExecutionEnabled({
        ...prod,
        flag: 'false',
        productionWindow: 'janela-2026-11-29',
      }).enabled,
    ).toBe(false);
  });
});
