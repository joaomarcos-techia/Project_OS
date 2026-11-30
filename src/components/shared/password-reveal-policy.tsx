'use client';

/**
 * Requisito 43 do Componente de Segurança e Privacidade da ANS (202511): "toda e qualquer digitação direta de senhas
 * deve ser feita por meio de máscara de caracteres que impeça sua visualização por outras pessoas".
 *
 * O botão "Mostrar senha" é escolha da própria pessoa e a senha nasce mascarada, mas a leitura de menor risco do
 * requisito é não oferecê-lo onde o perfil de segurança TISS vale. Na tela de login ainda não se sabe a clínica, então
 * a regra segue a flag do perfil (`TISS_SECURITY_PROFILE_ENFORCE`), lida no SERVIDOR (layout/página) e passada por
 * aqui. Sem provedor, o padrão é o de hoje (botão disponível): nada muda com o perfil desligado.
 */
import { createContext, useContext, type ReactNode } from 'react';

const PasswordRevealContext = createContext(true);

export function PasswordRevealPolicy({ allowed, children }: { allowed: boolean; children: ReactNode }) {
  return <PasswordRevealContext.Provider value={allowed}>{children}</PasswordRevealContext.Provider>;
}

/** `false` = não mostrar o botão "Mostrar senha" (perfil TISS ligado). */
export function usePasswordRevealAllowed(): boolean {
  return useContext(PasswordRevealContext);
}
