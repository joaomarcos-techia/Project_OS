import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  DEV_SUPABASE_REF,
  PRODUCTION_SUPABASE_REF,
  assertE2EDatabaseTargets,
  databaseTarget,
} from '../../../e2e/database-target';

// URLs de FORMA (sem senha real): pooler com o ref no usuário e conexão direta com o ref no host.
const PROD_POOLER = `postgresql://postgres.${PRODUCTION_SUPABASE_REF}:x@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;
const PROD_DIRECT = `postgresql://postgres:x@db.${PRODUCTION_SUPABASE_REF}.supabase.co:5432/postgres`;
const DEV_POOLER = `postgresql://postgres.${DEV_SUPABASE_REF}:x@aws-1-us-west-1.pooler.supabase.com:5432/postgres`;
const LOOPBACK = 'postgres://ci:ci@localhost:5432/ci?sslmode=require';

describe('destino de banco dos E2E', () => {
  it('reconhece o projeto pelo ref no usuário, no host ou em qualquer parte da URL', () => {
    expect(databaseTarget(PROD_POOLER)).toBe('production');
    expect(databaseTarget(PROD_DIRECT)).toBe('production');
    expect(databaseTarget(`postgres://u:p@proxy.example:5432/db?ref=${PRODUCTION_SUPABASE_REF}`)).toBe(
      'production',
    );
    expect(databaseTarget(DEV_POOLER)).toBe('dev');
    expect(databaseTarget(LOOPBACK)).toBe('loopback');
    expect(databaseTarget('postgres://u:p@db.example.com/x')).toBe('other');
    expect(databaseTarget('não é url')).toBe('invalid');
  });

  it('recusa DATABASE_URL ou DATABASE_URL_DEV apontando para a Production (fail-closed)', () => {
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL_DEV: PROD_POOLER })).toThrow(/DATABASE_URL_DEV aponta para a Production/u);
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL: PROD_DIRECT })).toThrow(/DATABASE_URL aponta para a Production/u);
    // Mesmo sem DATABASE_URL_PROD definida (a comparação antiga por texto passava aqui).
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL_DEV: ` ${PROD_POOLER} ` })).toThrow();
  });

  it('recusa DATABASE_URL_PROD que não é a Production', () => {
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL_PROD: DEV_POOLER })).toThrow(/DATABASE_URL_PROD/u);
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL_PROD: LOOPBACK })).toThrow(/DATABASE_URL_PROD/u);
  });

  it('aceita as combinações legítimas: CI local, DEV, e DEV + Production cada uma no seu nome', () => {
    expect(() => assertE2EDatabaseTargets({ DATABASE_URL: LOOPBACK })).not.toThrow();
    expect(() =>
      assertE2EDatabaseTargets({ DATABASE_URL: DEV_POOLER, DATABASE_URL_DEV: DEV_POOLER, DATABASE_URL_PROD: PROD_POOLER }),
    ).not.toThrow();
    expect(() => assertE2EDatabaseTargets({})).not.toThrow();
  });

  it('o playwright.config avalia a trava antes de qualquer spec, depois de carregar o .env.local', () => {
    const config = readFileSync('playwright.config.ts', 'utf8');
    const load = config.indexOf("loadDotenv({ path: '.env.local' })");
    const guard = config.indexOf('assertE2EDatabaseTargets(process.env);');
    const define = config.indexOf('export default defineConfig(');
    expect(load).toBeGreaterThanOrEqual(0);
    expect(guard).toBeGreaterThan(load);
    expect(define).toBeGreaterThan(guard);
  });
});
