// controle: NÃO INTEGRAR — layout sintético (E1-ERR-2) que dá 404 abaixo do loading.tsx de repasses.
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

export default function ControleE1Err2Layout({ children }: { children: ReactNode }) {
  if (process.env.CONTROLE_E1ERR2 !== 'nunca') notFound();
  return children;
}
