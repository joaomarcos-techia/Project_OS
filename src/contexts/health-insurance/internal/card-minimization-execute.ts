/**
 * B6 — EXECUÇÃO da minimização da carteirinha (decisão 7 do fundador, 29/11/2026: "autorizo a exclusão dos dados de
 * carteirinha elegíveis, conforme as condições de minimização já definidas"). Procedimento do OPERADOR, nunca da
 * sessão do usuário: o papel `authenticated` não tem DELETE em `hi_memberships` (0145), então a transação é a
 * administrativa e TODA instrução filtra `clinic_id` explicitamente.
 *
 * O que apaga: a linha da carteirinha (número cifrado, hash de busca, 4 últimos, validade, plano). É a forma de
 * apagar o número: os campos de identificação são imutáveis por gatilho (0145), então não há "limpar no lugar".
 *
 * Proteções:
 *  - lista NOMEADA (do dry-run), sem "todas", com lote máximo (`MAX_CARD_MINIMIZATION_BATCH`);
 *  - portão antes de ler qualquer linha: aprovação humana registrada e chave de execução ligada no ambiente;
 *  - trava por linha (`FOR UPDATE`, ordem estável): uma guia, autorização ou cobertura nova espera a trava e, depois,
 *    a FK recusa; duas execuções simultâneas não apagam duas vezes;
 *  - reavaliação DENTRO da transação, depois da trava: o que deixou de ser elegível sai bloqueado, com o motivo;
 *  - idempotente: carteirinha já ausente (ou de outra clínica) sai em `ausentes`, sem nova auditoria;
 *  - auditoria por carteirinha apagada, sem número, hash, cifra nem 4 últimos: só ids, quem aprovou e a referência.
 */
import { sql } from 'drizzle-orm';

import { logAudit } from '@/lib/audit/log';
import type { RequestContext } from '@/lib/audit/types';
import {
  assertCardMinimizationAllowed,
  assertCardMinimizationExecutionGate,
  CardMinimizationBlocked,
  evaluateCardMinimization,
  type CardMinimizationBlocker,
  type CardMinimizationGate,
} from '@/lib/compliance/card-minimization';
import type { Tx } from '@/lib/db';

import { readCardMinimizationFactsTx } from './card-minimization-report';

export const MAX_CARD_MINIMIZATION_BATCH = 50;
export const CARD_MINIMIZED_ACTION = 'health_insurance.membership.minimized';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export interface CardMinimizationExecution {
  executadoEm: string;
  removidas: string[];
  /** Já não existiam nesta clínica (execução repetida, ou id de outra clínica): nada a fazer. */
  ausentes: string[];
  bloqueadas: Array<{ membershipId: string; bloqueios: CardMinimizationBlocker[] }>;
  executado: true;
}

export async function executeCardMinimizationAdminTx(
  tx: Tx,
  clinicId: string,
  args: CardMinimizationGate & {
    membershipIds: readonly string[];
    holds?: { patientIds?: ReadonlySet<string>; membershipIds?: ReadonlySet<string> };
    actorUserId: string | null;
    now: Date;
    requestContext: RequestContext;
  },
): Promise<CardMinimizationExecution> {
  if (!UUID.test(clinicId)) throw new CardMinimizationBlocked('clínica inválida');
  const ids = [...new Set(args.membershipIds.map((id) => id.toLowerCase()))];
  if (ids.length === 0)
    throw new CardMinimizationBlocked('lista vazia: só carteirinhas nomeadas no dry-run');
  if (ids.length > MAX_CARD_MINIMIZATION_BATCH) {
    throw new CardMinimizationBlocked(
      `lote de ${ids.length} acima do máximo de ${MAX_CARD_MINIMIZATION_BATCH} por execução`,
    );
  }
  if (!ids.every((id) => UUID.test(id)))
    throw new CardMinimizationBlocked('identificador inválido');
  // Portão antes de tocar em qualquer linha.
  assertCardMinimizationExecutionGate(args);

  const locked = (await tx.execute(sql`
    SELECT id FROM public.hi_memberships
     WHERE clinic_id = ${clinicId}::uuid
       AND id IN (${sql.join(
         ids.map((id) => sql`${id}::uuid`),
         sql`, `,
       )})
     ORDER BY id
       FOR UPDATE`)) as unknown as Array<{ id: string }>;
  const present = locked.map((r) => String(r.id));
  const presentSet = new Set(present);
  const out: CardMinimizationExecution = {
    executadoEm: args.now.toISOString(),
    removidas: [],
    ausentes: ids.filter((id) => !presentSet.has(id)),
    bloqueadas: [],
    executado: true,
  };
  if (present.length === 0) return out;

  // Fatos relidos com as linhas já travadas (o que mudou antes da trava aparece aqui).
  const facts = await readCardMinimizationFactsTx(tx, clinicId, {
    scope: 'all',
    membershipIds: present,
    ...(args.holds ? { holds: args.holds } : {}),
    limit: MAX_CARD_MINIMIZATION_BATCH,
  });
  for (const f of facts) {
    const decision = evaluateCardMinimization(f);
    if (!decision.elegivel) {
      out.bloqueadas.push({ membershipId: f.membershipId, bloqueios: decision.bloqueios });
      continue;
    }
    assertCardMinimizationAllowed(decision, args);
    const deleted = (await tx.execute(sql`
      DELETE FROM public.hi_memberships
       WHERE clinic_id = ${clinicId}::uuid AND id = ${f.membershipId}::uuid
      RETURNING id`)) as unknown as Array<{ id: string }>;
    if (deleted.length !== 1) throw new Error('a carteirinha travada não foi apagada');
    await logAudit(tx, {
      clinicId,
      userId: args.actorUserId,
      action: CARD_MINIMIZED_ACTION,
      resourceType: 'hi_membership',
      resourceId: f.membershipId,
      // Sem número, hash, cifra nem 4 últimos: só o vínculo e o motivo.
      before: { patientId: f.patientId, patientAnonymized: true },
      after: {
        removed: true,
        reason: 'b6_card_minimization',
        approvedBy: args.approval!.approvedBy,
        approvalReference: args.approval!.reference,
      },
      requestContext: args.requestContext,
    });
    out.removidas.push(f.membershipId);
  }
  return out;
}
