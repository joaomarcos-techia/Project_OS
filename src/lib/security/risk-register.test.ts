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
  const REABERTOS = [
    'auditoria-sem-hash-chain',
    'ci-supply-chain',
    'csp-nonce-inline-script',
    'csrf-sessao-valida',
    'deployment-protection-vercel',
    'dmarc-inerte',
    'ia-gemini-adversarial',
    'ia-teto-custo-corrida',
    'idor-http-dois-usuarios',
    'inventario-acesso-rotacao',
    'lgpd-registro-tratamento',
    'mfa-contas-operacionais',
    'runtime-role-sem-bypassrls',
    'sentry-regiao-retencao',
    'spf-apex-ausente',
    'webhook-replay-persistido',
  ];

  // Revisão técnica de 12/12/2026 (UTC): só renovou a data. Os quatro seguem pendentes, sem aceite.
  const REVISADOS_EM_1212 = [
    'csrf-sessao-valida',
    'idor-http-dois-usuarios',
    'runtime-role-sem-bypassrls',
    'webhook-replay-persistido',
  ];

  it('concilia os 17 itens vencidos: 16 ativos e 1 no histórico', () => {
    expect(RISK_REGISTER.map((entry) => entry.id).sort()).toEqual(REABERTOS);
    expect(CLOSED_RISKS.map((entry) => entry.id)).toEqual(['trilha-plataforma-alteravel']);
    // A revisão de 12/12 renovou só estes quatro; os outros 12 seguem na revisão de 10/12.
    // A data de cada item é exata: nenhum item muda de revisão sem aparecer aqui.
    for (const entry of RISK_REGISTER) {
      const renovado = REVISADOS_EM_1212.includes(entry.id);
      expect(entry.revisadoEm, entry.id).toBe(renovado ? '2026-12-12' : '2026-12-10');
      expect(entry.revisarEm, entry.id).toBe(renovado ? '2026-12-13' : '2026-12-14');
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
    const vencidos = (hoje: string) => auditRiskRegister(RISK_REGISTER, hoje).length;
    // Revisão de 12/12: os quatro itens renovados vencem em 14/12 (prazo 13/12); os outros 12, em 15/12 (prazo 14/12).
    expect(vencidos('2026-12-11')).toBe(0);
    expect(vencidos('2026-12-12')).toBe(0);
    expect(vencidos('2026-12-13')).toBe(0);
    expect(vencidos('2026-12-14')).toBe(4);
    expect(vencidos('2026-12-15')).toBe(16);
    const vencidosEm14 = auditRiskRegister(RISK_REGISTER, '2026-12-14').map((item) => item.id);
    expect([...vencidosEm14].sort()).toEqual(REVISADOS_EM_1212);
  });
});
