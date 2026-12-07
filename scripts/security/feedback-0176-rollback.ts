/**
 * Recuo da 0176 (Feedback com privilégio mínimo) para o estado exato de antes dela.
 *
 * Só com decisão explícita: o recuo REABRE a exposição que a 0176 fecha (o autor volta a ler a
 * triagem e a gravar direto). O caminho preferido continua sendo manter a 0176 e voltar só a aplicação.
 *
 * Entrada: a impressão digital tirada ANTES da 0176 no mesmo alvo (`--capture` grava uma, só leitura).
 * Uma transação, com os limites do migrador de produção (lock 3 s, statement 60 s):
 *   1. recusa se a última linha do ledger não for a 0176 da árvore (hash e `when` do journal), se o
 *      marcador ou o papel não existirem, ou se a impressão de antes não for de um estado sem a 0176;
 *   2. assume `feedback_command` por um vínculo SET temporário (como a 0176 faz na troca de dono) e
 *      derruba as duas funções dele; derruba as outras duas e as cinco políticas da 0176;
 *   3. recria as quatro políticas da 0072 com o texto do próprio arquivo da 0072;
 *   4. revoga o que o papel tem e apaga o papel;
 *   5. restaura o ACL de tabela e de coluna exatamente como na impressão de antes;
 *   6. apaga a linha da 0176 no ledger e o marcador;
 *   7. confere: impressão digital igual à de antes, campo a campo; senão aborta tudo.
 * Sem `--commit`, faz tudo e desfaz no fim (ensaio). Nenhum dado de Feedback é alterado.
 *
 * Uso (a URL vem do ambiente; nunca em argumento nem em log; o ref do projeto tem de constar dela):
 *   FEEDBACK_0176_ROLLBACK_DATABASE_URL=… npx tsx scripts/security/feedback-0176-rollback.ts --expected-ref <ref> --capture antes.json
 *   FEEDBACK_0176_ROLLBACK_DATABASE_URL=… npx tsx scripts/security/feedback-0176-rollback.ts --expected-ref <ref> --before antes.json [--commit]
 */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import postgres, { type Sql } from 'postgres';

import {
  FEEDBACK_TABLES,
  FINGERPRINT_KEYS,
  MARKER_0176,
  fingerprint0176,
  fingerprintDiff,
  parseAcl,
  splitTableAcl,
  type Fingerprint0176,
} from './feedback-0176-state';

const TAG = '0176_feedback_least_privilege';
const SUBMIT =
  'public.feedback_submit(uuid, text, text, feedback_category, feedback_priority, text, text, text)';
const STATE =
  'public.feedback_submission_state(uuid, text, text, feedback_category, feedback_priority)';
const POLICIES_0176: [string, string][] = [
  ['feedback_suggestions_command_read', 'feedback_suggestions'],
  ['feedback_suggestions_command_insert', 'feedback_suggestions'],
  ['feedback_history_command_insert', 'feedback_history'],
  ['feedback_suggestions_read', 'feedback_suggestions'],
  ['feedback_history_read', 'feedback_history'],
];
const ROLE_NAME = /^[a-z_][a-z0-9_]*$/u;

export class RollbackRefused extends Error {}
class DryRun extends Error {}

/** Hash do Drizzle (sha256 do arquivo) e `when` do journal da 0176 da árvore. */
export async function expected0176(root = process.cwd()) {
  const folder = path.join(root, 'drizzle/migrations');
  const body = await readFile(path.join(folder, `${TAG}.sql`));
  const journal = JSON.parse(await readFile(path.join(folder, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string; when: number }[];
  };
  const entry = journal.entries.find((e) => e.tag === TAG);
  if (!entry) throw new RollbackRefused('a 0176 não está no journal desta árvore');
  return { hash: createHash('sha256').update(body).digest('hex'), when: String(entry.when) };
}

/** As quatro políticas da 0072, com o texto do próprio arquivo (o hash do catálogo tem de bater). */
export async function policies0072(root = process.cwd()): Promise<string[]> {
  const file = (await readdir(path.join(root, 'drizzle/migrations'))).find((f) =>
    f.startsWith('0072_'),
  );
  if (!file) throw new RollbackRefused('0072 não encontrada na árvore');
  const body = await readFile(path.join(root, 'drizzle/migrations', file), 'utf8');
  const found = [
    ...body.matchAll(
      /CREATE POLICY feedback_(?:suggestions|history)_(?:read|write) ON public\.feedback_(?:suggestions|history)[\s\S]*?\n {2}\);/gu,
    ),
  ].map((m) => m[0]);
  if (found.length !== 4)
    throw new RollbackRefused(`0072: esperadas 4 políticas, achadas ${found.length}`);
  return found;
}

