/**
 * Trava fail-closed das trilhas append-only para rotinas que falam DIRETO com o banco (specs `e2e/production-*`,
 * scripts de manutenção). O banco já recusa quando a barreira está instalada (0171 na trilha da clínica, 0172 na da
 * plataforma); esta trava recusa ANTES de a instrução sair do processo, inclusive onde a barreira ainda não existe
 * (Production em 0168 até o release TISS). Ela não substitui a barreira nem cria um segundo sistema de auditoria: só
 * impede que uma rotina de teste apague, reescreva ou desligue a proteção de uma trilha.
 *
 * Recusa, em qualquer texto SQL que o cliente receba (template, `unsafe`, transação, savepoint, conexão reservada):
 *   - DELETE, UPDATE, TRUNCATE, ALTER TABLE e DROP sobre `audit_events` (e partições `audit_events_AAAA_MM`),
 *     `hi_account_events` e `super_admin_actions`;
 *   - `session_replication_role` (o modo `replica` desliga gatilhos que não são ALWAYS);
 *   - com `cascade`: DELETE/TRUNCATE de `clinics`, que cascateia para `hi_account_events` (FK ON DELETE CASCADE);
 *   - com `insert`: INSERT direto numa trilha (linha forjada; quem grava a trilha é o app).
 *
 * A anonimização LGPD (`anonymizePatientAuditTrail`) é a única alteração que a barreira aceita e não passa por aqui:
 * ela roda no app, não numa rotina de teste.
 */

const TRAIL = String.raw`(?:audit_events(?:_\d{4}_\d{2})?|hi_account_events|super_admin_actions)`;
/** `public.`, `"public".`, aspas no nome: tudo opcional. */
const QUALIFIED = (name: string) => String.raw`(?:"?public"?\s*\.\s*)?"?${name}"?`;
/** Nomes que vêm antes na lista (`a, b, `): só identificadores e vírgulas, nunca texto livre. */
const NAMES = String.raw`(?:[\w."]+\s*,\s*)*`;
/** Começo da lista de um TRUNCATE: `[TABLE] [ONLY] a, b, `. */
const TABLE_LIST = String.raw`(?:table\s+)?(?:only\s+)?${NAMES}`;

export type ProtectedTrailRule =
  | 'delete'
  | 'update'
  | 'truncate'
  | 'alter'
  | 'drop'
  | 'replication-role'
  | 'cascade'
  | 'insert';

