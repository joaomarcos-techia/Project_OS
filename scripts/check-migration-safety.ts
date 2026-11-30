/**
 * Guard anti-migration destrutiva (gap 1.3).
 *
 * Varre `drizzle/migrations/*.sql` por operações que APAGAM DADOS
 * (DROP TABLE/COLUMN/SCHEMA/DATABASE, TRUNCATE). Um DROP acidental — gerado por
 * `drizzle-kit generate` ao renomear/remover uma coluna no schema, por exemplo —
 * pode destruir dados em produção sem aviso. Este checker é o gate fail-closed.
 *
 * Objetos NÃO-destrutivos de dados (DROP POLICY/TRIGGER/INDEX/FUNCTION/TYPE/
 * CONSTRAINT) são recriáveis e NÃO disparam o gate.
 *
 * Escape hatch (operação destrutiva intencional, ex.: remover coluna deprecada
 * APÓS migração de dados): adicione no arquivo da migration a linha de aprovação
 *     -- migration:destructive-approved <motivo + quem aprovou>
 *
 * Uso:
 *   - CLI:  `pnpm check:migrations`  (CI / pré-merge)
 *   - Import: `assertMigrationsSafe()` é chamado no pré-flight do db:migrate:prod.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const MIGRATIONS_DIR = resolve(process.cwd(), 'drizzle/migrations');
const APPROVAL_MARKER = /migration:destructive-approved/i;

const DESTRUCTIVE: ReadonlyArray<{ kind: string; re: RegExp }> = [
  { kind: 'DROP TABLE', re: /\bdrop\s+table\b/i },
  { kind: 'DROP COLUMN', re: /\bdrop\s+column\b/i },
  { kind: 'DROP SCHEMA', re: /\bdrop\s+schema\b/i },
  { kind: 'DROP DATABASE', re: /\bdrop\s+database\b/i },
  { kind: 'TRUNCATE', re: /\btruncate\b/i },
];

/**
 * `TRUNCATE` é AMBÍGUO em SQL: é um COMANDO (`TRUNCATE tabela` — apaga dados) e
 * também o nome de um PRIVILÉGIO (`REVOKE ... TRUNCATE ... FROM role` — que é o
 * OPOSTO de apagar: endurece a permissão).
 *
 * Sem distinguir os dois, o gate dá falso positivo justamente nas migrations que
 * ENDURECEM permissões (0040), e a única saída seria marcar o arquivo inteiro com
 * `destructive-approved` — o que silenciaria o gate para um `DROP TABLE` futuro no
 * MESMO arquivo. Um falso positivo que ensina a desligar o alarme é pior do que
 * não ter alarme.
 *
 * Regra: dentro de um statement GRANT/REVOKE, `TRUNCATE` é privilégio, não comando.
 * `DROP *` segue valendo em qualquer contexto (não há privilégio chamado "DROP").
 */
const PRIVILEGE_STATEMENT = /^\s*(grant|revoke)\b/i;

/**
 * `ALTER DEFAULT PRIVILEGES ... REVOKE TRUNCATE ... ON TABLES FROM anon` é o MESMO
 * caso do REVOKE direto — TRUNCATE é o privilégio —, mas o statement começa com
 * ALTER, então PRIVILEGE_STATEMENT não o reconhece.
 *
 * Isso importa porque `ALTER DEFAULT PRIVILEGES` é justamente o mecanismo que fecha
 * a CAUSA do achado A13 (o default ACL do Supabase concede TRUNCATE a anon em toda
 * tabela NOVA; um REVOKE simples só limpa as que já existem). Sem esta linha o gate
 * dá falso positivo exatamente na migration que endurece as permissões de todas as
 * tabelas futuras — e a única saída seria `destructive-approved`, silenciando o gate
 * para o arquivo inteiro. Mesmo raciocínio que motivou PRIVILEGE_STATEMENT.
 */
const DEFAULT_PRIVILEGE_STATEMENT = /^\s*alter\s+default\s+privileges\b/i;

