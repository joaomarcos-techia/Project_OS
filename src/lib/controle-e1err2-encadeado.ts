// controle: NÃO INTEGRAR — helper sintético encadeado (E1-ERR-2): helper → guardAdminAccess() → notFound().
import { guardAdminAccess } from '@/app/(admin)/admin/_lib/guard';

export async function controleE1Err2Encadeado(): Promise<void> {
  await guardAdminAccess();
}
