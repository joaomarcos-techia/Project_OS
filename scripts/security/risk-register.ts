/**
 * Registro de risco do endurecimento local (Fase 3, item 4).
 *
 * Existe por um motivo só: aceite sem prazo vira política do sistema por dez
 * anos. Toda linha aqui é um risco que o trabalho local NÃO fechou. O gate
 * (`src/lib/security/risk-register.test.ts`) recusa entrada sem prazo e recusa
 * prazo vencido — CI vermelho é o lembrete que ninguém desliga por engano.
 *
 * `status` é literal:
 *   - 'pendente': ninguém aceitou nada. Precisa de `revisarEm`. Vencido = o
 *     humano tem de reabrir o item, não renovar a data sem olhar.
 *   - 'aceito': alguém com nome assumiu o risco. Precisa de `dono` real (nunca
 *     'pendente do humano') e de `validoAte`. Vencido = o aceite acabou.
 *
 * Não preencher aceite em nome de ninguém. Enquanto a linha diz 'pendente', o
 * relatório não pode dizer que o risco foi aceito.
 *
 * O repositório é público: aqui ficam só id, situação, datas e equipe. Diagnóstico,
 * situação por ambiente e prova ficam no acervo privado da equipe, nunca neste arquivo.
 */
export interface RiskEntry {
  id: string;
  /** Peso do item no pedido de auditoria, para ordenar a fila do humano. */
  peso: number;
  risco: string;
  status: 'pendente' | 'aceito';
  /** Quem responde. Em 'pendente' é quem acompanha a prova, e não um aceite do risco. */
  dono: string;
  /** ISO (YYYY-MM-DD) de quando a linha foi escrita. */
  registradoEm: string;
  /** ISO da última reabertura, com residual e evidência revistos. */
  revisadoEm?: string;
  /** ISO. Obrigatório em 'pendente': data de reabrir o assunto. */
  revisarEm?: string;
  /** ISO. Obrigatório em 'aceito': data em que o aceite morre. */
  validoAte?: string;
  /** Comando/arquivo que fecha o item, ou o console em que ele vive. */
  evidencia: string;
}

export interface ClosedRiskEntry {
  id: string;
  peso: number;
  risco: string;
  registradoEm: string;
  prazoOriginal: string;
  encerradoEm: string;
  fundamento: string;
  /** Arquivos do repositório que provam o fechamento. */
  evidencia: string[];
}

/** Revisão técnica que reabriu os itens vencidos em 2026-12-09. */
const REVISADO_EM = '2026-12-10';
const REGISTRADO_EM = '2026-09-10';
const DETALHE_PRIVADO = 'Em acompanhamento. Detalhe no acervo privado da equipe.';
const PROVA_PRIVADA = 'Critério e prova no acervo privado da equipe.';
const ENCERRADO_RISCO = 'Item encerrado. Detalhe no acervo privado da equipe.';
const ENCERRADO_FUNDAMENTO = 'Critério de fechamento cumprido, sem aceite de risco.';

