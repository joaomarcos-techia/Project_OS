import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { clinicTodaySql, DEFAULT_CLINIC_TIMEZONE } from './clinic-date';

const render = (q: ReturnType<typeof clinicTodaySql>) => new PgDialect().sqlToQuery(q);

describe('clinicTodaySql', () => {
  it('data civil no fuso da clínica, com o padrão de São Paulo, lida da própria clínica', () => {
    const { sql: text, params } = render(clinicTodaySql('c-1'));
    expect(text.replace(/\s+/gu, ' ')).toBe(
      '(SELECT (now() AT TIME ZONE coalesce(cl.timezone, $1))::date FROM public.clinics cl WHERE cl.id = $2::uuid)',
    );
    expect(params).toEqual([DEFAULT_CLINIC_TIMEZONE, 'c-1']);
  });

  it('instante fixo para as provas (virada de dia, mês, ano e horário de verão antigo)', () => {
    const { sql: text, params } = render(
      clinicTodaySql('c-1', sql`${'2027-01-01T02:30:00Z'}::timestamptz`),
    );
    expect(text).toContain('($1::timestamptz AT TIME ZONE coalesce(cl.timezone, $2))::date');
    expect(params).toEqual(['2027-01-01T02:30:00Z', DEFAULT_CLINIC_TIMEZONE, 'c-1']);
  });
});

/**
 * Data de negócio da clínica não é a data UTC do banco: nenhuma consulta de Convênios compara com `current_date`
 * nem com um fuso fixo. Instantes técnicos (`now()`, `created_at`) continuam livres.
 */
describe('nenhuma consulta de Convênios usa a data UTC do banco ou um fuso fixo como "hoje"', () => {
  it('src/contexts/health-insurance', () => {
    const root = join(process.cwd(), 'src/contexts/health-insurance');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name)) files.push(full);
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, n: i + 1 }))
        .filter(({ line }) => !/^\s*(\*|\/\/)/u.test(line))
        .filter(({ line }) => /\bcurrent_date\b|AT TIME ZONE 'America\/Sao_Paulo'\)/iu.test(line))
        .map(({ line, n }) => `${file.slice(root.length + 1)}:${n}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
