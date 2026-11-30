import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  findProtectedTrailMutation,
  guardProtectedTrails,
  ProtectedTrailMutationError,
} from './protected-trail-guard';

const PROD = { cascade: true, insert: true } as const;

describe('findProtectedTrailMutation', () => {
  it.each([
    ['delete from audit_events where clinic_id = $1', 'delete'],
    ['DELETE FROM public.audit_events_2026_11 WHERE id = $1', 'delete'],
    ['delete from only "public"."audit_events" where true', 'delete'],
    ['  delete\n   from\n  hi_account_events where account_id = $1', 'delete'],
    ['delete from super_admin_actions', 'delete'],
    ["update audit_events set after = '{}'::jsonb where id = $1", 'update'],
    ['UPDATE public.super_admin_actions SET payload = $1', 'update'],
    ['truncate table public.outbox, audit_events cascade', 'truncate'],
    ['TRUNCATE hi_account_events', 'truncate'],
    ['alter table audit_events disable trigger audit_events_append_only_row', 'alter'],
    ['ALTER TABLE IF EXISTS public.audit_events DETACH PARTITION audit_events_2026_01', 'alter'],
    ['drop trigger super_admin_actions_append_only_row on public.super_admin_actions', 'drop'],
    ['drop table audit_events_2026_01', 'drop'],
    ["SET LOCAL session_replication_role = 'replica'", 'replication-role'],
  ])('recusa: %s', (text, rule) => {
    expect(findProtectedTrailMutation(text)?.rule).toBe(rule);
  });

  it.each([
    'select id::text from audit_events where clinic_id = $1',
    'select count(*)::int from public.audit_events a where a.clinic_id = $1',
    'delete from idempotency_keys where clinic_id = $1',
    'delete from audit_events_archive_index where id = $1',
    'update clinics set nome = $1 where id = $2',
    'delete from outbox where payload::text like $1',
    // Mencionar a trilha num valor ou numa outra tabela não é mexer nela.
    "insert into outbox (event_type) values ('audit_events.sealed')",
  ])('aceita leitura e outras tabelas: %s', (text) => {
    expect(findProtectedTrailMutation(text, PROD)).toBeNull();
  });

  it('cascata de clinics e INSERT na trilha só quando pedidos', () => {
    expect(findProtectedTrailMutation('delete from clinics where id = $1')).toBeNull();
    expect(findProtectedTrailMutation('delete from clinics where id = $1', PROD)?.rule).toBe(
      'cascade',
    );
    expect(findProtectedTrailMutation('truncate public.clinics cascade', PROD)?.rule).toBe(
      'cascade',
    );
    expect(findProtectedTrailMutation('insert into audit_events (id) values ($1)')).toBeNull();
    expect(
      findProtectedTrailMutation('insert into public.audit_events (id) values ($1)', PROD)?.rule,
    ).toBe('insert');
    expect(
      findProtectedTrailMutation('delete from clinics_settings where id = $1', PROD),
    ).toBeNull();
  });
});

/** Cliente falso no formato do postgres.js: função tag + `unsafe`, `begin`, `savepoint`, `reserve`, `json`. */
interface FakeSql {
  (strings: TemplateStringsArray | string, ...values: unknown[]): Promise<unknown[]>;
  unsafe(text: string): Promise<unknown[]>;
  begin(cb: (tx: FakeSql) => Promise<unknown>): Promise<unknown>;
  begin(mode: string, cb: (tx: FakeSql) => Promise<unknown>): Promise<unknown>;
  savepoint(cb: (sp: FakeSql) => Promise<unknown>): Promise<unknown>;
  reserve(): Promise<FakeSql>;
  json(value: unknown): unknown;
  end(): Promise<void>;
}

function fakeClient() {
  const executed: string[] = [];
  const tag = ((strings: TemplateStringsArray | string) => {
    executed.push(typeof strings === 'string' ? `ident:${strings}` : strings.join('?'));
    return Promise.resolve([]);
  }) as unknown as FakeSql;
  const begin = async (...args: unknown[]) => {
    const cb = args.find((a) => typeof a === 'function') as (tx: FakeSql) => Promise<unknown>;
    return cb(tag);
  };
  const end = vi.fn(() => Promise.resolve());
  Object.assign(tag, {
    unsafe: (text: string) => {
      executed.push(text);
      return Promise.resolve([]);
    },
    begin,
    savepoint: begin,
    reserve: () => Promise.resolve(tag),
    json: (value: unknown) => ({ json: value }),
    end,
  });
  return { client: tag, executed, end };
}

