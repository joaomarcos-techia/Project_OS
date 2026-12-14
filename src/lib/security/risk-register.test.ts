/**
 * Fase 3, item 4 — o registro de risco é gate, não anexo.
 *
 * Dois níveis: as regras (com datas injetadas, sem depender do relógio do CI) e
 * o registro real do repositório, que precisa passar por elas hoje.
 */
import fs from 'node:fs';
import path from 'node:path';

import { format } from 'prettier';
import { describe, expect, it } from 'vitest';

import {
  auditRiskRegister,
  CLOSED_RISKS,
  renderRiskRegister,
  RISK_REGISTER,
  type RiskEntry,
} from '../../../scripts/security/risk-register';

const BASE: RiskEntry = {
  id: 'exemplo',
  peso: 5,
  risco: 'Risco sintético usado só por este teste.',
  status: 'pendente',
  dono: 'pendente do humano',
  registradoEm: '2026-09-10',
  revisarEm: '2026-12-09',
  evidencia: 'comando local',
};

const HOJE = '2026-09-10';

describe('regras do registro de risco', () => {
  it('aceita a linha bem formada', () => {
    expect(auditRiskRegister([BASE], HOJE)).toEqual([]);
  });

  it('recusa pendência sem data de revisão', () => {
    const { revisarEm: _omitido, ...semData } = BASE;
    expect(auditRiskRegister([semData as RiskEntry], HOJE)).toMatchObject([
      { id: 'exemplo', problema: expect.stringContaining('revisarEm') },
    ]);
  });

  it('recusa revisão vencida em vez de deixar a pendência dormir', () => {
    expect(auditRiskRegister([{ ...BASE, revisarEm: '2026-09-09' }], HOJE)).toMatchObject([
      { problema: expect.stringContaining('venceu') },
    ]);
  });

  // `exactOptionalPropertyTypes`: um aceite não carrega `revisarEm`, então a
  // chave é removida em vez de recebida como undefined.
  const { revisarEm: _semRevisao, ...SEM_REVISAO } = BASE;

  it('recusa aceite sem prazo — o ponto inteiro do registro', () => {
    const aceiteSemPrazo: RiskEntry = {
      ...SEM_REVISAO,
      status: 'aceito',
      dono: 'Fulano da Silva',
    };
    expect(auditRiskRegister([aceiteSemPrazo], HOJE)).toMatchObject([
      { problema: expect.stringContaining('validoAte') },
    ]);
  });

  it('recusa aceite vencido e aceite anônimo', () => {
    const vencido: RiskEntry = {
      ...SEM_REVISAO,
      status: 'aceito',
      dono: 'Fulano da Silva',
      validoAte: '2026-09-09',
    };
    expect(auditRiskRegister([vencido], HOJE)).toMatchObject([
      { problema: expect.stringContaining('venceu') },
    ]);

    const anonimo: RiskEntry = { ...vencido, dono: 'pendente do humano', validoAte: '2027-01-01' };
    expect(auditRiskRegister([anonimo], HOJE)).toMatchObject([
      { problema: expect.stringContaining('dono') },
    ]);
  });

  it('recusa linha sem evidência e id duplicado', () => {
    expect(auditRiskRegister([{ ...BASE, evidencia: '  ' }], HOJE)).toMatchObject([
      { problema: expect.stringContaining('evidência') },
    ]);
    expect(auditRiskRegister([BASE, { ...BASE }], HOJE)).toMatchObject([
      { problema: 'id duplicado no registro' },
    ]);
  });
});

