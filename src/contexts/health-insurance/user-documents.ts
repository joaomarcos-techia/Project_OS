/**
 * S6-A (requisito 41) — leitura para a tela de Convênios e alcance TISS da clínica. A regra e a escrita ficam em
 * `internal/user-document-service.ts`; aqui só a composição com o alcance (`tiss-scope.ts`), que é calculado pelo
 * DADO da clínica (módulo ligado ou dado TISS guardado), nunca por um passo manual.
 */
import 'server-only';

import { decideTissScope, type TissScopeMode } from '@/lib/auth/security-profile/tiss-scope';

import {
  isUserDocumentSchemaInstalled,
  listMemberDocumentStatus,
  memberHasDocument,
  type MemberDocumentStatus,
} from './internal/user-document-service';
import { readClinicTissFootprint } from './security-footprint';

/** `TISS_SECURITY_PROFILE_SCOPE=platform` amplia o alcance para a base inteira (S9-E1, reversão imediata). */
export function tissScopeModeFrom(env: Readonly<Record<string, string | undefined>> = process.env): TissScopeMode {
  return env.TISS_SECURITY_PROFILE_SCOPE === 'platform' ? 'platform' : 'clinics_with_tiss_data';
}

/** A clínica está no alcance do perfil TISS? Rastro ilegível = dentro (a regra mais forte). */
export async function isClinicInTissScope(clinicId: string): Promise<boolean> {
  const mode = tissScopeModeFrom();
  if (mode === 'platform') return true;
  try {
    return decideTissScope(await readClinicTissFootprint(clinicId), mode).inScope;
  } catch {
    return true;
  }
}

export async function readUserDocumentStatus(
  clinicId: string,
): Promise<{ installed: boolean; inScope: boolean; members: MemberDocumentStatus[] }> {
  const inScope = await isClinicInTissScope(clinicId);
  // Etapa A do release (código na Production antes da DDL): sem a 0173, a tela avisa em vez de quebrar.
  if (!(await isUserDocumentSchemaInstalled())) return { installed: false, inScope, members: [] };
  return { installed: true, inScope, members: await listMemberDocumentStatus(clinicId, inScope) };
}

export { memberHasDocument };
export type { MemberDocumentStatus };