describe('guardProtectedTrails', () => {
  it('recusa DELETE da trilha no template, ANTES de executar', () => {
    const { client, executed } = fakeClient();
    const sql = guardProtectedTrails(client);
    const clinicId = 'c1';
    expect(() => sql`delete from audit_events where clinic_id = ${clinicId}::uuid`).toThrow(
      ProtectedTrailMutationError,
    );
    expect(executed).toEqual([]);
  });

  it('deixa passar leitura da trilha e limpeza das outras tabelas', async () => {
    const { client, executed, end } = fakeClient();
    const sql = guardProtectedTrails(client);
    await sql`select id::text from audit_events where clinic_id = ${'c1'}::uuid`;
    await sql`delete from idempotency_keys where clinic_id = ${'c1'}::uuid`;
    expect(executed).toHaveLength(2);
    expect(sql.json({ a: 1 })).toEqual({ json: { a: 1 } });
    await sql.end();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('a transação recebe o cliente travado: o DELETE dentro do begin rejeita e nada vai ao banco', async () => {
    const { client, executed } = fakeClient();
    const sql = guardProtectedTrails(client);
    await expect(
      sql.begin(async (tx) => {
        await tx`delete from outbox where clinic_id = ${'c1'}::uuid`;
        await tx`delete from audit_events where clinic_id = ${'c1'}::uuid`;
      }),
    ).rejects.toBeInstanceOf(ProtectedTrailMutationError);
    expect(executed).toEqual(['delete from outbox where clinic_id = ?::uuid']);
  });

  it('unsafe, savepoint e conexão reservada também passam pela trava', async () => {
    const { client } = fakeClient();
    const sql = guardProtectedTrails(client);
    expect(() => sql.unsafe("SET LOCAL session_replication_role = 'replica'")).toThrow(
      /replication-role/u,
    );
    await expect(sql.unsafe('RESET ROLE')).resolves.toEqual([]);
    await expect(
      sql.begin('isolation level serializable', async (tx) =>
        tx.savepoint(async (sp) => sp.unsafe('truncate table hi_account_events')),
      ),
    ).rejects.toBeInstanceOf(ProtectedTrailMutationError);
    const reserved = await sql.reserve();
    expect(() => reserved`delete from clinics where id = ${'c1'}::uuid`).toThrow(/cascade/u);
  });

  it('identificador montado fora do texto com o nome de uma trilha é recusado', () => {
    const { client } = fakeClient();
    const sql = guardProtectedTrails(client);
    expect(() => sql('super_admin_actions')).toThrow(ProtectedTrailMutationError);
    expect(() => sql('patients')).not.toThrow();
  });
});

/**
 * Varredura do repositório: nenhuma rotina que alcance um banco real (DEV ou Production) pode conter DML destrutiva,
 * ALTER/DROP ou `session_replication_role` sobre as trilhas. Exceções nominais, cada uma com o motivo; arquivos de
 * harness que sobem o cluster descartável (`./scratch-schema`) provam a barreira recusando e ficam de fora.
 */
describe('nenhuma rotina apaga ou desliga trilha append-only fora das exceções nominais', () => {
  const ROOT = process.cwd();
  const DIRS = ['e2e', 'scripts', 'src'];
  const EXTENSIONS = /\.(?:ts|tsx|mts|cts|mjs|cjs|js)$/u;
  const EXCEPTIONS: Record<string, string> = {
    'src/contexts/patient/internal/hard-delete.ts':
      'anonimização LGPD: a única UPDATE que a barreira aceita (harness da 0171, prova 3)',
    'scripts/security/tenant-isolation.ts':
      'cluster local em 127.0.0.1 com schema parcial (sem a 0171); teardown do próprio cluster',
    'src/lib/db/append-only-barrier.ts':
      'só comentário sobre o modo replica (o verificador lê o catálogo)',
    'src/lib/db/protected-trail-guard.ts': 'a própria trava (padrões de recusa)',
  };
  const isDisposableHarness = (text: string) => /from '\.\/scratch-schema'/u.test(text);

  function walk(dir: string, out: string[]) {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name === '.next') continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (EXTENSIONS.test(name) && !/\.test\.[cm]?[jt]sx?$/u.test(name)) out.push(full);
    }
  }

  it('varre e2e/, scripts/ e src/', { timeout: 120_000 }, () => {
    const files: string[] = [];
    for (const dir of DIRS) walk(join(ROOT, dir), files);
    expect(files.length).toBeGreaterThan(500);
    const offenders: string[] = [];
    const exceptionsSeen = new Set<string>();
    for (const file of files) {
      const rel = relative(ROOT, file).split(sep).join('/');
      const text = readFileSync(file, 'utf8');
      const violation = findProtectedTrailMutation(text);
      if (!violation) continue;
      if (EXCEPTIONS[rel]) {
        exceptionsSeen.add(rel);
        continue;
      }
      if (rel.startsWith('scripts/security/') && isDisposableHarness(text)) continue;
      offenders.push(`${rel} — ${violation.rule}: ${violation.excerpt}`);
    }
    expect(offenders).toEqual([]);
    // Exceção que não casa mais nada é exceção morta: sai da lista.
    expect([...exceptionsSeen].sort()).toEqual(Object.keys(EXCEPTIONS).sort());
  });
});
