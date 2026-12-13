import 'server-only';

import { redirect } from 'next/navigation';

import {
  isTeamProfile,
  listPartnerAccess,
  type PartnerAccess,
  type PartnerSession,
} from '@/contexts/identity/internal/partner-portal';
import { getAal } from '@/lib/auth/mfa';
import { isPartnerAccount, partnerGrantOf, partnerLoginOf } from '@/lib/auth/partner-account';
import { createServerClient } from '@/lib/auth/supabase-server';

export interface PartnerPortal {
  links: PartnerAccess[];
  /** Conexão da conta; `null` quando a conta não tem login de banco (nada é lido). */
  session: PartnerSession | null;
}

/**
 * Vínculos da pessoa da sessão, para as telas de parceiro: sem sessão vai ao login, equipe vai ao
 * painel, e sem segundo fator nada é listado.
 *
 * C9: UM LOGIN DE BANCO POR CONTA. O nome do login vem de `app_metadata` (gravado pelo servidor no
 * aceite) e toda leitura desta rota usa a conexão dessa conta (`partner_api.*`), inclusive "é
 * equipe?". Nada de `dbAdmin`, `readAuthoritativeProfile` ou cache de configuração aqui, e sem
 * login ou sem a conexão dedicada a rota falha fechada (lista vazia), sem outro caminho.
 */
export async function requirePartnerPortal(): Promise<PartnerPortal> {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  const login = partnerLoginOf(data.user);
  // Conta sem login de parceiro: quem não é parceiro não tem o que fazer aqui (o painel decide o
  // destino); parceiro marcado sem login (provisionamento pendente) fica sem leitura.
  if (!login) {
    if (!isPartnerAccount(data.user)) redirect('/dashboard');
    return { links: [], session: null };
  }
  const session: PartnerSession = {
    login,
    userId: data.user.id,
    grant: partnerGrantOf(data.user),
  };
  const team = await isTeamProfile(session);
  if (team === null) return { links: [], session: null };
  if (team) redirect('/dashboard');

  if ((await getAal(supabase)) === 'aal2')
    return { links: await listPartnerAccess(session), session };
  const factors = await supabase.auth.mfa.listFactors();
  if (factors.data?.totp.some((factor) => factor.status === 'verified')) redirect('/login/mfa');
  return { links: [], session };
}

export async function requirePartnerAccess(): Promise<PartnerAccess[]> {
  return (await requirePartnerPortal()).links;
}

export const accessLabel = (status: PartnerAccess['status']) =>
  status === 'ativo' ? 'acesso ativo' : 'acesso suspenso';