const BASE_RULES: ReadonlyArray<{ rule: ProtectedTrailRule; pattern: RegExp }> = [
  {
    rule: 'delete',
    pattern: new RegExp(
      String.raw`\bdelete\s+from\s+(?:only\s+)?${QUALIFIED(TRAIL)}(?![\w$])`,
      'iu',
    ),
  },
  {
    rule: 'update',
    pattern: new RegExp(String.raw`\bupdate\s+(?:only\s+)?${QUALIFIED(TRAIL)}(?![\w$])`, 'iu'),
  },
  {
    rule: 'truncate',
    pattern: new RegExp(String.raw`\btruncate\s+${TABLE_LIST}${QUALIFIED(TRAIL)}(?![\w$])`, 'iu'),
  },
  {
    rule: 'alter',
    pattern: new RegExp(
      String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${QUALIFIED(TRAIL)}(?![\w$])`,
      'iu',
    ),
  },
  {
    rule: 'drop',
    pattern: new RegExp(
      String.raw`\bdrop\s+(?:table\s+(?:if\s+exists\s+)?${NAMES}|trigger\s+(?:if\s+exists\s+)?[\w"]+\s+on\s+(?:only\s+)?)${QUALIFIED(TRAIL)}(?![\w$])`,
      'iu',
    ),
  },
  { rule: 'replication-role', pattern: /\bsession_replication_role\b/iu },
];

const CASCADE_RULES: ReadonlyArray<{ rule: ProtectedTrailRule; pattern: RegExp }> = [
  {
    rule: 'cascade',
    pattern: new RegExp(
      String.raw`\b(?:delete\s+from\s+(?:only\s+)?|truncate\s+${TABLE_LIST})${QUALIFIED('clinics')}(?![\w$])`,
      'iu',
    ),
  },
];

const INSERT_RULES: ReadonlyArray<{ rule: ProtectedTrailRule; pattern: RegExp }> = [
  {
    rule: 'insert',
    pattern: new RegExp(String.raw`\binsert\s+into\s+${QUALIFIED(TRAIL)}(?![\w$])`, 'iu'),
  },
];

export interface ProtectedTrailOptions {
  /** Recusa também DELETE/TRUNCATE de `clinics` (cascata para `hi_account_events`). */
  cascade?: boolean;
  /** Recusa também INSERT direto numa trilha. */
  insert?: boolean;
}

export interface ProtectedTrailViolation {
  rule: ProtectedTrailRule;
  /** Trecho que casou (já é SQL do próprio código; não carrega parâmetros). */
  excerpt: string;
}

/** Devolve a primeira instrução que mexeria numa trilha protegida, ou `null`. Não executa nada. */
export function findProtectedTrailMutation(
  text: string,
  options: ProtectedTrailOptions = {},
): ProtectedTrailViolation | null {
  const rules = [
    ...BASE_RULES,
    ...(options.cascade ? CASCADE_RULES : []),
    ...(options.insert ? INSERT_RULES : []),
  ];
  for (const { rule, pattern } of rules) {
    const match = pattern.exec(text);
    if (match) return { rule, excerpt: match[0].replace(/\s+/gu, ' ').slice(0, 120) };
  }
  return null;
}

export class ProtectedTrailMutationError extends Error {
  readonly code = 'PROTECTED_TRAIL_MUTATION';
  constructor(readonly violation: ProtectedTrailViolation) {
    super(
      `trilha append-only protegida: instrução recusada antes de ir ao banco (${violation.rule}: "${violation.excerpt}")`,
    );
    this.name = 'ProtectedTrailMutationError';
  }
}

type AnyFunction = (...args: unknown[]) => unknown;
const TRAIL_IDENTIFIER = new RegExp(String.raw`^${TRAIL}$`, 'iu');

/**
 * Embrulha um cliente postgres.js (ou qualquer função tag de SQL com `unsafe`/`begin`/`savepoint`/`reserve`) e
 * recusa, com {@link ProtectedTrailMutationError}, toda instrução que {@link findProtectedTrailMutation} acusar.
 * Padrão das specs de Production: `cascade` e `insert` ligados (a rotina de teste não grava nem apaga trilha).
 */
export function guardProtectedTrails<T extends object>(
  client: T,
  options: ProtectedTrailOptions = { cascade: true, insert: true },
): T {
  const check = (text: string) => {
    const violation = findProtectedTrailMutation(text, options);
    if (violation) throw new ProtectedTrailMutationError(violation);
  };
  const wrapCallback = (args: unknown[]) =>
    args.map((arg) =>
      typeof arg === 'function'
        ? (inner: object, ...rest: unknown[]) =>
            (arg as AnyFunction)(guardProtectedTrails(inner, options), ...rest)
        : arg,
    );
  return new Proxy(client, {
    apply(target, thisArg, args: unknown[]) {
      const [first] = args;
      if (Array.isArray(first) && 'raw' in first) {
        // Template: os nomes de tabela estão no texto fixo; os buracos viram `$n` (parâmetros não são SQL).
        check((first as readonly string[]).join(' $n '));
      } else if (typeof first === 'string' && TRAIL_IDENTIFIER.test(first.trim())) {
        // `sql('audit_events')` (identificador montado fora do texto): recusa por precaução.
        throw new ProtectedTrailMutationError({
          rule: 'delete',
          excerpt: `identificador ${first.trim()}`,
        });
      }
      return Reflect.apply(target as AnyFunction, thisArg, args);
    },
    get(target, prop, receiver) {
      const value: unknown = Reflect.get(target, prop, receiver);
      if (typeof value !== 'function') return value;
      const fn = value as AnyFunction;
      if (prop === 'unsafe') {
        return (text: unknown, ...rest: unknown[]) => {
          check(String(text));
          return fn.call(target, text, ...rest);
        };
      }
      if (prop === 'begin' || prop === 'savepoint') {
        return (...args: unknown[]) => fn.apply(target, wrapCallback(args));
      }
      if (prop === 'reserve') {
        return async (...args: unknown[]) =>
          guardProtectedTrails((await fn.apply(target, args)) as object, options);
      }
      return fn.bind(target);
    },
  });
}
