import 'server-only';

/**
 * Trava contra REUSO do código TOTP nas ações de console que pedem o autenticador a cada mudança (step-up).
 *
 * O Supabase recusa um challenge já verificado, mas aceita o MESMO código de 6 dígitos num challenge novo enquanto
 * ele vale (passo de 30 s com tolerância de ±1 passo, ~90 s). `challengeAndVerify` cria um challenge novo a cada
 * chamada; sem esta trava, quem tivesse a sessão e um código visto poderia repetir a ação nesse intervalo.
 *
 * Desenho (sem DDL):
 *   - depois que o Supabase aceita o código, a action calcula `stepUpReference` = HMAC(usuário, fator, código) com
 *     chave derivada do segredo do servidor (o código não é gravado, nem recuperável pela referência);
 *   - na MESMA transação da mudança, `claimStepUpTx` pega um advisory lock por super admin e recusa se a referência
 *     já estiver em `super_admin_actions` desse usuário nos últimos 5 minutos (cobre a validade do código com folga);
 *   - o chamador grava a referência no payload (`step_up_ref`) da linha de `super_admin_actions` da própria ação.
 * Duas requisições simultâneas com o mesmo código: a segunda espera o lock, enxerga a linha da primeira e é recusada.
 * Uma tentativa que falha (rollback) não consome o código: nada mudou.
 */
import { createHmac } from 'node:crypto';

import { sql } from 'drizzle-orm';

import type { Tx } from '@/lib/db';
import { env } from '@/lib/env';

/** Campo do payload de `super_admin_actions` que guarda a referência. */
export const STEP_UP_REF_FIELD = 'step_up_ref';
const REF_PATTERN = /^[a-f0-9]{40}$/u;

export class StepUpReplayError extends Error {
  readonly code = 'step_up_replay';
  constructor() {
    super('Este código do autenticador já foi usado. Aguarde o próximo código e tente de novo.');
    this.name = 'StepUpReplayError';
  }
}

function key(): Buffer {
  const base = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error('[auth/step-up-replay] SUPABASE_SECRET_KEY/SERVICE_ROLE_KEY ausente.');
  return createHmac('sha256', base).update('qoro/admin-step-up/v1').digest();
}

/** Referência do código aceito (40 hex). Chamar só depois que o Supabase aceitou o código. */
export function stepUpReference(input: { userId: string; factorId: string; code: string }): string {
  return createHmac('sha256', key())
    .update(`${input.userId}\n${input.factorId}\n${input.code}`)
    .digest('hex')
    .slice(0, 40);
}

export function isStepUpReference(value: unknown): value is string {
  return typeof value === 'string' && REF_PATTERN.test(value);
}

/**
 * Reserva a referência na transação do chamador: recusa (StepUpReplayError) se ela já foi usada por este super admin
 * nos últimos 5 minutos. O chamador PRECISA gravar a referência em `super_admin_actions` na mesma transação.
 */
export async function claimStepUpTx(tx: Tx, input: { userId: string; ref: string }): Promise<void> {
  if (!isStepUpReference(input.ref)) throw new StepUpReplayError();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`qoro:admin-step-up:${input.userId}`}, 0))`);
  const used = (await tx.execute(sql`
    SELECT 1 FROM public.super_admin_actions
     WHERE super_admin_id = ${input.userId}::uuid
       AND created_at > now() - interval '5 minutes'
       AND payload ->> ${STEP_UP_REF_FIELD} = ${input.ref}
     LIMIT 1`)) as unknown as unknown[];
  if (used.length > 0) throw new StepUpReplayError();
}
