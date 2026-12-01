import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  DEV_MIGRATION_LIMITS,
  PRODUCTION_MIGRATION_LIMITS,
  assertSessionLimits,
  describeMigrationFailure,
  durationMs,
  migrateWithSessionLimits,
  settingMatches,
  type SessionLimits,
} from '../../../scripts/migrate-session-limits';

describe('limites de sessão do migrador', () => {
  it('converte só durações explícitas e positivas', () => {
    expect(durationMs('3s')).toBe(3_000);
    expect(durationMs('500ms')).toBe(500);
    expect(durationMs('2min')).toBe(120_000);
    for (const bad of ['0s', '3', '3 s', '-1s', '1h', '', 'infinity']) {
      expect(() => durationMs(bad), bad).toThrow();
    }
  });

  it('os limites da Production e do DEV passam na conferência', () => {
    expect(() => assertSessionLimits(PRODUCTION_MIGRATION_LIMITS)).not.toThrow();
    expect(() => assertSessionLimits(DEV_MIGRATION_LIMITS)).not.toThrow();
  });

  it('Production: lock_timeout abaixo do lock_timeout do runtime (15 s, 0071) e do statement_timeout (30 s)', () => {
    expect(durationMs(PRODUCTION_MIGRATION_LIMITS.lockTimeout)).toBeLessThan(15_000);
    expect(durationMs(PRODUCTION_MIGRATION_LIMITS.lockTimeout)).toBeLessThan(30_000);
    expect(PRODUCTION_MIGRATION_LIMITS.applicationName).toBe('qoro-migrate-prod');
  });

  it('recusa combinações incoerentes', () => {
    const base = PRODUCTION_MIGRATION_LIMITS;
    const cases: [Partial<SessionLimits>, RegExp][] = [
      [{ lockTimeout: '100ms' }, /lock_timeout/u],
      [{ lockTimeout: '20s' }, /lock_timeout/u],
      [{ statementTimeout: '3s' }, /statement_timeout precisa/u],
      [{ statementTimeout: '11min', transactionTimeout: '20min' }, /10 min/u],
      [{ transactionTimeout: '30s' }, /transaction_timeout/u],
      [{ idleInTransactionTimeout: '1s' }, /idle_in_transaction/u],
      [{ applicationName: 'qoro migrate; drop' }, /application_name/u],
    ];
    for (const [patch, error] of cases) {
      expect(() => assertSessionLimits({ ...base, ...patch }), JSON.stringify(patch)).toThrow(
        error,
      );
    }
  });

  it('compara o valor normalizado pelo Postgres (60s aparece como 1min)', () => {
    expect(settingMatches('60s', '1min')).toBe(true);
    expect(settingMatches('120s', '2min')).toBe(true);
    expect(settingMatches('3s', '3s')).toBe(true);
    expect(settingMatches('3s', '0')).toBe(false);
    expect(settingMatches('3s', '')).toBe(false);
  });

  it('classifica as desistências por tempo e o resto', () => {
    const pgError = (code: string, message: string) => Object.assign(new Error(message), { code });
    expect(describeMigrationFailure(pgError('55P03', 'canceling statement due to lock timeout'))).toMatchObject({
      code: '55P03',
      timeout: true,
    });
    expect(describeMigrationFailure(pgError('57014', 'canceling statement due to statement timeout')).timeout).toBe(true);
    expect(describeMigrationFailure(pgError('25P04', 'terminating connection due to transaction timeout')).timeout).toBe(true);
    expect(
      describeMigrationFailure(new Error('terminating connection due to idle-in-transaction timeout')).timeout,
    ).toBe(true);
    // Como o Drizzle 0.45 entrega: "Failed query: …" com o erro do Postgres em `cause` (visto no ensaio do CI).
    const wrapped = new Error('Failed query: \n\nCREATE TRIGGER audit_events_append_only_row …', {
      cause: pgError('55P03', 'canceling statement due to lock timeout'),
    });
    expect(describeMigrationFailure(wrapped)).toMatchObject({ code: '55P03', timeout: true });
    expect(
      describeMigrationFailure(
        new Error('Failed query', { cause: new Error('terminating connection due to transaction timeout') }),
      ),
    ).toMatchObject({ timeout: true });
    expect(describeMigrationFailure(pgError('42P07', 'relation already exists'))).toMatchObject({
      code: '42P07',
      timeout: false,
    });
  });
});

