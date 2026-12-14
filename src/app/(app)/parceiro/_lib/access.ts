import 'server-only';

import { redirect } from 'next/navigation';

import {
  isTeamProfile,
  listPartnerAccess,
  type PartnerAccess,
  type PartnerSession,
} from '@/contexts/identity/internal/partner-portal';
import { isPartnerAccount, partnerGrantOf, partnerLoginOf } from '@/lib/auth/partner-account';
import { createServerClient } from '@/lib/auth/supabase-server';

import { partnerMfa } from './authenticator';
import { currentPartnerUser } from './session';

export interface PartnerPortal {
  links: PartnerAccess[];
  enroll?: boolean;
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
  const user = await currentPartnerUser(supabase);
  if (!user) redirect('/login');
  const login = partnerLoginOf(user);
  // Conta sem login de parceiro: quem não é parceiro não tem o que fazer aqui (o painel decide o
  // destino); parceiro marcado sem login (provisionamento pendente) fica sem leitura.
  if (!login) {
    if (!isPartnerAccount(user)) redirect('/dashboard');
    return { links: [], session: null };
  }
  // A consulta de perfil também usa partner_api. Nenhuma leitura antes do segundo fator.
  const mfa = await partnerMfa(supabase, user.id);
  if (mfa.step === 'challenge') redirect('/login/mfa');
  if (mfa.step !== 'ready') return { links: [], session: null, enroll: mfa.step === 'enroll' };
  const session: PartnerSession = {
    login,
    userId: user.id,
    grant: partnerGrantOf(user),
  };
  const team = await isTeamProfile(session);
  if (team === null) return { links: [], session: null };
  if (team) redirect('/dashboard');
  return { links: await listPartnerAccess(session), session };
}

export const accessLabel = (status: PartnerAccess['status']) =>
  status === 'ativo' ? 'acesso ativo' : 'acesso suspenso';
