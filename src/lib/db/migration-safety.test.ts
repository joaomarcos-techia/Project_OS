/**
 * Testa o gate anti-migration-destrutiva (`scripts/check-migration-safety.ts`).
 *
 * Por que este teste existe: a 0040 precisou de `REVOKE ... TRUNCATE ... FROM
 * anon, authenticated` (hardening) e o gate barrou, porque casava `\btruncate\b`
 * sem olhar o contexto. A alternativa seria marcar a migration inteira como
 * `destructive-approved` — o que desligaria o gate para um `DROP TABLE` futuro no
 * mesmo arquivo. Afrouxar um controle de segurança sem teste é como o gate falhou
 * em primeiro lugar; então o afrouxamento (TRUNCATE-como-privilégio) vem com a
 * contraprova de que TRUNCATE-como-comando AINDA é pego.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { scanSql, assertMigrationJournalOrder } from '../../../scripts/check-migration-safety';

const kinds = (sql: string): string[] => scanSql('t.sql', sql).map((f) => f.kind);

describe('migration logical ordering', () => {
  const first = { idx: 0, when: 10, tag: '0000_initial' };
  const second = { idx: 1, when: 20, tag: '0001_next' };
  it('accepts increasing logical versions without interpreting them as an execution clock', () => {
    expect(() =>
      assertMigrationJournalOrder({
        entries: [first, { ...second, when: Date.now() + 86_400_000 }],
      }),
    ).not.toThrow();
  });
  it.each([9, 10])('rejects regressing or repeated logical version %i', (when) => {
    expect(() => assertMigrationJournalOrder({ entries: [first, { ...second, when }] })).toThrow(
      'Migration journal order invalid',
    );
  });
  it('rejects a skipped ordinal even when timestamps increase', () => {
    expect(() =>
      assertMigrationJournalOrder({ entries: [first, { ...second, idx: 2 }] }),
    ).toThrow();
  });
  it('rejects a filename prefix that differs from its position', () => {
    expect(() =>
      assertMigrationJournalOrder({ entries: [first, { ...second, tag: '0002_next' }] }),
    ).toThrow();
  });
  it.each([
    undefined,
    { entries: [] },
    { entries: [{ ...first, when: '10' }] },
    { entries: [{ ...first, when: NaN }] },
  ])('rejects malformed or missing journal metadata', (raw) => {
    expect(() => assertMigrationJournalOrder(raw)).toThrow();
  });
  it('never sorts or changes historical entries to make invalid metadata pass', () => {
    const raw = { entries: [first, { ...second, when: 9 }] },
      before = JSON.stringify(raw);
    expect(() => assertMigrationJournalOrder(raw)).toThrow();
    expect(JSON.stringify(raw)).toBe(before);
  });
});

describe('scanSql — TRUNCATE: privilégio vs comando', () => {
  it('NÃO acusa TRUNCATE como nome de privilégio em REVOKE (o caso da 0040)', () => {
    expect(
      kinds(
        'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES\n  ON public.t FROM anon, authenticated;',
      ),
    ).toEqual([]);
  });

  it('NÃO acusa TRUNCATE como nome de privilégio em GRANT', () => {
    expect(kinds('GRANT TRUNCATE ON public.t TO service_role;')).toEqual([]);
  });

  it('AINDA acusa TRUNCATE como comando — o gate não foi desligado', () => {
    expect(kinds('TRUNCATE TABLE public.patients;')).toEqual(['TRUNCATE']);
    expect(kinds('truncate public.patients;')).toEqual(['TRUNCATE']);
  });

  it('acusa o TRUNCATE-comando mesmo quando um REVOKE legítimo o precede', () => {
    // Regressão do modo de falha que o statement-scan resolve: se o contexto fosse
    // resolvido por LINHA (e não por statement), o REVOKE contaminaria o resto.
    expect(kinds('REVOKE TRUNCATE ON public.t FROM anon;\nTRUNCATE TABLE public.t;')).toEqual([
      'TRUNCATE',
    ]);
  });

  it('resolve o contexto quando o REVOKE quebra em várias linhas', () => {
    expect(kinds('REVOKE\n  TRUNCATE\n  ON public.t\n  FROM anon;')).toEqual([]);
  });

  // A13: o statement começa com ALTER, não com REVOKE — mas TRUNCATE segue sendo
  // privilégio. É o mecanismo que fecha a CAUSA do default ACL do Supabase.
  it('NÃO acusa TRUNCATE em ALTER DEFAULT PRIVILEGES ... REVOKE (o caso do A13)', () => {
    expect(
      kinds(
        'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\n' +
          '  REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;',
      ),
    ).toEqual([]);
  });

  it('NÃO acusa TRUNCATE em ALTER DEFAULT PRIVILEGES ... GRANT', () => {
    expect(
      kinds('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT TRUNCATE ON TABLES TO service_role;'),
    ).toEqual([]);
  });

  it('o afrouxamento do ALTER DEFAULT PRIVILEGES não cega o TRUNCATE-comando seguinte', () => {
    expect(
      kinds(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon;\n' +
          'TRUNCATE TABLE public.patients;',
      ),
    ).toEqual(['TRUNCATE']);
  });

  // 0171 (trilhas append-only): o REVOKE dentro de DO/EXECUTE e o EVENTO de gatilho BEFORE TRUNCATE (que existe
  // para RECUSAR o TRUNCATE) não são comandos que apagam.
  it('NÃO acusa REVOKE ... TRUNCATE dentro de DO $$ nem dentro de EXECUTE/format', () => {
    expect(
      kinds(
        'DO $$\nBEGIN\n  REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_events FROM PUBLIC, anon;\n' +
          "  EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_events FROM qoro_runtime';\n" +
          "  EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %s FROM %s', part, roles);\nEND $$;",
      ),
    ).toEqual([]);
  });

  it('NÃO acusa o evento de gatilho BEFORE TRUNCATE (nem INSERT OR TRUNCATE)', () => {
    expect(
      kinds(
        'CREATE TRIGGER t_stmt BEFORE TRUNCATE ON public.audit_events\n' +
          '  FOR EACH STATEMENT EXECUTE FUNCTION public.clinic_audit_append_only();\n' +
          'CREATE TRIGGER t2 AFTER INSERT OR TRUNCATE ON public.t FOR EACH STATEMENT EXECUTE FUNCTION f();',
      ),
    ).toEqual([]);
  });

  it('AINDA acusa o TRUNCATE-comando dentro de DO/EXECUTE, mesmo ao lado de um REVOKE ou de um gatilho', () => {
    expect(
      kinds(
        "DO $$\nBEGIN\n  REVOKE TRUNCATE ON public.t FROM anon;\n  EXECUTE 'TRUNCATE public.patients';\nEND $$;",
      ),
    ).toEqual(['TRUNCATE']);
    expect(
      kinds(
        "DO $$ BEGIN EXECUTE format('CREATE TRIGGER x BEFORE TRUNCATE ON %s', t); TRUNCATE public.t; END $$;",
      ),
    ).toEqual(['TRUNCATE']);
    // Um OR de outra expressão não isenta o TRUNCATE-comando do statement seguinte.
    expect(kinds('SELECT 1 WHERE false OR true;\nTRUNCATE public.t;')).toEqual(['TRUNCATE']);
  });

  it('ALTER DEFAULT PRIVILEGES não isenta DROP (não existe privilégio DROP)', () => {
    expect(
      kinds(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;\nDROP TABLE public.t;',
      ),
    ).toEqual(['DROP TABLE']);
  });
});

// Trilha da plataforma append-only: o gatilho que RECUSA o esvaziamento precisa da palavra no
// CREATE TRIGGER. A isenção é do statement que define o gatilho, e só dele.
describe('scanSql — TRUNCATE como evento de gatilho', () => {
  const triggerDef =
    'CREATE TRIGGER t_stmt\n  BEFORE TRUNCATE ON public.t\n  FOR EACH STATEMENT EXECUTE FUNCTION public.f();';

  it('NÃO acusa CREATE TRIGGER ... BEFORE TRUNCATE', () => {
    expect(kinds(triggerDef)).toEqual([]);
  });

  it('NÃO acusa CREATE OR REPLACE TRIGGER com TRUNCATE entre os eventos', () => {
    expect(
      kinds(
        'CREATE OR REPLACE TRIGGER t_stmt BEFORE UPDATE OR DELETE OR TRUNCATE ON public.t\n' +
          '  FOR EACH STATEMENT EXECUTE FUNCTION public.f();',
      ),
    ).toEqual([]);
  });

  it('a isenção do gatilho não cega o TRUNCATE-comando seguinte', () => {
    expect(kinds(`${triggerDef}\nTRUNCATE TABLE public.t;`)).toEqual(['TRUNCATE']);
  });

  it('CREATE TRIGGER não isenta DROP', () => {
    expect(kinds(`${triggerDef}\nDROP TABLE public.t;`)).toEqual(['DROP TABLE']);
  });

  it('a palavra no corpo de uma função de gatilho continua acusada', () => {
    expect(
      kinds(
        'CREATE OR REPLACE FUNCTION public.f() RETURNS trigger LANGUAGE plpgsql AS $$\n' +
          "BEGIN IF TG_OP = 'TRUNCATE' THEN RAISE EXCEPTION 'x'; END IF; END $$;",
      ),
    ).toEqual(['TRUNCATE']);
  });

  it('a candidata da trilha append-only passa no gate sem destructive-approved', () => {
    const raw = readFileSync(
      resolve(
        process.cwd(),
        'docs/security/migrations/0165_super_admin_actions_append_only.candidate.sql',
      ),
      'utf8',
    );
    expect(raw).not.toMatch(/migration:destructive-approved/i);
    expect(scanSql('0165_super_admin_actions_append_only.candidate.sql', raw)).toEqual([]);
  });
});

describe('scanSql — DROP', () => {
  it('DROP TABLE/COLUMN/SCHEMA/DATABASE seguem sendo destrutivos', () => {
    expect(kinds('DROP TABLE public.t;')).toEqual(['DROP TABLE']);
    expect(kinds('ALTER TABLE t DROP COLUMN c;')).toEqual(['DROP COLUMN']);
    expect(kinds('DROP SCHEMA s;')).toEqual(['DROP SCHEMA']);
    expect(kinds('DROP DATABASE d;')).toEqual(['DROP DATABASE']);
  });

  it('não há privilégio chamado DROP — GRANT/REVOKE não isenta DROP', () => {
    expect(kinds('REVOKE ALL ON t FROM anon;\nDROP TABLE public.t;')).toEqual(['DROP TABLE']);
  });

  it('DROP de objeto recriável (POLICY/TRIGGER/FUNCTION/INDEX) não é destrutivo de DADOS', () => {
    expect(kinds('DROP POLICY IF EXISTS p ON public.t;')).toEqual([]);
    expect(kinds('DROP TRIGGER IF EXISTS trg ON public.t;')).toEqual([]);
    expect(kinds('DROP FUNCTION IF EXISTS public.f();')).toEqual([]);
    expect(kinds('DROP INDEX IF EXISTS i;')).toEqual([]);
  });
});

describe('scanSql — comentários', () => {
  it('keyword em comentário não conta (a 0040 documenta o ataque em prosa)', () => {
    expect(kinds('-- explica por que TRUNCATE e DROP TABLE são perigosos\nSELECT 1;')).toEqual([]);
  });

  it('reporta a linha correta do achado', () => {
    const findings = scanSql('t.sql', '-- topo\nSELECT 1;\n\nDROP TABLE public.t;');
    expect(findings).toHaveLength(1);
    expect(findings[0]?.line).toBe(4);
    expect(findings[0]?.text).toBe('DROP TABLE public.t;');
  });
});
