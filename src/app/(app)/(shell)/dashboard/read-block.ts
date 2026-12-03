import { unstable_rethrow } from 'next/navigation';

import { AuthError } from '@/lib/auth/tenant-context';
import { captureBackgroundError } from '@/lib/observability/capture';

export type BlockRead<T> = { ok: true; value: T } | { ok: false };

export function blockOk<T>(value: T): BlockRead<T> {
  return { ok: true, value };
}

/**
 * Leitura de um bloco secundário: se falhar, só esse bloco avisa. A agenda e a
 * fila, que carregaram, continuam na tela da recepção.
 *
 * `unstable_rethrow` vem primeiro porque redirect e os sinais internos do Next
 * também chegam aqui como exceção. `AuthError` sobe pelo mesmo motivo: sessão
 * derrubada ou permissão negada não é falha de um bloco.
 */
export async function readBlock<T>(
  block: string,
  clinicId: string,
  read: () => Promise<T>,
): Promise<BlockRead<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof AuthError) throw error;
    captureBackgroundError(error, { flow: `dashboard.${block}`, clinicId });
    return { ok: false };
  }
}
