// controle: NÃO INTEGRAR — rota sintética (E1-ERR-2) abaixo do loading.tsx de atendimentos, 404 por helper encadeado.
import { controleE1Err2Encadeado } from '@/lib/controle-e1err2-encadeado';

export default async function ControleE1Err2EncadeadoPage() {
  await controleE1Err2Encadeado();
  return null;
}
