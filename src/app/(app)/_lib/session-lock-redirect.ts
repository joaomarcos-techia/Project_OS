import { redirect } from 'next/navigation';

import { isPartnerAccount } from '@/lib/auth/partner-account';
import { createServerClient } from '@/lib/auth/supabase-server';
import { authenticate } from '@/lib/auth/tenant-context';

/**
 * Para onde vai quem chegou sem identidade: sessão bloqueada por inatividade (S2) recebe o aviso próprio no login;
 * conta de parceiro (sem profile, por definição) vai para a área dela (DT-24); o resto, o login de sempre.
 * `authenticate` é memoizado por requisição: nenhuma consulta nova.
 */
export async function redirectToLogin(): Promise<never> {
  const auth = await authenticate();
  if (!auth.ok && auth.reason === 'NO_PROFILE') {
    const supabase = await createServerClient();
    const { data } = await supabase.auth.getUser();
    if (isPartnerAccount(data.user)) redirect('/parceiro');
  }
  redirect(!auth.ok && auth.reason === 'SESSION_LOCKED' ? '/login?reason=inactivity' : '/login');
}
