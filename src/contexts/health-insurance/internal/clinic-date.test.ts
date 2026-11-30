import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { clinicTodaySql, DEFAULT_CLINIC_TIMEZONE, isAfterClinicToday } from './clinic-date';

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

describe('isAfterClinicToday (datas administrativas que não podem estar no futuro)', () => {
  const fakeTx = (future: boolean | null) => {
    const seen: string[] = [];
    return {
      seen,
      execute: (q: Parameters<typeof render>[0]) => {
        const { sql: text } = render(q);
        seen.push(text.replace(/\s+/gu, ' '));
        return Promise.resolve([{ future }]);
      },
    };
  };

  it('compara com o "hoje" da clínica e cai no fuso padrão se a clínica não for lida (nunca libera por falta de leitura)', async () => {
    const tx = fakeTx(true);
    await expect(isAfterClinicToday(tx, 'c-1', '2026-12-01')).resolves.toBe(true);
    expect(tx.seen[0]).toContain('$1::date > coalesce((SELECT (now() AT TIME ZONE coalesce(cl.timezone, $2))::date');
    expect(tx.seen[0]).toContain('(now() AT TIME ZONE $4)::date');
    await expect(isAfterClinicToday(fakeTx(false), 'c-1', '2026-11-30')).resolves.toBe(false);
    await expect(isAfterClinicToday(fakeTx(null), 'c-1', '2026-11-30')).resolves.toBe(false);
  });

  it('os quatro pontos de entrada das guardas UTC do banco (0152, 0165) conferem antes de gravar', () => {
    const read = (f: string) => readFileSync(join(process.cwd(), 'src/contexts/health-insurance/internal', f), 'utf8');
    const account = read('insurance-account-service.ts');
    const cancel = read('guide-cancellation-service.ts');
    const before = (src: string, check: string, write: string) => {
      const c = src.indexOf(check);
      const w = src.indexOf(write);
      return c >= 0 && w >= 0 && c < w;
    };
    expect(before(account, 'isAfterClinicToday(tx, a.clinicId, a.filedOn)', 'public.hi_gloss_appeal_file(')).toBe(true);
    // Resposta da operadora ao recurso (resíduo de 30/11): sem guarda de futuro até a 0174; o app confere antes.
    expect(before(account, 'isAfterClinicToday(tx, a.clinicId, a.answeredOn)', 'public.hi_gloss_appeal_answer(')).toBe(true);
    expect(before(account, 'isAfterClinicToday(tx, a.clinicId, a.paidOn)', 'public.hi_payment_record(')).toBe(true);
    expect(before(cancel, 'isAfterClinicToday(tx, input.clinicId, input.requestedOn)', 'INSERT INTO public.hi_guide_cancellations')).toBe(true);
    expect(
      before(cancel, 'isAfterClinicToday(tx, input.clinicId, input.receivedOn)', 'INSERT INTO public.hi_guide_cancellation_receipts'),
    ).toBe(true);
  });
});