function ident(role: string) {
  if (role === '') return 'PUBLIC';
  if (!ROLE_NAME.test(role)) throw new RollbackRefused(`nome de papel não suportado: ${role}`);
  return `"${role}"`;
}

export interface RollbackResult {
  committed: boolean;
  before: Fingerprint0176;
  during: Fingerprint0176;
  after: Fingerprint0176;
}

/**
 * Executa o recuo. `sql` é a conexão do migrador (dono das tabelas, CREATEROLE e ADMIN sobre
 * `feedback_command`). Lança `RollbackRefused` antes de mudar qualquer coisa se o estado não confere.
 */
export async function rollback0176(
  sql: Sql,
  before: Fingerprint0176,
  options: { commit: boolean; root?: string },
): Promise<RollbackResult> {
  const expected = await expected0176(options.root);
  const policies = await policies0072(options.root);
  if (before.marker !== 0 || before.command_role !== 0 || before.functions !== 0)
    throw new RollbackRefused('a impressão de antes não é de um estado sem a 0176');
  for (const key of FINGERPRINT_KEYS)
    if (!(key in before)) throw new RollbackRefused(`impressão de antes sem o campo ${key}`);

  let result: RollbackResult | undefined;
  try {
    await sql.begin(async (raw) => {
      const tx = raw as unknown as Sql;
      await tx`set local lock_timeout = '3s'`;
      await tx`set local statement_timeout = '60s'`;
      const during = await fingerprint0176(tx);
      if (during.ledger_last_hash !== expected.hash || during.ledger_last !== expected.when)
        throw new RollbackRefused('a última linha do ledger não é a 0176 desta árvore');
      if (during.marker !== 1 || during.command_role !== 1)
        throw new RollbackRefused('marcador ou papel da 0176 ausentes');
      if (during.ledger !== before.ledger + 1 || during.owners !== before.owners)
        throw new RollbackRefused(
          'a impressão de antes não é deste alvo (ledger ou dono das tabelas)',
        );

      const [me] = await tx<{ user: string; super: boolean; pg16: boolean }[]>`select
          current_user::text "user", (select rolsuper from pg_roles where rolname = current_user) super,
          current_setting('server_version_num')::int >= 160000 pg16`;
      const owners = splitTableAcl(before.owners);
      for (const table of FEEDBACK_TABLES)
        if (owners.get(table) !== me!.user && !me!.super)
          throw new RollbackRefused(`quem aplica não é o dono de ${table}`);

      // 2. Funções do comando, como o próprio papel (vínculo SET temporário, sem INHERIT).
      if (!me!.super) {
        await tx.unsafe(
          me!.pg16
            ? `GRANT feedback_command TO ${ident(me!.user)} WITH INHERIT FALSE, SET TRUE`
            : `GRANT feedback_command TO ${ident(me!.user)}`,
        );
      }
      await tx.unsafe('SET LOCAL ROLE feedback_command');
      await tx.unsafe(`DROP FUNCTION ${SUBMIT}`);
      await tx.unsafe(`DROP FUNCTION ${STATE}`);
      await tx.unsafe('RESET ROLE');
      if (!me!.super) await tx.unsafe(`REVOKE feedback_command FROM ${ident(me!.user)}`);
      await tx.unsafe('DROP FUNCTION public.feedback_protocol(uuid, uuid, uuid)');
      await tx.unsafe('DROP FUNCTION public.feedback_rate_limit()');
      for (const [name, table] of POLICIES_0176)
        await tx.unsafe(`DROP POLICY ${name} ON public.${table}`);

      // 3. Políticas da 0072.
      for (const statement of policies) await tx.unsafe(statement);

      // 4. Papel.
      await tx.unsafe(
        'REVOKE ALL ON public.feedback_suggestions, public.feedback_history FROM feedback_command',
      );
      await tx.unsafe('REVOKE ALL ON SCHEMA public FROM feedback_command');
      await tx.unsafe('DROP ROLE feedback_command');

      // 5. ACL exato de antes: zera todo beneficiário fora o dono e regrava na ordem do arquivo.
      const tableAcl = splitTableAcl(before.table_acl);
      const columnAcl = splitTableAcl(before.column_acl);
      for (const table of FEEDBACK_TABLES) {
        const owner = owners.get(table)!;
        const text = tableAcl.get(table);
        if (!text) throw new RollbackRefused(`impressão de antes sem ACL explícito de ${table}`);
        const items = parseAcl(text);
        const grantees = await tx<{ grantee: string }[]>`select distinct
            case when g.grantee = 0 then '' else pg_get_userbyid(g.grantee) end grantee
          from (
            select (aclexplode(c.relacl)).grantee from pg_class c where c.oid = ${`public.${table}`}::regclass and c.relacl is not null
            union
            select (aclexplode(a.attacl)).grantee from pg_attribute a where a.attrelid = ${`public.${table}`}::regclass and a.attacl is not null
          ) g`;
        for (const { grantee } of grantees)
          if (grantee !== owner)
            await tx.unsafe(`REVOKE ALL ON TABLE public.${table} FROM ${ident(grantee)}`);
        for (const item of items) {
          if (item.grantor !== owner)
            throw new RollbackRefused(`${table}: concedente diferente do dono (${item.grantor})`);
          if (item.grantee === owner) continue;
          for (const grantable of [false, true]) {
            const names = item.privileges
              .filter((p) => p.grantable === grantable)
              .map((p) => p.name);
            if (names.length > 0)
              await tx.unsafe(
                `GRANT ${names.join(', ')} ON TABLE public.${table} TO ${ident(item.grantee)}${grantable ? ' WITH GRANT OPTION' : ''}`,
              );
          }
        }
      }
      for (const [column, text] of columnAcl) {
        const [table, attname] = column.split('.') as [string, string];
        if (!(FEEDBACK_TABLES as readonly string[]).includes(table) || !ROLE_NAME.test(attname))
          throw new RollbackRefused(`coluna fora do contrato: ${column}`);
        for (const item of parseAcl(text)) {
          if (item.grantor !== owners.get(table))
            throw new RollbackRefused(`${column}: concedente diferente do dono`);
          for (const p of item.privileges)
            await tx.unsafe(
              `GRANT ${p.name} (${attname}) ON TABLE public.${table} TO ${ident(item.grantee)}${p.grantable ? ' WITH GRANT OPTION' : ''}`,
            );
        }
      }

      // 6. Ledger e marcador.
      const removed = await tx`delete from drizzle.__drizzle_migrations
        where hash = ${expected.hash} and created_at::text = ${expected.when} returning id`;
      if (removed.length !== 1) throw new RollbackRefused('linha da 0176 no ledger não é única');
      await tx`delete from public._schema_version where version = ${MARKER_0176}`;

      // 7. Conferência.
      const after = await fingerprint0176(tx);
      const diff = fingerprintDiff(after, before);
      if (diff.length > 0)
        throw new RollbackRefused(
          `estado final diferente da impressão de antes: ${JSON.stringify(diff)}`,
        );
      result = { committed: options.commit, before, during, after };
      if (!options.commit) throw new DryRun();
    });
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }
  return result!;
}