/**
 * `CREATE TRIGGER ... BEFORE TRUNCATE ON tabela` também traz a palavra sem apagar nada: ali
 * TRUNCATE é o EVENTO que o gatilho escuta, e um gatilho assim existe para RECUSAR o esvaziamento
 * (trilha append-only de `super_admin_actions`). Sem esta linha, a única saída seria
 * `destructive-approved` no arquivo inteiro, o mesmo falso positivo das duas regras acima.
 *
 * A isenção vale só para o statement que DEFINE o gatilho. Um TRUNCATE-comando depois dele e a
 * palavra dentro do corpo de uma função continuam acusados (src/lib/db/migration-safety.test.ts).
 */
const TRIGGER_DEFINITION_STATEMENT =
  /^\s*create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\b/i;
const TRUNCATE_KIND = 'TRUNCATE';

/**
 * O mesmo raciocínio onde o começo do statement não ajuda: o `REVOKE ... TRUNCATE` dentro de um bloco `DO $$` (o
 * statement começa com `DO`), dentro de `EXECUTE 'REVOKE ...'`/`format('REVOKE ...')`, e o EVENTO de gatilho
 * `BEFORE TRUNCATE`, que é o OPOSTO de apagar: o gatilho existe para RECUSAR o TRUNCATE (0171, trilhas append-only).
 * Benigno só quando o `TRUNCATE` é item da lista de privilégios logo depois de GRANT/REVOKE, ou o evento logo depois de
 * BEFORE/AFTER/OR. Um `TRUNCATE tabela` de verdade continua acusado em qualquer lugar, inclusive dentro de `EXECUTE`.
 */
const TRUNCATE_AS_PRIVILEGE =
  /\b(?:grant|revoke)\s+(?:(?:select|insert|update|delete|truncate|references|trigger|maintain)\s*,\s*)*truncate\b/giu;
const TRUNCATE_AS_TRIGGER_EVENT = /\b(?:before|after|or)\s+truncate\b/giu;

/** Posições (fim do token `truncate`) em que o TRUNCATE é privilégio ou evento de gatilho. */
function benignTruncateEnds(statement: string): Set<number> {
  const ends = new Set<number>();
  for (const re of [TRUNCATE_AS_PRIVILEGE, TRUNCATE_AS_TRIGGER_EVENT]) {
    re.lastIndex = 0;
    for (let m = re.exec(statement); m; m = re.exec(statement)) ends.add(m.index + m[0].length);
  }
  return ends;
}

/** O primeiro TRUNCATE do statement que é COMANDO (nem privilégio nem evento de gatilho), se houver. */
function firstTruncateCommand(statement: string): RegExpExecArray | null {
  const benign = benignTruncateEnds(statement);
  const all = /\btruncate\b/giu;
  for (let m = all.exec(statement); m; m = all.exec(statement)) {
    if (!benign.has(m.index + m[0].length)) return m;
  }
  return null;
}

export interface Finding {
  file: string;
  line: number;
  kind: string;
  text: string;
}

/** Drizzle compares logical timestamps, not filename prefixes, when choosing pending DDL. */
export function assertMigrationJournalOrder(raw: unknown): void {
  const journal = z
    .object({
      entries: z
        .array(
          z.object({
            idx: z.number().int().nonnegative(),
            when: z.number().int().nonnegative(),
            tag: z.string().regex(/^\d{4}_[a-z0-9_]+$/),
          }),
        )
        .min(1),
    })
    .parse(raw);
  for (const [index, entry] of journal.entries.entries()) {
    const previous = journal.entries[index - 1];
    if (
      entry.idx !== index ||
      !entry.tag.startsWith(`${String(index).padStart(4, '0')}_`) ||
      (previous && entry.when <= previous.when)
    )
      throw new Error(
        `Migration journal order invalid at index ${index}; preserve applied history and fix only unapplied entries`,
      );
  }
}

/** Remove a parte de comentário (`-- ...`) para não casar keywords em docs/comentários. */
function stripComment(line: string): string {
  const i = line.indexOf('--');
  return i === -1 ? line : line.slice(0, i);
}

/**
 * Varre UM arquivo SQL. Statement a statement (não linha a linha), porque saber se
 * um `TRUNCATE` é comando ou privilégio exige o começo do statement — que pode
 * estar numa linha anterior (`REVOKE ...\n  ON tabela FROM role;`).
 *
 * Exportada para teste (`src/lib/db/migration-safety.test.ts`).
 */
