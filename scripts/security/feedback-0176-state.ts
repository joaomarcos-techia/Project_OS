/**
 * Impressão digital da superfície que a 0176 altera (Feedback): ledger, marcador, papel do comando,
 * funções, políticas, ACL de tabela e de coluna e ACL do schema public. Só leitura.
 *
 * Usada pelo recuo (`feedback-0176-rollback.ts`), que exige terminar igual à impressão tirada antes
 * da 0176, e pelos harnesses (`feedback-migrator-role-db.ts`, `feedback-submission-db.ts`).
 */
import type { Sql } from 'postgres';

export const FEEDBACK_TABLES = ['feedback_suggestions', 'feedback_history'] as const;
export const MARKER_0176 = '0176-feedback-least-privilege';

export interface Fingerprint0176 {
  ledger: number;
  ledger_last: string | null;
  ledger_last_hash: string | null;
  marker: number;
  command_role: number;
  functions: number;
  policies: string | null;
  table_acl: string | null;
  column_acl: string | null;
  schema_acl: string;
  owners: string;
}

/**
 * Ponto de partida de DEV e da Production antes da 0176 (pré-voo só leitura do Orion, 07/12/2026,
 * `a0-prevoo-prod-dev.json`; DEV e PROD iguais nesta superfície). O dono das tabelas lá é `postgres`.
 * O ACL vem do padrão do Supabase (`authenticated` arwdm) e do provisionamento do `qoro_runtime` (arwd),
 * ambos fora da cadeia de migrations.
 */
export const SUPABASE_BEFORE_0176 = {
  owner: 'postgres',
  ledger: 176,
  ledger_last: '1796419373857',
  ledger_last_hash: '840f1fc7aa18cbfe0ca557a29dbdcd5958f5993dcdeba4568feb920b37c02ec2',
  marker: 0,
  command_role: 0,
  functions: 0,
  policies:
    'feedback_history_read:SELECT:public:b9c3c106b161c3a9ff60995acaebc489|feedback_history_write:INSERT:public:6e2f5f0227aec66b480d2dcdfa236162|feedback_suggestions_read:SELECT:public:cb07b753aee13e4fffc9d716739da9f4|feedback_suggestions_write:INSERT:public:a053ecdf04e114f26f873ce56745f244',
  table_acl:
    'feedback_history={postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres,qoro_runtime=arwd/postgres}|feedback_suggestions={postgres=arwdDxtm/postgres,authenticated=arwdm/postgres,service_role=arwdDxtm/postgres,qoro_runtime=arwd/postgres}',
  column_acl: null,
} as const;

/** Reproduz no descartável, sobre a 0072, o ACL de DEV/PROD (rodar como o dono das tabelas). */
export const SUPABASE_PARITY_GRANTS = `
  GRANT SELECT, INSERT, UPDATE, DELETE, MAINTAIN ON public.feedback_suggestions, public.feedback_history TO authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback_suggestions, public.feedback_history TO qoro_runtime;
`;

/** Campos que o recuo compara (todos). */
export const FINGERPRINT_KEYS: readonly (keyof Fingerprint0176)[] = [
  'ledger',
  'ledger_last',
  'ledger_last_hash',
  'marker',
  'command_role',
  'functions',
  'policies',
  'table_acl',
  'column_acl',
  'schema_acl',
  'owners',
];

/** Lê a impressão digital. A expressão das políticas sai como o catálogo a imprime (md5). */
export async function fingerprint0176(sql: Sql): Promise<Fingerprint0176> {
  const [row] = await sql<Fingerprint0176[]>`select
      (select count(*)::int from drizzle.__drizzle_migrations) ledger,
      (select created_at::text from drizzle.__drizzle_migrations order by created_at desc, id desc limit 1) ledger_last,
      (select hash from drizzle.__drizzle_migrations order by created_at desc, id desc limit 1) ledger_last_hash,
      (select count(*)::int from public._schema_version where version = ${MARKER_0176}) marker,
      (select count(*)::int from pg_roles where rolname = 'feedback_command') command_role,
      (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'feedback\\_%') functions,
      (select string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, ',') || ':'
          || md5(coalesce(qual, '') || '/' || coalesce(with_check, '')), '|' order by tablename, policyname)
         from pg_policies where schemaname = 'public' and tablename in ('feedback_suggestions', 'feedback_history')) policies,
      (select string_agg(relname || '=' || coalesce(relacl::text, ''), '|' order by relname)
         from pg_class where oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) table_acl,
      (select string_agg(c.relname || '.' || a.attname || '=' || a.attacl::text, '|' order by c.relname, a.attnum)
         from pg_attribute a join pg_class c on c.oid = a.attrelid
        where a.attacl is not null
          and a.attrelid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) column_acl,
      (select coalesce(nspacl::text, '') from pg_namespace where nspname = 'public') schema_acl,
      (select string_agg(relname || '=' || pg_get_userbyid(relowner), '|' order by relname)
         from pg_class where oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) owners`;
  return { ...row! };
}

/** Campos que diferem entre duas impressões (vazio = iguais). */
export function fingerprintDiff(
  a: Fingerprint0176,
  b: Fingerprint0176,
): { key: string; a: unknown; b: unknown }[] {
  return FINGERPRINT_KEYS.filter((k) => String(a[k]) !== String(b[k])).map((k) => ({
    key: k,
    a: a[k],
    b: b[k],
  }));
}

/** Troca o nome do dono das tabelas por `<dono>` no ACL, para comparar ambientes com donos diferentes. */
export function normalizeOwner(acl: string | null, owner: string): string | null {
  if (acl === null) return null;
  const escaped = owner.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return acl.replace(new RegExp(`(^|[{,=/])${escaped}(?=[=/,}]|$)`, 'gu'), '$1<dono>');
}

const PRIVILEGES: Record<string, string> = {
  r: 'SELECT',
  a: 'INSERT',
  w: 'UPDATE',
  d: 'DELETE',
  D: 'TRUNCATE',
  x: 'REFERENCES',
  t: 'TRIGGER',
  m: 'MAINTAIN',
};

export interface AclItem {
  grantee: string; // '' = PUBLIC
  privileges: { name: string; grantable: boolean }[];
  grantor: string;
}

/** Lê um aclitem[] textual (`{a=rw/b,=r/b}`). Nomes de papel com aspas não são aceitos. */
export function parseAcl(text: string): AclItem[] {
  const body = text.trim();
  if (!body.startsWith('{') || !body.endsWith('}')) throw new Error(`ACL inválido: ${text}`);
  const inner = body.slice(1, -1);
  if (inner === '') return [];
  return inner.split(',').map((item) => {
    const match = /^([a-z_][a-z0-9_]*)?=([rawdDxtm*]*)\/([a-z_][a-z0-9_]*)$/u.exec(item);
    if (!match) throw new Error(`item de ACL fora do formato suportado: ${item}`);
    const [, grantee = '', letters = '', grantor = ''] = match;
    const privileges: AclItem['privileges'] = [];
    for (let i = 0; i < letters.length; i += 1) {
      const name = PRIVILEGES[letters[i]!];
      if (!name) throw new Error(`privilégio desconhecido em ${item}`);
      const grantable = letters[i + 1] === '*';
      if (grantable) i += 1;
      privileges.push({ name, grantable });
    }
    return { grantee, privileges, grantor };
  });
}

/** `tabela=ACL|tabela=ACL` → mapa. */
export function splitTableAcl(text: string | null): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of (text ?? '').split('|').filter(Boolean)) {
    const at = part.indexOf('=');
    map.set(part.slice(0, at), part.slice(at + 1));
  }
  return map;
}