async function main() {
  const url = process.env.FEEDBACK_0176_ROLLBACK_DATABASE_URL;
  if (!url) throw new Error('defina FEEDBACK_0176_ROLLBACK_DATABASE_URL');
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i < 0 ? null : (process.argv[i + 1] ?? '');
  };
  const ref = arg('--expected-ref');
  if (!ref || !/^[a-z0-9]{20}$/u.test(ref))
    throw new Error('--expected-ref <ref do projeto> é obrigatório');
  if (
    !new URL(url).hostname.includes(ref) &&
    !decodeURIComponent(new URL(url).username).includes(ref)
  )
    throw new Error('a URL não é do projeto informado em --expected-ref');
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => undefined });
  try {
    const capture = arg('--capture');
    if (capture) {
      await writeFile(capture, `${JSON.stringify(await fingerprint0176(sql), null, 2)}\n`, {
        flag: 'wx',
      });
      console.log(`impressão digital gravada em ${capture}`);
      return;
    }
    const beforeFile = arg('--before');
    if (!beforeFile) throw new Error('use --capture <arquivo> ou --before <arquivo> [--commit]');
    const before = JSON.parse(await readFile(beforeFile, 'utf8')) as Fingerprint0176;
    const result = await rollback0176(sql, before, { commit: process.argv.includes('--commit') });
    console.log(
      result.committed
        ? 'recuo da 0176 confirmado: estado igual à impressão de antes'
        : 'ensaio do recuo: conferido e desfeito (use --commit para confirmar)',
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
