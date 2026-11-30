import { describe, expect, it } from 'vitest';

import { RetentionDisposalBlocked } from './retention-catalog';
import {
  assertDisposalAllowedUnderPolicy,
  COBRANCA_REFERENCIA_INICIAL,
  DOCUMENT_CLASSES,
  evaluateDocumentRetention,
  RetentionPolicyBlocked,
  retentionDryRun,
  type RetentionHold,
} from './retention-policy';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const TERMO = { aprovadoPor: 'gestora', referencia: 'T-2040-01' };

describe('política de retenção por classe documental (B6)', () => {
  it('cobre as nove classes pedidas, cada uma ligada a uma categoria do catálogo', () => {
    expect(Object.keys(DOCUMENT_CLASSES).sort()).toEqual(
      [
        'autorizacao',
        'comprovante_financeiro',
        'demonstrativo',
        'glosa',
        'guia',
        'lote',
        'prontuario',
        'recurso',
        'registro_acesso',
      ].sort(),
    );
  });

  it('cobrança: cinco anos do exercício seguinte ao último evento (referência inicial), certeza "interpretação"', () => {
    const ev = evaluateDocumentRetention(
      { ref: 'g1', classe: 'guia', ultimoEvento: d('2026-11-10') },
      { now: d('2031-12-31') },
    );
    expect(ev).toMatchObject({
      status: 'dentro_do_prazo',
      elegivelEm: '2032-01-01T00:00:00.000Z',
      certeza: 'interpretacao',
    });
    expect(ev.prazo).toMatchObject({ anos: COBRANCA_REFERENCIA_INICIAL.anos, fonte: 'catalogo' });
    expect(ev.fundamentos.length).toBeGreaterThan(0);
    expect(
      evaluateDocumentRetention(
        { ref: 'g1', classe: 'guia', ultimoEvento: d('2026-11-10') },
        { now: d('2032-01-02') },
      ).status,
    ).toBe('revisao_humana');
  });

  it('prontuário: 20 anos do último registro; vencido vai à revisão humana, nunca ao descarte direto', () => {
    const ev = evaluateDocumentRetention(
      { ref: 'p1', classe: 'prontuario', ultimoEvento: d('2026-05-01') },
      { now: d('2046-05-02') },
    );
    expect(ev).toMatchObject({
      status: 'revisao_humana',
      elegivelEm: '2046-05-01T00:00:00.000Z',
      descarteAutorizado: false,
    });
  });

  it('política da clínica e contrato da operadora só ESTENDEM; prazo menor que o mínimo é ignorado', () => {
    const base = {
      ref: 'g2',
      classe: 'guia' as const,
      ultimoEvento: d('2026-03-01'),
      insurerId: 'op-1',
    };
    const longer = evaluateDocumentRetention(base, {
      now: d('2033-01-02'),
      politica: { contratosOperadora: { 'op-1': { anos: 10, referencia: 'cláusula 12.3' } } },
    });
    expect(longer).toMatchObject({
      status: 'dentro_do_prazo',
      elegivelEm: '2037-01-01T00:00:00.000Z',
    });
    expect(longer.prazo).toMatchObject({
      anos: 10,
      fonte: 'contrato_operadora',
      referencia: 'cláusula 12.3',
    });
    const shorter = evaluateDocumentRetention(base, {
      now: d('2029-01-02'),
      politica: { porClasse: { guia: { anos: 1, motivo: 'tentativa de encurtar' } } },
    });
    expect(shorter).toMatchObject({
      status: 'dentro_do_prazo',
      elegivelEm: '2032-01-01T00:00:00.000Z',
    });
    expect(shorter.prazo.fonte).toBe('catalogo');
    // Contrato de operadora não alcança prontuário nem registro de acesso.
    const pront = evaluateDocumentRetention(
      { ref: 'p2', classe: 'prontuario', ultimoEvento: d('2026-01-01'), insurerId: 'op-1' },
      {
        now: d('2047-01-01'),
        politica: { contratosOperadora: { 'op-1': { anos: 40, referencia: 'x' } } },
      },
    );
    expect(pront.prazo.fonte).toBe('catalogo');
  });

  it('bloqueio ativo (litígio, obrigação legal, fiscalização, contrato) suspende; bloqueio encerrado ou de outro alcance não', () => {
    const doc = {
      ref: 'g3',
      classe: 'guia' as const,
      ultimoEvento: d('2015-01-01'),
      insurerId: 'op-1',
      patientId: 'pac-1',
    };
    const holds: RetentionHold[] = [
      {
        tipo: 'litigio',
        referencia: 'proc. 1',
        desde: d('2030-01-01'),
        ate: null,
        alcance: { patientId: 'pac-1' },
      },
      {
        tipo: 'fiscalizacao',
        referencia: 'fisc. 2',
        desde: d('2030-01-01'),
        ate: d('2031-01-01'),
        alcance: { classe: 'guia' },
      },
      {
        tipo: 'contrato',
        referencia: 'op-2',
        desde: d('2030-01-01'),
        ate: null,
        alcance: { insurerId: 'op-2' },
      },
    ];
    const ev = evaluateDocumentRetention(doc, { now: d('2035-01-01'), bloqueios: holds });
    expect(ev.status).toBe('suspenso_por_bloqueio');
    expect(ev.bloqueios).toEqual([{ tipo: 'litigio', referencia: 'proc. 1' }]);
    expect(
      evaluateDocumentRetention(
        { ...doc, patientId: 'pac-2' },
        { now: d('2035-01-01'), bloqueios: holds },
      ).status,
    ).toBe('revisao_humana');
  });

  it('dry-run: conta por status e NUNCA executa', () => {
    const r = retentionDryRun(
      [
        { ref: 'a', classe: 'guia', ultimoEvento: d('2026-01-01') },
        { ref: 'b', classe: 'guia', ultimoEvento: d('2010-01-01') },
        { ref: 'c', classe: 'prontuario', ultimoEvento: d('2026-01-01') },
        { ref: 'd', classe: 'recurso', ultimoEvento: d('2010-01-01'), patientId: 'x' },
      ],
      {
        now: d('2027-06-01'),
        bloqueios: [
          {
            tipo: 'obrigacao_legal',
            referencia: 'ofício',
            desde: d('2027-01-01'),
            ate: null,
            alcance: { patientId: 'x' },
          },
        ],
      },
    );
    expect(r.executado).toBe(false);
    expect(r.porStatus).toEqual({
      dentro_do_prazo: 2,
      revisao_humana: 1,
      suspenso_por_bloqueio: 1,
      sem_prazo_definido: 0,
    });
    expect(r.itens.every((i) => i.descarteAutorizado === false)).toBe(true);
  });

  it('trava: cobrança segue recusada mesmo vencida e com termo (fundamento por interpretação, sem revisão jurídica)', () => {
    expect(() =>
      assertDisposalAllowedUnderPolicy(
        { ref: 'g4', classe: 'guia', ultimoEvento: d('2010-01-01') },
        { now: d('2040-01-01'), termo: TERMO },
      ),
    ).toThrow(RetentionDisposalBlocked);
  });

  it('trava: prontuário vencido com termo passa a trava do catálogo, mas o contrato/política maior e o bloqueio seguram', () => {
    const doc = {
      ref: 'p3',
      classe: 'prontuario' as const,
      ultimoEvento: d('2000-01-01'),
      patientId: 'pac-9',
    };
    expect(() =>
      assertDisposalAllowedUnderPolicy(doc, { now: d('2040-01-02'), termo: TERMO }),
    ).not.toThrow();
    expect(() =>
      assertDisposalAllowedUnderPolicy(doc, {
        now: d('2040-01-02'),
        termo: TERMO,
        politica: { porClasse: { prontuario: { anos: 50, motivo: 'pesquisa clínica' } } },
      }),
    ).toThrow(RetentionPolicyBlocked);
    expect(() =>
      assertDisposalAllowedUnderPolicy(doc, {
        now: d('2040-01-02'),
        termo: TERMO,
        bloqueios: [
          {
            tipo: 'litigio',
            referencia: 'proc. 3',
            desde: d('2039-01-01'),
            ate: null,
            alcance: { ref: 'p3' },
          },
        ],
      }),
    ).toThrow(/bloqueio ativo: litigio/u);
    expect(() =>
      assertDisposalAllowedUnderPolicy(doc, { now: d('2040-01-02'), termo: null }),
    ).toThrow(RetentionDisposalBlocked);
  });
});
