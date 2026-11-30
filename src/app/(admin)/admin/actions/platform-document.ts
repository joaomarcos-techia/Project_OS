'use server';

/**
 * S6-A (requisito 41 do Componente de Segurança e Privacidade da ANS) — documento do SUPORTE da plataforma.
 *
 * Quem entra nas clínicas no alcance TISS também precisa estar ligado a um documento unívoco. O super admin (AAL2,
 * `guardAdminAccess`) registra o próprio CPF: o serviço cifra no escopo `platform`, guarda só os 2 dígitos para a
 * máscara e grava em `super_admin_actions` apenas o tipo. O CPF nunca volta na resposta, em log ou na trilha.
 */
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';

import {
  ConveniosPlatformError,
  registerOwnPlatformStaffDocument,
  UserDocumentError,
} from '@/contexts/health-insurance';
import { buildRequestContext } from '@/lib/audit/request-context';

import { guardAdminAccess } from '../_lib/guard';

export type PlatformDocumentFormState = { error: string | null; masked?: string };

export async function registerPlatformDocumentAction(
  _prev: PlatformDocumentFormState,
  formData: FormData,
): Promise<PlatformDocumentFormState> {
  await guardAdminAccess();
  try {
    const r = await registerOwnPlatformStaffDocument(
      { cpf: String(formData.get('cpf') ?? '') },
      buildRequestContext(await headers()),
    );
    revalidatePath('/admin/documento');
    return { error: null, masked: r.masked };
  } catch (e) {
    if (e instanceof UserDocumentError || e instanceof ConveniosPlatformError) return { error: e.message };
    return { error: 'Não foi possível registrar agora. Tente de novo.' };
  }
}
