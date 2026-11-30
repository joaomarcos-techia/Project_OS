/**
 * Política de retenção por classe documental (B6, decisão do fundador de 29/11/2026). Camada sobre o catálogo
 * (`retention-catalog.ts`), que continua a fonte única dos prazos mínimos e dos fundamentos. NÃO é parecer jurídico.
 *
 * O que esta camada acrescenta:
 *  - as classes que a operação usa (guia, lote, autorização, demonstrativo, glosa, recurso, prontuário, registro de
 *    acesso, comprovante financeiro), cada uma ligada à sua categoria do catálogo;
 *  - o prazo APLICÁVEL a um documento: o maior entre o mínimo do catálogo, a política da clínica e o contrato da
 *    operadora. Política e contrato só ESTENDEM; nunca encurtam o mínimo;
 *  - bloqueios (litígio, obrigação legal, fiscalização, contrato) que suspendem qualquer revisão enquanto ativos;
 *  - o dry-run de descarte: só classifica e explica; não apaga, não anonimiza, não escreve;
 *  - a trava final (`assertDisposalAllowedUnderPolicy`): a do catálogo (fundamento expresso, prazo cumprido, termo
 *    humano) mais prazo aplicável cumprido e nenhum bloqueio ativo.
 *
 * Decisão de 29/11/2026: cinco anos para documentos de cobrança são REFERÊNCIA INICIAL de política, não prazo legal
 * universal nem autorização de descarte automático. Por isso o catálogo mantém a certeza `interpretacao` nessas
 * categorias e a trava continua recusando o descarte delas até a revisão jurídica. Prontuário: 20 anos do último
 * registro, sem descarte automático ao término. Nenhuma purga automática de documento clínico ou financeiro.
 */
import {
  assertDisposalAllowed,
  categoriaOf,
  eligibleForReviewOn,
  type CategoriaId,
  type Fundamento,
} from './retention-catalog';

/** Classes documentais da operação e a categoria do catálogo que define o mínimo de cada uma. */
export const DOCUMENT_CLASSES = {
  guia: 'guia_tiss',
  lote: 'xml_tiss',
  autorizacao: 'autorizacao',
  demonstrativo: 'demonstrativo',
  glosa: 'demonstrativo',
  recurso: 'recurso_glosa',
  prontuario: 'prontuario',
  registro_acesso: 'registro_acesso',
  comprovante_financeiro: 'comprovante_pagamento',
} as const satisfies Record<string, CategoriaId>;
export type DocumentClass = keyof typeof DOCUMENT_CLASSES;

/** Referência inicial adotada pelo fundador em 29/11/2026 (documentos de cobrança). Não muda a certeza jurídica. */
export const COBRANCA_REFERENCIA_INICIAL = {
  anos: 5,
  adotadaEm: '2026-11-29',
  natureza:
    'referência inicial de política, sujeita à revisão jurídica; não autoriza descarte automático',
} as const;

export interface ClinicRetentionPolicy {
  /** Prazo da clínica por classe, em anos a partir do marco do catálogo. Só vale se for MAIOR que o mínimo. */
  porClasse?: Partial<Record<DocumentClass, { anos: number; motivo: string }>>;
  /** Prazo contratual por operadora (cláusula do contrato), para guias, lotes, autorizações, demonstrativos e recursos. */
  contratosOperadora?: Record<string, { anos: number; referencia: string }>;
}

export type HoldKind = 'litigio' | 'obrigacao_legal' | 'fiscalizacao' | 'contrato';

/** Bloqueio que suspende revisão e descarte enquanto ativo (`ate` nulo = sem data de fim). */
export interface RetentionHold {
  tipo: HoldKind;
  referencia: string;
  desde: Date;
  ate: Date | null;
  /** Alcance: documento específico, classe, operadora ou paciente. Campo ausente = não restringe por ele. */
  alcance: { ref?: string; classe?: DocumentClass; insurerId?: string; patientId?: string };
}

