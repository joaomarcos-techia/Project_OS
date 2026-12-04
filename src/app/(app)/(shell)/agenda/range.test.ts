import { describe, expect, it } from 'vitest';

import {
  groupByDay,
  monthMatrix,
  normalizeDateParam,
  rangeFor,
  shift,
  weekDays,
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

// TEMPO-D3: dia e semana vão do 1º instante de um dia civil ao 1º instante do dia
// seguinte (ou da segunda seguinte), sem somar 24 h. Datas de 23/25 h da troca de
// horário; as bordas esperadas batem com o oráculo por minuto do TEMPO-D2.
describe('rangeFor — dia civil de 23/25 h (troca de horário)', () => {
  const NY = 'America/New_York';
  const iso = (r: { from: Date; to: Date }) => [r.from.toISOString(), r.to.toISOString()];
  const horas = (r: { from: Date; to: Date }) => (r.to.getTime() - r.from.getTime()) / 3_600_000;

  it.each([
    [
      'NY 14/03/2027 (23 h)',
      NY,
      '2027-03-14',
      '2027-03-14T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      23,
    ],
    [
      'NY 07/11/2027 (25 h)',
      NY,
      '2027-11-07',
      '2027-11-07T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
      25,
    ],
    [
      'SP 04/11/2018 (23 h, sem meia-noite)',
      SP,
      '2018-11-04',
      '2018-11-04T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
      23,
    ],
    [
      'SP 16/02/2019 (25 h)',
      SP,
      '2019-02-16',
      '2019-02-16T02:00:00.000Z',
      '2019-02-17T03:00:00.000Z',
      25,
    ],
    // O pai começava este dia 1 h cedo (passada única pelo offset da véspera).
    [
      'SP 17/02/2019 (dia seguinte ao de 25 h)',
      SP,
      '2019-02-17',
      '2019-02-17T03:00:00.000Z',
      '2019-02-18T03:00:00.000Z',
      24,
    ],
    [
      'controle NY 13/03/2027',
      NY,
      '2027-03-13',
      '2027-03-13T05:00:00.000Z',
      '2027-03-14T05:00:00.000Z',
      24,
    ],
    [
      'controle SP 03/12/2026',
      SP,
      '2026-12-03',
      '2026-12-03T03:00:00.000Z',
      '2026-12-04T03:00:00.000Z',
      24,
    ],
  ])('dia %s', (_caso, tz, ymd, from, to, h) => {
    const r = rangeFor('day', ymd, tz);
    expect(iso(r)).toEqual([from, to]);
    expect(horas(r)).toBe(h);
  });

  it.each([
    [
      'NY 08–14/03/2027 (contém o dia de 23 h)',
      NY,
      '2027-03-14',
      '2027-03-08T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      167,
    ],
    [
      'NY 01–07/11/2027 (contém o dia de 25 h)',
      NY,
      '2027-11-07',
      '2027-11-01T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
      169,
    ],
    [
      'SP 29/10–04/11/2018 (contém o dia de 23 h)',
      SP,
      '2018-11-04',
      '2018-10-29T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
      167,
    ],
    [
      'SP 11–17/02/2019 (contém o dia de 25 h)',
      SP,
      '2019-02-16',
      '2019-02-11T02:00:00.000Z',
      '2019-02-18T03:00:00.000Z',
      169,
    ],
    [
      'controle NY 15–21/03/2027',
      NY,
      '2027-03-17',
      '2027-03-15T04:00:00.000Z',
      '2027-03-22T04:00:00.000Z',
      168,
    ],
  ])('semana %s', (_caso, tz, ymd, from, to, h) => {
    const r = rangeFor('week', ymd, tz);
    expect(iso(r)).toEqual([from, to]);
    expect(horas(r)).toBe(h);
  });

  it('dias e semanas vizinhos se encaixam sem buraco nem sobreposição', () => {
    // [fuso, dia da troca, dia seguinte, um dia da semana seguinte]
    for (const [tz, dia, amanha, semanaSeguinte] of [
      [NY, '2027-03-14', '2027-03-15', '2027-03-15'],
      [NY, '2027-11-07', '2027-11-08', '2027-11-08'],
      [SP, '2018-11-04', '2018-11-05', '2018-11-05'],
      [SP, '2019-02-16', '2019-02-17', '2019-02-18'],
    ] as const) {
      expect(rangeFor('day', dia, tz).to.getTime()).toBe(
        rangeFor('day', amanha, tz).from.getTime(),
      );
      expect(rangeFor('week', dia, tz).to.getTime()).toBe(
        rangeFor('week', semanaSeguinte, tz).from.getTime(),
      );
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