export const RISK_REGISTER: RiskEntry[] = [
  {
    id: 'webhook-replay-persistido',
    peso: 9.5,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Engenharia e QA',
    registradoEm: REGISTRADO_EM,
    revisadoEm: '2026-12-12',
    revisarEm: '2026-12-13',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'idor-http-dois-usuarios',
    peso: 8,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'QA',
    registradoEm: REGISTRADO_EM,
    revisadoEm: '2026-12-12',
    revisarEm: '2026-12-13',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'ia-gemini-adversarial',
    peso: 9,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'QA e coordenação',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'csrf-sessao-valida',
    peso: 7,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'QA',
    registradoEm: REGISTRADO_EM,
    revisadoEm: '2026-12-12',
    revisarEm: '2026-12-13',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'inventario-acesso-rotacao',
    peso: 6.5,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Coordenação',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'sentry-regiao-retencao',
    peso: 6,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Administração',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'lgpd-registro-tratamento',
    peso: 5,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Coordenação e arquitetura',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'csp-nonce-inline-script',
    peso: 3,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Engenharia e QA',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'ia-teto-custo-corrida',
    peso: 2,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Engenharia e produto',
    registradoEm: REGISTRADO_EM,
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'runtime-role-sem-bypassrls',
    peso: 8,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Arquitetura',
    registradoEm: '2026-09-11',
    revisadoEm: '2026-12-12',
    revisarEm: '2026-12-13',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'auditoria-sem-hash-chain',
    peso: 6,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Arquitetura e coordenação',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'ci-supply-chain',
    peso: 6,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Engenharia e arquitetura',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'deployment-protection-vercel',
    peso: 6,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Administração e arquitetura',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'dmarc-inerte',
    peso: 3,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Administração e produto',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'spf-apex-ausente',
    peso: 2,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Administração',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
  {
    id: 'mfa-contas-operacionais',
    peso: 2,
    risco: DETALHE_PRIVADO,
    status: 'pendente',
    dono: 'Coordenação',
    registradoEm: '2026-09-11',
    revisadoEm: REVISADO_EM,
    revisarEm: '2026-12-14',
    evidencia: PROVA_PRIVADA,
  },
];

/**
 * Itens encerrados. Saem da lista ativa, mas não somem: guardam a origem e a prova.
 * Encerrar não é aceitar o risco; só entra aqui o que teve o critério de fechamento cumprido.
 */
export const CLOSED_RISKS: ClosedRiskEntry[] = [
  {
    id: 'trilha-plataforma-alteravel',
    peso: 7,
    risco: ENCERRADO_RISCO,
    registradoEm: '2026-11-16',
    prazoOriginal: '2026-12-09',
    encerradoEm: '2026-12-10',
    fundamento: ENCERRADO_FUNDAMENTO,
    evidencia: [
      'evidence/local-2026-12-01/release-tiss/05-prepost-post.json',
      'evidence/local-2026-12-01/pos-release/01-banco-estabilidade.json',
    ],
  },
];

export interface RiskViolation {
  id: string;
  problema: string;
}

/**
 * Aplica as regras do registro. `hoje` é injetável para que o teste prove o
 * vencimento sem depender do relógio da máquina que roda o CI.
 */
export function auditRiskRegister(
  entries: readonly RiskEntry[] = RISK_REGISTER,
  hoje: string = new Date().toISOString().slice(0, 10),
): RiskViolation[] {
  const violations: RiskViolation[] = [];
  const seen = new Set<string>();
  const isDate = (value: string | undefined): value is string =>
    !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

  for (const entry of entries) {
    const add = (problema: string) => violations.push({ id: entry.id, problema });
    if (seen.has(entry.id)) add('id duplicado no registro');
    seen.add(entry.id);
    if (!entry.risco.trim()) add('risco sem descrição');
    if (!entry.evidencia.trim()) add('sem evidência: comando, arquivo ou console que fecha o item');
    if (!isDate(entry.registradoEm)) add('registradoEm ausente ou fora de YYYY-MM-DD');

    if (entry.status === 'aceito') {
      if (!entry.dono.trim() || entry.dono.includes('pendente')) {
        add("status 'aceito' exige dono com nome — aceite anônimo não é aceite");
      }
      if (!isDate(entry.validoAte)) add("status 'aceito' exige validoAte (YYYY-MM-DD)");
      else if (entry.validoAte < hoje) add(`aceite venceu em ${entry.validoAte}`);
      if (entry.revisarEm) add("status 'aceito' usa validoAte, não revisarEm");
    } else {
      if (!isDate(entry.revisarEm)) add("status 'pendente' exige revisarEm (YYYY-MM-DD)");
      else if (entry.revisarEm < hoje) {
        add(`revisão venceu em ${entry.revisarEm}: reabra o item em vez de adiar a data`);
      }
      if (entry.validoAte) add("status 'pendente' não tem aceite para expirar");
    }
  }
  return violations;
}

/**
 * Render markdown do registro. O documento é gerado, nunca editado à mão: o
 * teste compara o arquivo em disco com esta saída, então prosa divergente
 * reprova em vez de virar a versão "de verdade".
 */
export function renderRiskRegister(
  entries: readonly RiskEntry[] = RISK_REGISTER,
  closed: readonly ClosedRiskEntry[] = CLOSED_RISKS,
): string {
  const ordered = [...entries].sort((a, b) => b.peso - a.peso || a.id.localeCompare(b.id));
  return [
    '# Registro de risco — endurecimento local',
    '',
    'Gerado por `pnpm exec tsx scripts/security/risk-doc.ts`. Fonte: `scripts/security/risk-register.ts`.',
    '',
    'Cada linha é um risco que o trabalho local NÃO fechou. `pendente` significa que ninguém aceitou nada: a data é de reabrir o assunto, não de aprovação. Um aceite de verdade exige `status: aceito`, dono com nome e `validoAte` — e vence sozinho, por design.',
    '',
    'Versão pública: situação, datas e equipe responsável. O diagnóstico e a prova de cada item ficam no acervo privado da equipe.',
    '',
    '| Peso | Id | Status | Dono | Registrado | Revisado | Prazo | Risco | Evidência / como fechar |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...ordered.map((entry) => {
      const prazo =
        entry.status === 'aceito'
          ? `aceite até ${entry.validoAte ?? '—'}`
          : `revisar em ${entry.revisarEm ?? '—'}`;
      return `| ${entry.peso} | \`${entry.id}\` | ${entry.status} | ${entry.dono} | ${entry.registradoEm} | ${entry.revisadoEm ?? '—'} | ${prazo} | ${entry.risco} | ${entry.evidencia} |`;
    }),
    '',
    '## Encerrados',
    '',
    '| Id | Registrado | Prazo original | Encerrado | Risco original | Fundamento | Prova |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...closed.map(
      (entry) =>
        `| \`${entry.id}\` | ${entry.registradoEm} | ${entry.prazoOriginal} | ${entry.encerradoEm} | ${entry.risco} | ${entry.fundamento} | ${entry.evidencia.join(', ')} |`,
    ),
    '',
  ].join('\n');
}