type Sql = Parameters<typeof migrateWithSessionLimits>[0];

/** Conexão falsa: grava o que foi pedido; `ignoreSet` simula o pooler que não guarda SET de sessão. */
function fakeSql(options: { ignoreSet?: boolean; version?: number; prepare?: boolean }) {
  const calls: string[] = [];
  const state = new Map<string, string>([
    ['lock_timeout', '0'],
    ['statement_timeout', '2min'],
    ['idle_in_transaction_session_timeout', '0'],
    ['transaction_timeout', '0'],
    ['application_name', 'qualquer'],
  ]);
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    calls.push(text.replace(/\s+/gu, ' ').trim());
    if (text.includes('server_version_num')) return Promise.resolve([{ v: options.version ?? 170006 }]);
    if (text.includes('set_config')) {
      if (!options.ignoreSet) state.set(String(values[0]), String(values[1]));
      return Promise.resolve([{}]);
    }
    if (text.includes("current_setting('lock_timeout')")) {
      return Promise.resolve([
        {
          lt: state.get('lock_timeout'),
          st: state.get('statement_timeout'),
          it: state.get('idle_in_transaction_session_timeout'),
          tt: state.get('transaction_timeout'),
          app: state.get('application_name'),
        },
      ]);
    }
    return Promise.resolve([]);
  };
  const sql = Object.assign(tag, {
    options: { prepare: options.prepare ?? false },
    unsafe: (text: string) => {
      calls.push(text);
      return Promise.resolve([]);
    },
  });
  return { sql: sql as unknown as Sql, calls };
}

describe('migrateWithSessionLimits (fail-closed antes do migrador)', () => {
  it('recusa quando o pooler não guarda os limites e ainda faz RESET', async () => {
    const { sql, calls } = fakeSql({ ignoreSet: true });
    await expect(
      migrateWithSessionLimits(sql, 'drizzle/migrations', PRODUCTION_MIGRATION_LIMITS),
    ).rejects.toThrow(/limites de sessão não entraram/u);
    for (const name of [
      'lock_timeout',
      'statement_timeout',
      'idle_in_transaction_session_timeout',
      'application_name',
      'transaction_timeout',
    ]) {
      expect(calls).toContain(`RESET ${name}`);
    }
  });

  it('recusa conexão com prepared statement (blocos com vários comandos falhariam no meio)', async () => {
    const { sql, calls } = fakeSql({ prepare: true });
    await expect(
      migrateWithSessionLimits(sql, 'drizzle/migrations', PRODUCTION_MIGRATION_LIMITS),
    ).rejects.toThrow(/prepare: false/u);
    expect(calls).toHaveLength(0);
  });

  it('recusa limites incoerentes antes de qualquer conexão', async () => {
    const { sql, calls } = fakeSql({});
    await expect(
      migrateWithSessionLimits(sql, 'drizzle/migrations', {
        ...PRODUCTION_MIGRATION_LIMITS,
        lockTimeout: '90s',
      }),
    ).rejects.toThrow(/lock_timeout/u);
    expect(calls).toHaveLength(0);
  });
});

describe('db:migrate:prod usa o migrador limitado', () => {
  const source = readFileSync('scripts/db-migrate-prod.ts', 'utf8');
  it('não chama mais a CLI do drizzle-kit (sem lock_timeout pelo pooler de sessão)', () => {
    expect(source).not.toMatch(/(execSync|spawnSync|spawn)\([^;]*drizzle-kit/u);
    expect(source).not.toMatch(/localBinCommand/u);
    expect(source).toMatch(/migrateWithSessionLimits\(\s*migrator,\s*MIGRATIONS_DIR,\s*PRODUCTION_MIGRATION_LIMITS/u);
  });
  it('recusa o pooler de transação e não tenta de novo sozinho', () => {
    expect(source).toMatch(/port === '6543'\)\s*throw/u);
    // Uma única chamada ao migrador; a falha vira sentinela (MIGRATION_FAILED.md), nunca laço de nova tentativa.
    expect(source.match(/migrateWithSessionLimits\(/gu)).toHaveLength(1);
    expect(source).toMatch(/writeFailureSentinel\(migrateUrl, msg, backupPath\)/u);
  });
});
