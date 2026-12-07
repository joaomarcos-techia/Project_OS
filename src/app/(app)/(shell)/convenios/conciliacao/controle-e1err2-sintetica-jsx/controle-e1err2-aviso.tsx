// controle: NÃO INTEGRAR — server component sintético (E1-ERR-2) que dá 404, renderizado como elemento JSX.
import { notFound } from 'next/navigation';

export async function ControleE1Err2Aviso() {
  if (process.env.CONTROLE_E1ERR2 !== 'nunca') notFound();
  return null;
}
