import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { getAal } from '@/lib/auth/mfa';

type PartnerMfa =
  | { step: 'closed' | 'challenge' | 'ready' }
  | { step: 'enroll'; pending: string[] };

/** Somente o login com senha pode iniciar uma nova inscrição. Não usa dados de clínica. */
export async function partnerMfa(supabase: SupabaseClient, userId: string): Promise<PartnerMfa> {
  try {
    const level = await getAal(supabase);
    if (level === 'aal2') return { step: 'ready' };
    if (level !== 'aal1') return { step: 'closed' };
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error || !Array.isArray(data?.all) || !Array.isArray(data.totp)) return { step: 'closed' };
    if (data.all.some((factor) => factor.status === 'verified')) return { step: 'challenge' };
    // O Auth separa os TOTP verificados de "all", que inclui as inscrições incompletas.
    if (
      data.totp.length ||
      data.all.some((factor) => factor.status !== 'unverified' || !factor.id)
    ) {
      return { step: 'closed' };
    }
    const claims = await supabase.auth.getClaims();
    if (
      claims.error ||
      claims.data?.claims.sub !== userId ||
      !claims.data.claims.amr?.some((entry) =>
        typeof entry === 'string' ? entry === 'password' : entry.method === 'password',
      )
    ) {
      return { step: 'closed' };
    }
    return {
      step: 'enroll',
      pending: data.all
        .filter((factor) => factor.factor_type === 'totp')
        .map((factor) => factor.id),
    };
  } catch {
    // Inclusive resposta incompleta ou falha de transporte. Nunca presumir ausência de fator.
    return { step: 'closed' };
  }
}
