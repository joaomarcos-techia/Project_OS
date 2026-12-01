'use server';

/**
 * P1.13/P15.8: disponibilidade comercial de Convênios (`convenios.available`) no console da plataforma.
 *
 * Mesmo desenho do interruptor por clínica (`convenios-module.ts`):
 *   - `guardAdminAccess`: 404 se não for super admin com AAL2;
 *   - TOTP verificado de novo a CADA mudança (step-up) e não reutilizável: a referência do código aceito vai para o
 *     serviço, que a recusa se já tiver sido usada (`claimStepUpTx`, mesma transação da mudança);
 *   - serviço `setConveniosAvailability`: motivo obrigatório, `super_admin_actions` na mesma transação, gravação só
 *     quando muda.
 *
 * Ligar a disponibilidade não liga clínica nenhuma: cada clínica continua dependendo do próprio interruptor e da
 * assinatura que inclua Convênios (serviço e banco). Desligar só impede ligar novas clínicas.
 */
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { ConveniosPlatformError, setConveniosAvailability } from '@/contexts/health-insurance';
import { buildRequestContext } from '@/lib/audit/request-context';
import { challengeAndVerify, listFactors } from '@/lib/auth/mfa';
import { stepUpReference } from '@/lib/auth/step-up-replay';
import { createServerClient } from '@/lib/auth/supabase-server';
import { requireUser } from '@/lib/auth/tenant-context';

import { guardAdminAccess } from '../_lib/guard';

export type ConveniosAvailabilityFormState = {
  error: string | null;
  done?: 'enabled' | 'disabled' | 'unchanged';
  /** Clínicas que seguem com o módulo ligado depois da mudança (desligar a disponibilidade não as desliga). */
  clinicsEnabled?: number;
};

const Input = z.object({
  available: z.enum(['true', 'false']),
  reason: z.string().trim().min(5, 'Informe o motivo (5 caracteres ou mais).').max(300),
  code: z.string().regex(/^\d{6}$/, 'O código do autenticador tem 6 dígitos.'),
});

export async function setConveniosAvailabilityAction(
  _prev: ConveniosAvailabilityFormState,
  formData: FormData,
): Promise<ConveniosAvailabilityFormState> {
  await guardAdminAccess();
  const parsed = Input.safeParse({
    available: formData.get('available'),
    reason: formData.get('reason') ?? '',
    code: String(formData.get('code') ?? '').trim(),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  const d = parsed.data;

  const supabase = await createServerClient({ cookieWrites: 'required' });
  let factors;
  try {
    factors = await listFactors(supabase);
  } catch {
    return { error: 'Não foi possível verificar o MFA. Tente novamente.' };
  }
  const verified = factors.find((f) => f.status === 'verified');
  if (!verified) return { error: 'Nenhum autenticador (TOTP) configurado nesta conta.' };
  try {
    await challengeAndVerify(supabase, verified.id, d.code);
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Código inválido.' };
  }
  const user = await requireUser();
  const ref = stepUpReference({ userId: user.userId, factorId: verified.id, code: d.code });

  try {
    const result = await setConveniosAvailability(
      { available: d.available === 'true', reason: d.reason },
      buildRequestContext(await headers()),
      { ref },
    );
    revalidatePath('/admin/config');
    return {
      error: null,
      done: !result.changed ? 'unchanged' : result.available ? 'enabled' : 'disabled',
      clinicsEnabled: result.clinicsEnabled,
    };
  } catch (e) {
    if (e instanceof ConveniosPlatformError) return { error: e.message };
    throw e;
  }
}