export function scanSql(file: string, raw: string): Finding[] {
  const findings: Finding[] = [];
  const originalLines = raw.split(/\r?\n/);
  // Tira comentários preservando as quebras de linha, para a contagem não deslizar.
  const code = originalLines.map(stripComment).join('\n');

  let cursor = 0;
  for (const statement of code.split(';')) {
    const isPrivilegeStatement =
      PRIVILEGE_STATEMENT.test(statement) || DEFAULT_PRIVILEGE_STATEMENT.test(statement);
    const isTriggerDefinition = TRIGGER_DEFINITION_STATEMENT.test(statement);
    for (const d of DESTRUCTIVE) {
      // Dentro de GRANT/REVOKE, TRUNCATE é o nome do privilégio; num CREATE TRIGGER, é o evento
      // escutado (#59). Nenhum dos dois apaga nada. Fora deles, só conta o TRUNCATE que é COMANDO
      // (`firstTruncateCommand`: o REVOKE dentro de DO/EXECUTE e o evento `BEFORE TRUNCATE` num
      // corpo de função, como na 0171, não contam; um `TRUNCATE tabela` continua acusado).
      if (d.kind === TRUNCATE_KIND && (isPrivilegeStatement || isTriggerDefinition)) continue;
      const match =
        d.kind === TRUNCATE_KIND ? firstTruncateCommand(statement) : d.re.exec(statement);
      if (!match) continue;
      const line = code.slice(0, cursor + match.index).split('\n').length;
      findings.push({
        file,
        line,
        kind: d.kind,
        text: (originalLines[line - 1] ?? '').trim().slice(0, 120),
      });
    }
    cursor += statement.length + 1; // +1 = o ';' consumido pelo split
  }
  return findings;
}

export function scanMigrations(): { findings: Finding[]; approved: string[] } {
  assertMigrationJournalOrder(
    JSON.parse(readFileSync(resolve(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')),
  );
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const findings: Finding[] = [];
  const approved: string[] = [];
  for (const file of files) {
    const raw = readFileSync(resolve(MIGRATIONS_DIR, file), 'utf8');
    const isApproved = APPROVAL_MARKER.test(raw);
    if (isApproved) {
      approved.push(file);
      continue; // arquivo explicitamente aprovado — não reporta
    }
    findings.push(...scanSql(file, raw));
  }
  return { findings, approved };
}

/** Lança se houver destrutivo não-aprovado. Usado no pré-flight do migrate:prod. */
export function assertMigrationsSafe(): void {
  const { findings } = scanMigrations();
  if (findings.length === 0) return;
  const lines = findings.map((f) => `  ${f.file}:${f.line}  ${f.kind}  →  ${f.text}`).join('\n');
  throw new Error(
    `Migração destrutiva NÃO-APROVADA detectada (gap 1.3):\n${lines}\n\n` +
      'Se for intencional, adicione no arquivo da migration:\n' +
      '  -- migration:destructive-approved <motivo + quem aprovou>',
  );
}

function main(): void {
  const { findings, approved } = scanMigrations();
  if (approved.length > 0) {
    console.log(
      `[check:migrations] ${approved.length} migration(s) com DROP/TRUNCATE aprovado(s): ${approved.join(', ')}`,
    );
  }
  if (findings.length === 0) {
    console.log('[check:migrations] OK — nenhuma operação destrutiva não-aprovada.');
    return;
  }
  console.error('[check:migrations] BLOQUEADO — operações que APAGAM DADOS sem aprovação:\n');
  for (const f of findings) console.error(`  ${f.file}:${f.line}  ${f.kind}\n    ${f.text}`);
  console.error(
    '\nUm DROP/TRUNCATE acidental em prod pode apagar dados. Se for INTENCIONAL\n' +
      '(ex.: remover coluna deprecada após migrar os dados), adicione no topo do\n' +
      'arquivo da migration:\n' +
      '  -- migration:destructive-approved <motivo + quem aprovou>',
  );
  process.exitCode = 1;
}

// Roda como CLI; não executa quando importado (pré-flight do migrate:prod).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
