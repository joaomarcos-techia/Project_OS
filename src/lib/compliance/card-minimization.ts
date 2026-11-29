/**
 * Minimização da carteirinha (B6, decisão 1 do fundador, 29/11/2026): o número da carteirinha de um paciente já
 * anonimizado, que nenhum documento precisa mais, deixa de ter finalidade (LGPD, art. 6º, III e art. 16). Este módulo
 * decide a ELEGIBILIDADE e produz o dry-run; não apaga nada.
 *
 * Elegível só quando TODAS as condições valem:
 *  1. o paciente está legitimamente anonimizado (`patients.anonymized_at`);
 *  2. nenhuma guia referencia a carteirinha;
 *  3. nenhuma autorização pendente ou em uso a referencia;
 *  4. nenhuma cobrança pendente (coparticipação aberta, cobertura de atendimento ativa, solicitação SP/SADT aberta);
 *  5. nenhum recurso, litígio, fiscalização ou bloqueio contratual ou legal ativo;
 *  6. nenhum vínculo com prontuário que exija preservação;
 *  7. a execução (futura) tem trilha e recuperação: aprovação humana registrada e chave de execução ligada.
 *
 * Neste ciclo a execução fica DESLIGADA em qualquer ambiente com dado real (ordem de 29/11/2026: "não executar
 * exclusão irreversível de dados reais em Production"). Não existe rotina que apague; a trava abaixo é o portão
 * pelo qual a primeira terá de passar.
 */

export interface CardMinimizationFacts {
  membershipId: string;
  patientId: string;
  patientAnonymized: boolean;
  guides: number;
  /** Autorizações em rascunho, pedidas, aguardando a operadora ou autorizadas (ainda utilizáveis). */
  openAuthorizations: number;
  /** Coberturas de atendimento não canceladas. */
  activeCoverages: number;
  /** Coparticipações não encerradas (não pagas, estornadas, dispensadas ou canceladas). */
  openCopayments: number;
  /** Solicitações SP/SADT não encerradas. */
  openSadtRequests: number;
  /** Bloqueios ativos que alcançam o paciente ou a carteirinha (litígio, obrigação legal, fiscalização, contrato). */
  holds: number;
  /** A carteirinha aparece em documento do prontuário que exige preservação. */
  medicalRecordLink: boolean;
}

export type CardMinimizationBlocker =
  | 'paciente_nao_anonimizado'
  | 'referenciada_por_guia'
  | 'autorizacao_pendente'
  | 'cobertura_ativa'
  | 'cobranca_pendente'
  | 'solicitacao_aberta'
  | 'bloqueio_ativo'
  | 'vinculo_prontuario';

export interface CardMinimizationDecision {
  membershipId: string;
  patientId: string;
  elegivel: boolean;
  bloqueios: CardMinimizationBlocker[];
}

export function evaluateCardMinimization(f: CardMinimizationFacts): CardMinimizationDecision {
  const b: CardMinimizationBlocker[] = [];
  if (!f.patientAnonymized) b.push('paciente_nao_anonimizado');
  if (f.guides > 0) b.push('referenciada_por_guia');
  if (f.openAuthorizations > 0) b.push('autorizacao_pendente');
  if (f.activeCoverages > 0) b.push('cobertura_ativa');
  if (f.openCopayments > 0) b.push('cobranca_pendente');
  if (f.openSadtRequests > 0) b.push('solicitacao_aberta');
  if (f.holds > 0) b.push('bloqueio_ativo');
  if (f.medicalRecordLink) b.push('vinculo_prontuario');
  return {
    membershipId: f.membershipId,
    patientId: f.patientId,
    elegivel: b.length === 0,
    bloqueios: b,
  };
}

export interface CardMinimizationDryRun {
  geradoEm: string;
  avaliadas: number;
  elegiveis: string[];
  bloqueadas: Array<{ membershipId: string; bloqueios: CardMinimizationBlocker[] }>;
  /** Sempre `false`: o dry-run não apaga, não anonimiza e não marca nada. */
  executado: false;
}

export function cardMinimizationDryRun(
  facts: readonly CardMinimizationFacts[],
  now: Date,
): CardMinimizationDryRun {
  const decisions = facts.map(evaluateCardMinimization);
  return {
    geradoEm: now.toISOString(),
    avaliadas: decisions.length,
    elegiveis: decisions.filter((d) => d.elegivel).map((d) => d.membershipId),
    bloqueadas: decisions
      .filter((d) => !d.elegivel)
      .map((d) => ({ membershipId: d.membershipId, bloqueios: d.bloqueios })),
    executado: false,
  };
}

export class CardMinimizationBlocked extends Error {
  constructor(readonly reason: string) {
    super(`minimização da carteirinha bloqueada: ${reason}`);
    this.name = 'CardMinimizationBlocked';
  }
}

/**
 * Portão de qualquer execução futura: elegível, aprovação humana registrada e execução explicitamente ligada para o
 * ambiente. A chave de execução não existe em nenhum ambiente com dado real neste ciclo.
 */
export function assertCardMinimizationAllowed(
  decision: CardMinimizationDecision,
  opts: { approval: { approvedBy: string; reference: string } | null; executionEnabled: boolean },
): void {
  if (!decision.elegivel)
    throw new CardMinimizationBlocked(`não elegível (${decision.bloqueios.join(', ')})`);
  if (!opts.approval || !opts.approval.approvedBy.trim() || !opts.approval.reference.trim()) {
    throw new CardMinimizationBlocked(
      'falta a aprovação humana registrada (quem aprovou e a referência do termo)',
    );
  }
  if (!opts.executionEnabled) {
    throw new CardMinimizationBlocked(
      'execução desligada neste ambiente (ordem de 29/11/2026: nenhuma exclusão irreversível de dado real)',
    );
  }
}
