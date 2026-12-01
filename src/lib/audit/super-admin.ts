import { requireSuperAdmin, requireUser } from '@/lib/auth/tenant-context';
import { dbAdmin } from '@/lib/db';
import type { Tx } from '@/lib/db';
import { superAdminActions } from '@/lib/db/schema/infra/super-admin';
import { metrics } from '@/lib/observability/metrics';
import { sanitizePayload } from '@/lib/sanitize/redact';

import type { RequestContext } from './types';

export interface SuperAdminActionOptions<T> {
  action: string;
  targetClinicId: string | null;
  payload: unknown;
  /**
   * Campos acrescentados ao payload a partir do RESULTADO da ação (ex.: estado anterior e posterior), gravados na
   * mesma transação. Ausente, o payload vai como veio (contrato de todos os chamadores anteriores).
   */
  resultPayload?: (result: T) => Record<string, unknown>;
  requestContext: RequestContext;
}

function payloadFor<T>(opts: SuperAdminActionOptions<T>, result: T): unknown {
  if (!opts.resultPayload) return opts.payload;
  const base =
    opts.payload && typeof opts.payload === 'object' && !Array.isArray(opts.payload)
      ? (opts.payload as Record<string, unknown>)
      : { value: opts.payload };
  return { ...base, ...opts.resultPayload(result) };
}

/**
 * Grava a linha de `super_admin_actions` na transação do chamador. Exportada para as provas de banco (harness), que
 * não têm sessão; o código da aplicação passa por `superAdminAction`. Falhar aqui derruba a transação inteira: a
 * mudança não fica gravada sem o registro.
 */
export async function recordSuperAdminActionTx<T>(
  tx: Tx,
  superAdminId: string,
  opts: SuperAdminActionOptions<T>,
  result: T,
): Promise<void> {
  await tx.insert(superAdminActions).values({
    superAdminId,
    action: opts.action,
    targetClinicId: opts.targetClinicId,
    payload: sanitizePayload(payloadFor(opts, result)) as never,
    ipAddress: opts.requestContext.ip,
    userAgent: opts.requestContext.userAgent,
  });
}

/**
 * superAdminAction — wrapper de ações cross-tenant do super_admin.
 *
 * Diferença para `auditedMutation`:
 *   - Não recebe clinic_id (super_admin não tem). O target_clinic_id é argumento
 *     se a ação afeta uma clínica específica.
 *   - Usa `dbAdmin` (BYPASSRLS) porque ações podem cruzar tenants ou tocar
 *     tabelas global-protected.
 *   - `requireSuperAdmin()` valida AAL2 (MFA obrigatório).
 *   - INSERT em super_admin_actions na MESMA tx — append-only forensic log
 *     lido apenas por super_admin via policy `USING (is_super_admin())`.
 *   - Payload sanitizado: super_admin_actions é o log forensic mais sensível
 *     do sistema (cruza tenant boundaries); um secret vazado aqui não tem
 *     dono claro de RLS.
 */
export async function superAdminAction<T>(
  opts: SuperAdminActionOptions<T>,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  await requireSuperAdmin(); // AAL2 enforced
  const user = await requireUser();

  return dbAdmin.transaction(async (tx) => {
    const result = await fn(tx);
    await recordSuperAdminActionTx(tx, user.userId, opts, result);
    metrics.emit('super_admin.action', {
      action: opts.action,
      targetClinicId: opts.targetClinicId,
    });
    return result;
  });
}
