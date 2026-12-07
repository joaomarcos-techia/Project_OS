// controle: NÃO INTEGRAR — rota sintética (E1-ERR-2). Chama guardAdminAccess() e não está na lista de bloqueadas.
import { guardAdminAccess } from '../_lib/guard';

export default async function ControleE1Err2SinteticaPage() {
  await guardAdminAccess();
  return null;
}