export interface RetentionDocument {
  ref: string;
  classe: DocumentClass;
  /** Último evento relevante (último evento financeiro da guia, último registro do prontuário, emissão...). */
  ultimoEvento: Date;
  insurerId?: string | null;
  patientId?: string | null;
}

export interface RetentionContext {
  now: Date;
  politica?: ClinicRetentionPolicy;
  bloqueios?: readonly RetentionHold[];
}

export type PrazoFonte = 'catalogo' | 'politica_clinica' | 'contrato_operadora';

export interface RetentionEvaluation {
  ref: string;
  classe: DocumentClass;
  categoria: CategoriaId;
  status: 'dentro_do_prazo' | 'suspenso_por_bloqueio' | 'revisao_humana' | 'sem_prazo_definido';
  /** Data a partir da qual o documento pode IR À REVISÃO humana (nunca ao descarte direto). */
  elegivelEm: string | null;
  prazo: { anos: number | null; dias: number | null; fonte: PrazoFonte; referencia: string | null };
  marcoInicial: string;
  contagem: 'do_marco' | 'exercicio_seguinte' | null;
  certeza: 'expressa' | 'interpretacao' | 'pendente';
  fundamentos: readonly Fundamento[];
  bloqueios: Array<{ tipo: HoldKind; referencia: string }>;
  /** Sempre `false`: avaliação e dry-run nunca autorizam descarte. */
  descarteAutorizado: false;
}

const COBRANCA_CLASSES: ReadonlySet<DocumentClass> = new Set([
  'guia',
  'lote',
  'autorizacao',
  'demonstrativo',
  'glosa',
  'recurso',
]);

function addYears(base: Date, anos: number, contagem: 'do_marco' | 'exercicio_seguinte'): Date {
  const start =
    contagem === 'exercicio_seguinte'
      ? new Date(Date.UTC(base.getUTCFullYear() + 1, 0, 1))
      : new Date(base.getTime());
  const out = new Date(start.getTime());
  out.setUTCFullYear(out.getUTCFullYear() + anos);
  return out;
}

function activeHolds(doc: RetentionDocument, ctx: RetentionContext): RetentionHold[] {
  return (ctx.bloqueios ?? []).filter((h) => {
    if (h.desde > ctx.now || (h.ate !== null && h.ate <= ctx.now)) return false;
    const a = h.alcance;
    if (a.ref !== undefined && a.ref !== doc.ref) return false;
    if (a.classe !== undefined && a.classe !== doc.classe) return false;
    if (a.insurerId !== undefined && a.insurerId !== doc.insurerId) return false;
    if (a.patientId !== undefined && a.patientId !== doc.patientId) return false;
    return true;
  });
}

