import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { PasswordRevealPolicy } from '@/components/shared/password-reveal-policy';
import { isTissProfileEnforced } from '@/lib/auth/security-profile/tiss-scope';

/**
 * Só o título da aba (UX-008, `docs/otimização_ui_final.md`). Fica num layout
 * porque o page.tsx desta pasta é componente de cliente ou muda numa PR
 * paralela (#53 billing / #55 Convênios); assim a integração não conflita.
 */
export const metadata: Metadata = { title: 'Entrar' };

/**
 * Requisito 43 (ANS 202511): com o perfil de segurança TISS ligado, a senha digitada no login fica sempre
 * mascarada (sem o botão "Mostrar senha"). A flag é do servidor; sem ela, nada muda.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <PasswordRevealPolicy allowed={!isTissProfileEnforced(process.env)}>{children}</PasswordRevealPolicy>
  );
}
