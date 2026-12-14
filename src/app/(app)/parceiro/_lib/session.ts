import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { metrics } from '@/lib/observability/metrics';

// S2-12. Consultar o Auth em cada entrada, inclusive quando o JWT local ainda é válido.
// A negação é anterior à resolução de clínica, por isso não grava evento clínico.
export async function currentPartnerUser(supabase: SupabaseClient) {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    if (error.code === 'session_not_found' || error.name === 'AuthSessionMissingError') {
      // Sem herdar a identidade de um contexto anterior à validação da sessão.
      metrics.emit('auth.partner.denied', {
        motivo: 'sessao_encerrada',
        userId: undefined,
        clinicId: undefined,
        request_id: undefined,
        flow: undefined,
      });
    }
    return null;
  }
  return data.user;
}
