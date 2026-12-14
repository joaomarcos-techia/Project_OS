import 'server-only';

import { sql } from 'drizzle-orm';

import { normalizeEmail } from '@/lib/crypto/encryption';
import { dbAdmin } from '@/lib/db';
import { logger } from '@/lib/observability/logger';
import { readPlatformSetting } from '@/lib/platform-settings';

import { PARTNER_FLAG } from './partner-account';

export type PartnerResume = 'pending' | 'blocked' | 'none' | 'unavailable';

/**
 * S2-20. A função controla a retomada, não a existência de vínculo. Só 'none' permite cadastro.
 * ID e e-mail vêm da sessão confirmada no servidor. Antes do primeiro provisionamento a conta
 * ainda não tem login de banco. A consulta não devolve dados de clínica.
 */
export async function lookupPartnerResume(userId: string, email: string): Promise<PartnerResume> {
  try {
    const enabled = await readPlatformSetting(PARTNER_FLAG);
    if (enabled !== undefined && typeof enabled !== 'boolean') return 'unavailable';
    const open = await dbAdmin.execute(sql`
      SELECT 1 FROM public.clinic_partner_links
       WHERE convidado_email = ${normalizeEmail(email)} AND status = 'convidado'
         AND convite_expira_em > now()
       LIMIT 1`);
    if (open.length > 0) return enabled ? 'pending' : 'blocked';

    // Uma suspensão não esconde um aceite ainda ativo em outra clínica.
    const links = await dbAdmin.execute<{ status: string }>(sql`
      SELECT status FROM public.clinic_partner_links
       WHERE user_id = ${userId}::uuid AND status IN ('ativo', 'suspenso')
       ORDER BY (status = 'ativo') DESC
       LIMIT 1`);
    if (links.length === 0) return 'none';
    return enabled && links[0]?.status === 'ativo' ? 'pending' : 'blocked';
  } catch (error) {
    logger.error('identity.partner_accept.resume_lookup_failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return 'unavailable';
  }
}
