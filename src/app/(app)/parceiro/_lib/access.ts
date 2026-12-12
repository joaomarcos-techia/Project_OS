import 'server-only';

import { redirect } from 'next/navigation';

import { listPartnerAccess, type PartnerAccess } from '@/contexts/identity/internal/partner-accept';
import { getAal } from '@/lib/auth/mfa';
import { createServerClient } from '@/lib/auth/supabase-server';
import { readAuthoritativeProfile } from '@/lib/auth/tenant-context';

/**
 * Vínculos da pessoa da sessão, para as telas de parceiro: sem sessão vai ao login, equipe vai ao
 * painel, e sem segundo fator nada é listado.
 */
export async function requirePartnerAccess(): Promise<PartnerAccess[]> {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  if (await readAuthoritativeProfile(data.user.id)) redirect('/dashboard');

  if ((await getAal(supabase)) === 'aal2') return listPartnerAccess(data.user.id);
  const factors = await supabase.auth.mfa.listFactors();
  if (factors.data?.totp.some((factor) => factor.status === 'verified')) redirect('/login/mfa');
  return [];
}

export const accessLabel = (status: PartnerAccess['status']) =>
  status === 'ativo' ? 'acesso ativo' : 'acesso suspenso';
