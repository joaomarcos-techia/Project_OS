import { describe, expect, it } from 'vitest';

import {
  groupByDay,
  monthMatrix,
  normalizeDateParam,
  rangeFor,
  shift,
  weekDays,
  todayYmd,
  ymdInTz,
} from './range';

const SP = 'America/Sao_Paulo'; // UTC-3 (sem DST desde 2019)

describe('rangeFor (fuso da clínica)', () => {
  it('dia = [00:00, 24:00) local em UTC', () => {
    const { from, to } = rangeFor('day', '2026-07-15', SP);
    expect(from.toISOString()).toBe('2026-07-15T03:00:00.000Z'); // 00:00 SP = 03:00Z
    expect(to.toISOString()).toBe('2026-07-16T03:00:00.000Z');
  });

  it('semana começa na segunda', () => {
    // 2026-07-15 é quarta; a semana vai de seg 13 a seg 20.
    const { from, to } = rangeFor('week', '2026-07-15', SP);
    expect(from.toISOString()).toBe('2026-07-13T03:00:00.000Z');
    expect(to.toISOString()).toBe('2026-07-20T03:00:00.000Z');
  });

  it('mês = 1º ao 1º do mês seguinte', () => {
    const { from, to } = rangeFor('month', '2026-07-15', SP);
    expect(from.toISOString()).toBe('2026-07-01T03:00:00.000Z');
    expect(to.toISOString()).toBe('2026-08-01T03:00:00.000Z');
  });

  it('vira o ano em dezembro', () => {
    const { to } = rangeFor('month', '2026-12-10', SP);
    expect(to.toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });
});

describe('rangeFor na virada do horário de verão', () => {
  const NY = 'America/New_York';
  const hours = ({ from, to }: { from: Date; to: Date }) => (to.getTime() - from.getTime()) / 3.6e6;

  it.each([
    [
      'NY · dia curto (23 h)',
      NY,
      '2027-03-14',
      '2027-03-14T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      23,
    ],
    [
      'NY · dia longo (25 h)',
      NY,
      '2027-11-07',
      '2027-11-07T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
      25,
    ],
    [
      'NY · dia comum',
      NY,
      '2027-03-13',
      '2027-03-13T05:00:00.000Z',
      '2027-03-14T05:00:00.000Z',
      24,
    ],
    [
      'SP 2018 · meia-noite pulada (23 h)',
      SP,
      '2018-11-04',
      '2018-11-04T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
      23,
    ],
    [
      'SP 2019 · fim do horário de verão (25 h)',
      SP,
      '2019-02-16',
      '2019-02-16T02:00:00.000Z',
      '2019-02-17T03:00:00.000Z',
      25,
    ],
    [
      'SP 17/02/2019 (dia seguinte ao de 25 h)',
      SP,
      '2019-02-17',
      '2019-02-17T03:00:00.000Z',
      '2019-02-18T03:00:00.000Z',
      24,
    ],
    [
      'SP · dia comum atual',
      SP,
      '2026-12-03',
      '2026-12-03T03:00:00.000Z',
      '2026-12-04T03:00:00.000Z',
      24,
    ],
    [
      'SP · virada do ano',
      SP,
      '2026-12-31',
      '2026-12-31T03:00:00.000Z',
      '2027-01-01T03:00:00.000Z',
      24,
    ],
    [
      'Manaus · virada do ano',
      'America/Manaus',
      '2026-12-31',
      '2026-12-31T04:00:00.000Z',
      '2027-01-01T04:00:00.000Z',
      24,
    ],
    [
      'Noronha · bissexto',
      'America/Noronha',
      '2028-02-29',
      '2028-02-29T02:00:00.000Z',
      '2028-03-01T02:00:00.000Z',
      24,
    ],
  ])('%s', (_case, tz, ymd, from, to, length) => {
    const range = rangeFor('day', ymd, tz);
    expect([range.from.toISOString(), range.to.toISOString()]).toEqual([from, to]);
    expect(hours(range)).toBe(length);
  });

  it.each([
    [NY, 2027],
    [SP, 2018],
    [SP, 2019],
    [SP, 2026],
  ])('%s %s: dias encadeados, sem buraco nem sobreposição, todos dentro do dia', (tz, year) => {
    let ymd = `${year}-01-01`;
    while (ymd.startsWith(String(year))) {
      const { from, to } = rangeFor('day', ymd, tz);
      expect(todayYmd(tz, from)).toBe(ymd);
      expect(todayYmd(tz, new Date(to.getTime() - 1))).toBe(ymd);
      expect(todayYmd(tz, new Date(from.getTime() - 1))).not.toBe(ymd);
      const next = shift('day', ymd, 1);
      expect(rangeFor('day', next, tz).from.getTime()).toBe(to.getTime());
      ymd = next;
    }
  });

  it('mês em Catmandu começa no primeiro instante após o avanço de 15 minutos', () => {
    const { from, to } = rangeFor('month', '1986-01-01', 'Asia/Kathmandu');
    expect([from.toISOString(), to.toISOString()]).toEqual([
      '1985-12-31T18:30:00.000Z',
      '1986-01-31T18:15:00.000Z',
    ]);
  });

  it('controle: Mês já ia de meia-noite a meia-noite e não muda', () => {
    const { from, to } = rangeFor('month', '2027-03-10', NY);
    expect([from.toISOString(), to.toISOString()]).toEqual([
      '2027-03-01T05:00:00.000Z',
      '2027-04-01T04:00:00.000Z',
    ]);
  });
});

describe('rangeFor: Semana na virada do horário de verão', () => {
  const NY = 'America/New_York';
  const hours = ({ from, to }: { from: Date; to: Date }) => (to.getTime() - from.getTime()) / 3.6e6;

  it.each([
    [
      'NY · primavera (167 h): para na meia-noite da segunda seguinte',
      NY,
      '2027-03-14',
      '2027-03-08T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      167,
    ],
    [
      'NY · outono (169 h): inclui a última hora do domingo',
      NY,
      '2027-11-07',
      '2027-11-01T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
      169,
    ],
    [
      'NY · semana comum',
      NY,
      '2027-03-17',
      '2027-03-15T04:00:00.000Z',
      '2027-03-22T04:00:00.000Z',
      168,
    ],
    [
      'SP 2018 · meia-noite pulada no domingo (167 h)',
      SP,
      '2018-11-04',
      '2018-10-29T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
      167,
    ],
    [
      'SP 2019 · fim do horário de verão (169 h)',
      SP,
      '2019-02-16',
      '2019-02-11T02:00:00.000Z',
      '2019-02-18T03:00:00.000Z',
      169,
    ],
    [
      'SP · semana comum atual',
      SP,
      '2026-12-03',
      '2026-11-30T03:00:00.000Z',
      '2026-12-07T03:00:00.000Z',
      168,
    ],
  ])('%s', (_case, tz, ymd, from, to, length) => {
    const range = rangeFor('week', ymd, tz);
    expect([range.from.toISOString(), range.to.toISOString()]).toEqual([from, to]);
    expect(hours(range)).toBe(length);
  });

  it.each([
    [NY, 2027],
    [SP, 2018],
    [SP, 2019],
    [SP, 2026],
  ])('%s %s: semanas encadeadas de segunda a domingo, sem buraco nem sobreposição', (tz, year) => {
    let ymd = `${year}-01-04`;
    while (ymd.startsWith(String(year))) {
      const { from, to } = rangeFor('week', ymd, tz);
      const days = weekDays(ymd);
      expect(todayYmd(tz, from)).toBe(days[0]);
      expect(todayYmd(tz, new Date(to.getTime() - 1))).toBe(days[6]);
      expect(todayYmd(tz, to)).toBe(shift('day', days[6]!, 1));
      const next = shift('week', ymd, 1);
      expect(rangeFor('week', next, tz).from.getTime()).toBe(to.getTime());
      ymd = next;
    }
  });
});
describe('monthMatrix — segunda-start, 6×7', () => {
  it('julho/2026 começa numa quarta → 2 dias de junho antes', () => {
    const m = monthMatrix(2026, 7);
    expect(m).toHaveLength(6);
    expect(m[0]).toHaveLength(7);
    // 2026-07-01 é quarta; seg/ter anteriores = 29,30 de junho.
    expect(m[0]![0]).toBe('2026-06-29');
    expect(m[0]![2]).toBe('2026-07-01');
  });
});

describe('weekDays', () => {
  it('devolve seg→dom da semana de 2026-07-15', () => {
    expect(weekDays('2026-07-15')).toEqual([
      '2026-07-13',
      '2026-07-14',
      '2026-07-15',
      '2026-07-16',
      '2026-07-17',
      '2026-07-18',
      '2026-07-19',
    ]);
  });
});

describe('shift', () => {
  it('day ±1 dia', () => {
    expect(shift('day', '2026-07-15', 1)).toBe('2026-07-16');
    expect(shift('day', '2026-07-01', -1)).toBe('2026-06-30');
  });
  it('week ±7 dias', () => {
    expect(shift('week', '2026-07-15', 1)).toBe('2026-07-22');
  });
  it('month ±1 mês (vai pro dia 1)', () => {
    expect(shift('month', '2026-07-15', 1)).toBe('2026-08-01');
    expect(shift('month', '2026-01-10', -1)).toBe('2025-12-01');
  });
});

describe('normalizeDateParam', () => {
  it('dia ou mês inexistente → hoje no fuso da clínica', () => {
    const today = normalizeDateParam(undefined, SP);
    for (const raw of [
      '2026-09-31',
      '2026-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-13',
      '0000-01-01',
    ]) {
      expect(normalizeDateParam(raw, SP)).toBe(today);
    }
    expect(normalizeDateParam('2028-02-29', SP)).toBe('2028-02-29'); // bissexto
    expect(normalizeDateParam('2026-12', SP)).toBe('2026-12-01');
  });
  it('aceita YMD e YYYY-MM (→ dia 1)', () => {
    expect(normalizeDateParam('2026-07-15', SP)).toBe('2026-07-15');
    expect(normalizeDateParam('2026-07', SP)).toBe('2026-07-01');
  });
  it('lixo → hoje', () => {
    expect(normalizeDateParam('xxx', SP)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('groupByDay + ymdInTz (fuso não vaza)', () => {
  it('23h em SP fica no dia local, não no dia UTC seguinte', () => {
    // 2026-07-15T23:30 SP = 2026-07-16T02:30Z — deve agrupar em 2026-07-15.
    expect(ymdInTz('2026-07-16T02:30:00.000Z', SP)).toBe('2026-07-15');
    const g = groupByDay([{ horario: '2026-07-16T02:30:00.000Z' }], SP);
    expect(g.get('2026-07-15')).toHaveLength(1);
    expect(g.get('2026-07-16')).toBeUndefined();
  });
});
