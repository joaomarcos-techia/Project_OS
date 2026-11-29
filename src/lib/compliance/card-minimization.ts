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
 *  7. nenhum documento ENCERRADO a referencia: autorização negada, vencida ou cancelada (a FK é `ON DELETE CASCADE`:
 *     apagar a carteirinha apagaria a autorização, que é documento retido), cobertura cancelada ou solicitação SP/SADT
 *     encerrada (a FK recusa e o histórico fica);
 *  8. a execução tem trilha e recuperação: aprovação humana registrada e chave de execução ligada.
 *
 * Execução (decisão 7 do fundador, 29/11/2026: "autorizo a exclusão dos dados de carteirinha elegíveis"): só pelo
 * procedimento do operador (`card-minimization-execute.ts`), com lista nomeada do dry-run, lote máximo, trava por
 * linha, reavaliação dentro da transação e auditoria sem o número. Na Production a chave só liga com a janela do dia
 * (`cardMinimizationExecutionEnabled`): nenhuma purga geral, nenhuma execução automática.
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
  /**
   * Documentos ENCERRADOS que referenciam a carteirinha e ficam retidos: autorizações negadas, vencidas ou canceladas,
   * coberturas canceladas e solicitações SP/SADT encerradas. Opcional (padrão 0) para os chamadores antigos.
   */
  retainedAuthorizations?: number;
  retainedCoverages?: number;
  retainedSadtRequests?: number;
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
  | 'vinculo_prontuario'
  | 'autorizacao_retida'
  | 'cobertura_historica'
  | 'solicitacao_retida';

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
  if ((f.retainedAuthorizations ?? 0) > 0) b.push('autorizacao_retida');
  if ((f.retainedCoverages ?? 0) > 0) b.push('cobertura_historica');
  if ((f.retainedSadtRequests ?? 0) > 0) b.push('solicitacao_retida');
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

export interface CardMinimizationGate {
  approval: { approvedBy: string; reference: string } | null;
  executionEnabled: boolean;
}

/** A parte do portão que não depende da carteirinha: aprovação humana registrada e execução ligada no ambiente. */
export function assertCardMinimizationExecutionGate(opts: CardMinimizationGate): void {
  if (!opts.approval || !opts.approval.approvedBy.trim() || !opts.approval.reference.trim()) {
    throw new CardMinimizationBlocked(
      'falta a aprovação humana registrada (quem aprovou e a referência do termo)',
    );
  }
  if (!opts.executionEnabled) {
    throw new CardMinimizationBlocked(
      'execução desligada neste ambiente (na Production só com a janela controlada do dia)',
    );
  }
}

/** Portão de cada exclusão: elegível, aprovação humana registrada e execução explicitamente ligada. */
export function assertCardMinimizationAllowed(
  decision: CardMinimizationDecision,
  opts: CardMinimizationGate,
): void {
  if (!decision.elegivel)
    throw new CardMinimizationBlocked(`não elegível (${decision.bloqueios.join(', ')})`);
  assertCardMinimizationExecutionGate(opts);
}

/**
 * Chave de execução por ambiente. Fora da Production: só com `flag` = "true" (testes e DEV com dado sintético). Na
 * Production: além da flag, a JANELA CONTROLADA do dia (`janela-AAAA-MM-DD`, data UTC de hoje), combinada com escopo,
 * backup e conferência dos elegíveis; a janela vence sozinha à meia-noite UTC. Sem variável, desligada.
 */
export function cardMinimizationExecutionEnabled(input: {
  flag: string | undefined;
  vercelEnv: string | undefined;
  productionWindow: string | undefined;
  now: Date;
}): { enabled: boolean; reason: 'ok' | 'flag_desligada' | 'production_sem_janela_do_dia' } {
  if (input.flag?.trim().toLowerCase() !== 'true')
    return { enabled: false, reason: 'flag_desligada' };
  if (input.vercelEnv === 'production') {
    const today = input.now.toISOString().slice(0, 10);
    if (input.productionWindow?.trim() !== `janela-${today}`)
      return { enabled: false, reason: 'production_sem_janela_do_dia' };
  }
  return { enabled: true, reason: 'ok' };
}