/** Avalia um documento: prazo aplicável, bloqueios ativos e status. Só leitura de regras; não escreve nada. */
export function evaluateDocumentRetention(
  doc: RetentionDocument,
  ctx: RetentionContext,
): RetentionEvaluation {
  const categoria = DOCUMENT_CLASSES[doc.classe];
  const c = categoriaOf(categoria);
  const contagem = c.minimo?.contagem ?? null;
  const minimo = eligibleForReviewOn(c, doc.ultimoEvento);
  let elegivel = minimo;
  let prazo: RetentionEvaluation['prazo'] = {
    anos: c.minimo?.anos ?? null,
    dias: c.minimo?.dias ?? null,
    fonte: 'catalogo',
    referencia: null,
  };
  const candidates: Array<{ anos: number; fonte: PrazoFonte; referencia: string }> = [];
  const pc = ctx.politica?.porClasse?.[doc.classe];
  if (pc) candidates.push({ anos: pc.anos, fonte: 'politica_clinica', referencia: pc.motivo });
  const ct = doc.insurerId ? ctx.politica?.contratosOperadora?.[doc.insurerId] : undefined;
  if (ct && COBRANCA_CLASSES.has(doc.classe)) {
    candidates.push({ anos: ct.anos, fonte: 'contrato_operadora', referencia: ct.referencia });
  }
  for (const cand of candidates) {
    if (!Number.isFinite(cand.anos) || cand.anos <= 0) continue;
    const em = addYears(doc.ultimoEvento, cand.anos, contagem ?? 'do_marco');
    // Política e contrato só ESTENDEM: sem mínimo afirmável, continuam sem prazo (nada vira elegível por política).
    if (minimo && elegivel && em > elegivel) {
      elegivel = em;
      prazo = { anos: cand.anos, dias: null, fonte: cand.fonte, referencia: cand.referencia };
    }
  }
  const holds = activeHolds(doc, ctx);
  const base = {
    ref: doc.ref,
    classe: doc.classe,
    categoria,
    elegivelEm: elegivel ? elegivel.toISOString() : null,
    prazo,
    marcoInicial: c.marcoInicial,
    contagem,
    certeza: c.certeza,
    fundamentos: c.fundamentos,
    bloqueios: holds.map((h) => ({ tipo: h.tipo, referencia: h.referencia })),
    descarteAutorizado: false as const,
  };
  if (holds.length > 0) return { ...base, status: 'suspenso_por_bloqueio' };
  if (!elegivel) return { ...base, status: 'sem_prazo_definido' };
  if (ctx.now < elegivel) return { ...base, status: 'dentro_do_prazo' };
  return { ...base, status: 'revisao_humana' };
}

export interface RetentionDryRun {
  geradoEm: string;
  total: number;
  porStatus: Record<RetentionEvaluation['status'], number>;
  itens: RetentionEvaluation[];
  /** Sempre `false`: o dry-run nunca apaga, anonimiza ou marca nada. */
  executado: false;
}

/** Dry-run de descarte: o que iria à revisão humana, o que está suspenso e por quê. Não escreve nada. */
export function retentionDryRun(
  docs: readonly RetentionDocument[],
  ctx: RetentionContext,
): RetentionDryRun {
  const itens = docs.map((d) => evaluateDocumentRetention(d, ctx));
  const porStatus = {
    dentro_do_prazo: 0,
    suspenso_por_bloqueio: 0,
    revisao_humana: 0,
    sem_prazo_definido: 0,
  };
  for (const i of itens) porStatus[i.status] += 1;
  return {
    geradoEm: ctx.now.toISOString(),
    total: itens.length,
    porStatus,
    itens,
    executado: false,
  };
}

/**
 * Trava final para qualquer rotina FUTURA de eliminação ou anonimização de documento: a trava do catálogo
 * (fundamento expresso, mínimo cumprido, termo humano) + prazo aplicável (política e contrato) cumprido + nenhum
 * bloqueio ativo. Hoje nenhuma rotina de documento chama isto para apagar.
 */
export function assertDisposalAllowedUnderPolicy(
  doc: RetentionDocument,
  ctx: RetentionContext & { termo: { aprovadoPor: string; referencia: string } | null },
): void {
  const ev = evaluateDocumentRetention(doc, ctx);
  assertDisposalAllowed({
    categoria: ev.categoria,
    marco: doc.ultimoEvento,
    now: ctx.now,
    termo: ctx.termo,
  });
  if (ev.status === 'suspenso_por_bloqueio') {
    throw new RetentionPolicyBlocked(
      `bloqueio ativo: ${ev.bloqueios.map((b) => `${b.tipo} (${b.referencia})`).join(', ')}`,
    );
  }
  if (ev.status !== 'revisao_humana') {
    throw new RetentionPolicyBlocked(
      `prazo aplicável não cumprido (${ev.prazo.fonte}, até ${ev.elegivelEm?.slice(0, 10) ?? 'sem prazo'})`,
    );
  }
}

export class RetentionPolicyBlocked extends Error {
  constructor(readonly reason: string) {
    super(`descarte bloqueado pela política: ${reason}`);
    this.name = 'RetentionPolicyBlocked';
  }
}