describe('registro real do repositório', () => {
  it('passa nas regras na data de hoje', () => {
    expect(auditRiskRegister(RISK_REGISTER)).toEqual([]);
  });

  it('não declara nenhum risco como aceito sem que um humano tenha assinado', () => {
    // Enquanto isto for verdade, nenhum texto do relatório pode dizer "aceito".
    const aceitos = RISK_REGISTER.filter((entry) => entry.status === 'aceito');
    expect(aceitos.map((entry) => `${entry.id} (${entry.dono}, até ${entry.validoAte})`)).toEqual(
      [],
    );
  });

  it('docs/security/riscos.md não diverge da fonte', async () => {
    // O documento é gerado. Editar a prosa em disco sem mexer no registro faria
    // a versão que o humano lê discordar da que o gate aplica.
    const document = await format(renderRiskRegister(), { parser: 'markdown' });
    const onDisk = fs
      .readFileSync(path.join(process.cwd(), 'docs/security/riscos.md'), 'utf8')
      .replaceAll('\r\n', '\n');
    expect(onDisk, 'rode: pnpm exec tsx scripts/security/risk-doc.ts').toBe(document);
  });

  it('cobre os itens que o trabalho local não fechou', () => {
    // Se um destes sair do registro sem virar código, o risco some do radar.
    for (const id of [
      'webhook-replay-persistido',
      'idor-http-dois-usuarios',
      'ia-gemini-adversarial',
      'csrf-sessao-valida',
      'csp-nonce-inline-script',
    ]) {
      expect(
        RISK_REGISTER.some((entry) => entry.id === id),
        `${id} sumiu do registro de risco`,
      ).toBe(true);
    }
    expect(RISK_REGISTER.some((entry) => entry.id === 'supabase-session-browser-readable')).toBe(
      false,
    );
  });
});

describe('reabertura de 2026-12-10', () => {
  const prazos = {
    '2026-12-15': [
      'csrf-sessao-valida',
      'idor-http-dois-usuarios',
      'runtime-role-sem-bypassrls',
      'webhook-replay-persistido',
    ],
    '2026-12-16': [
      'ci-supply-chain',
      'csp-nonce-inline-script',
      'deployment-protection-vercel',
      'inventario-acesso-rotacao',
    ],
    '2026-12-17': [
      'dmarc-inerte',
      'lgpd-registro-tratamento',
      'mfa-contas-operacionais',
      'sentry-regiao-retencao',
      'spf-apex-ausente',
    ],
    '2026-12-18': ['auditoria-sem-hash-chain', 'ia-gemini-adversarial', 'ia-teto-custo-corrida'],
  };
  const reabertos = Object.values(prazos).flat().sort();

  it('concilia os 17 itens vencidos: 16 ativos e 1 no histórico', () => {
    expect(RISK_REGISTER.map((entry) => entry.id).sort()).toEqual(reabertos);
    expect(CLOSED_RISKS.map((entry) => entry.id)).toEqual(['trilha-plataforma-alteravel']);
    for (const entry of RISK_REGISTER) {
      expect(entry.revisadoEm, entry.id).toBe('2026-12-13');
      const prazo = Object.entries(prazos).find(([, ids]) => ids.includes(entry.id));
      expect(prazo, entry.id).toBeDefined();
      expect(entry.revisarEm, entry.id).toBe(prazo?.[0]);
      expect(entry.status, entry.id).toBe('pendente');
      expect(entry.dono, entry.id).not.toContain('pendente');
    }
  });

  it('só encerra com prova que existe no repositório', () => {
    // Sem o histórico, o teste reprova por asserção (o controle do CI exige esse tipo de falha).
    expect(CLOSED_RISKS, 'histórico de encerrados ausente').toBeDefined();
    for (const entry of CLOSED_RISKS) {
      expect(entry.evidencia.length, entry.id).toBeGreaterThan(0);
      for (const file of entry.evidencia) {
        expect(fs.existsSync(path.join(process.cwd(), file)), file).toBe(true);
      }
    }
  });

  it('volta a reprovar no dia seguinte a cada prazo', () => {
    const vencidos = (hoje: string) =>
      auditRiskRegister(RISK_REGISTER, hoje)
        .map((item) => item.id)
        .sort();
    expect(vencidos('2026-12-13')).toEqual([]);
    expect(vencidos('2026-12-14')).toEqual([]);
    const esperados: string[] = [];
    for (const [prazo, ids] of Object.entries(prazos)) {
      expect(vencidos(prazo), prazo).toEqual(esperados);
      esperados.push(...ids);
      esperados.sort();
      const seguinte = new Date(prazo);
      seguinte.setUTCDate(seguinte.getUTCDate() + 1);
      expect(vencidos(seguinte.toISOString().slice(0, 10)), prazo).toEqual(esperados);
    }
  });
});
