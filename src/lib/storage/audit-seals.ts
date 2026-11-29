/**
 * S5 — cópia PRINCIPAL dos selos diários das trilhas de auditoria: bucket PRIVADO `audit-seals` do Supabase Storage,
 * acessado só no servidor com a chave administrativa. Um arquivo por dia (`daily/AAAA-MM-DD.json`), nunca
 * sobrescrito (`upsert: false`). O administrador da plataforma ainda pode apagar ou trocar objetos: por isso existe a
 * segunda cópia (outra administração) e, sobretudo, o carimbo RFC 3161 de terceiro, que torna qualquer troca
 * detectável. O bucket precisa existir (privado) antes de ligar `AUDIT_ANCHOR_SEAL_ENABLED`.
 */
import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  AlreadySealedError,
  DAILY_SEAL_VERSION,
  type DailySealFile,
} from '@/lib/db/audit-anchor-daily';
import { createAdminClient } from '@/lib/auth/supabase-admin';

export const AUDIT_SEALS_BUCKET = 'audit-seals';
const DEFAULT_PREFIX = 'daily';
const ALREADY_EXISTS = /already exists|duplicate|409/iu;
const SAFE_PREFIX = /^[a-z0-9][a-z0-9/_-]{0,80}$/u;

/**
 * `opts.prefix`/`opts.bucket` só para a prova operacional no DEV (`scripts/ops/audit-seal-dev-proof.ts`), que roda
 * os cenários de falha numa pasta própria sem tocar em `daily/`. O cron usa sempre o padrão.
 */
export function supabaseAuditSealStore(
  client: () => SupabaseClient = createAdminClient,
  opts: { prefix?: string; bucket?: string } = {},
) {
  const PREFIX = opts.prefix ?? DEFAULT_PREFIX;
  if (!SAFE_PREFIX.test(PREFIX) || PREFIX.endsWith('/'))
    throw new Error('prefixo de selo inválido');
  const bucket = () => client().storage.from(opts.bucket ?? AUDIT_SEALS_BUCKET);
  return {
    async recent(limit: number): Promise<DailySealFile[]> {
      const { data, error } = await bucket().list(PREFIX, {
        limit,
        sortBy: { column: 'name', order: 'desc' },
      });
      if (error) throw new Error('não foi possível listar os selos');
      const out: DailySealFile[] = [];
      for (const obj of data ?? []) {
        if (!/^\d{4}-\d{2}-\d{2}\.json$/u.test(obj.name)) continue;
        const { data: blob, error: e } = await bucket().download(`${PREFIX}/${obj.name}`);
        if (e || !blob) throw new Error('não foi possível ler um selo guardado');
        const file = JSON.parse(await blob.text()) as DailySealFile;
        if (file.version !== DAILY_SEAL_VERSION)
          throw new Error('selo guardado com versão desconhecida');
        out.push(file);
      }
      return out;
    },
    async store(file: DailySealFile): Promise<void> {
      const { error } = await bucket().upload(`${PREFIX}/${file.day}.json`, JSON.stringify(file), {
        contentType: 'application/json',
        upsert: false,
      });
      if (error) {
        if (ALREADY_EXISTS.test(error.message)) throw new AlreadySealedError(file.day);
        throw new Error('não foi possível guardar o selo');
      }
    },
  };
}
