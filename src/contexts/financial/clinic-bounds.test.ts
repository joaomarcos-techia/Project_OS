/**
 * QORO-1202-07 F2 — janelas [from, to) de Caixa, Dashboard financeiro, Financeiro e listCashFlow.
 *
 * Cada borda é o primeiro instante do SEU dia civil no fuso da clínica, com precisão de ms: sem herdar a
 * fração de segundo de `now`, sem reaproveitar o offset de agora em dias de 23/25 h e começando na primeira
 * meia-noite quando ela se repete. Fusos IANA reais, datas sintéticas; nenhum dado de clínica.
 */
import { describe, expect, it, vi } from 'vitest';

import { clinicDayBounds, clinicMonthBounds } from './logic';

const H = 3_600_000;
const iso = (b: { from: Date; to: Date }) => [b.from.toISOString(), b.to.toISOString()];
const inWindow = (b: { from: Date; to: Date }, at: string) => {
  const t = new Date(at).getTime();
  return t >= b.from.getTime() && t < b.to.getTime();
};

describe('clinicDayBounds / clinicMonthBounds — São Paulo', () => {
  const now = new Date('2026-12-03T15:00:00.625Z'); // relógio com fração .625

  it('relógio .625: dia e mês começam na meia-noite exata, sem herdar a fração', () => {
    expect(iso(clinicDayBounds('America/Sao_Paulo', now))).toEqual([
      '2026-12-03T03:00:00.000Z',
      '2026-12-04T03:00:00.000Z',
    ]);
    expect(iso(clinicMonthBounds('America/Sao_Paulo', now))).toEqual([
      '2026-12-01T03:00:00.000Z',
      '2027-01-01T03:00:00.000Z', // virada do ano
    ]);
  });

  it('baixa às 00h00min00s100 e no último ms entram; o fim exato fica fora', () => {
    const day = clinicDayBounds('America/Sao_Paulo', now);
    expect(inWindow(day, '2026-12-03T03:00:00.000Z')).toBe(true);
    expect(inWindow(day, '2026-12-03T03:00:00.100Z')).toBe(true);
    expect(inWindow(day, '2026-12-04T02:59:59.999Z')).toBe(true);
    expect(inWindow(day, '2026-12-04T03:00:00.000Z')).toBe(false);
    expect(inWindow(day, '2026-12-03T02:59:59.999Z')).toBe(false);
  });

  it('virada do ano: 31/12 às 23h30 é dezembro; o primeiro ms de 01/01 já é janeiro', () => {
    const late = new Date('2027-01-01T02:30:00Z');
    expect(iso(clinicDayBounds('America/Sao_Paulo', late))).toEqual([
      '2026-12-31T03:00:00.000Z',
      '2027-01-01T03:00:00.000Z',
    ]);
    expect(clinicMonthBounds('America/Sao_Paulo', late).from.toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    );
    const first = new Date('2027-01-01T03:00:00.000Z');
    expect(iso(clinicMonthBounds('America/Sao_Paulo', first))).toEqual([
      '2027-01-01T03:00:00.000Z',
      '2027-02-01T03:00:00.000Z',
    ]);
  });

  it('durações mensais: fevereiro de 2027 tem 28 dias e dezembro 31', () => {
    const feb = clinicMonthBounds('America/Sao_Paulo', new Date('2027-02-15T12:00:00Z'));
    expect(feb.to.getTime() - feb.from.getTime()).toBe(28 * 24 * H);
    const dec = clinicMonthBounds('America/Sao_Paulo', now);
    expect(dec.to.getTime() - dec.from.getTime()).toBe(31 * 24 * H);
  });

  it('horário de verão histórico: salto à meia-noite (04/11/2018) e volta (16/02/2019)', () => {
    const jump = clinicDayBounds('America/Sao_Paulo', new Date('2018-11-04T16:00:00Z'));
    expect(iso(jump)).toEqual(['2018-11-04T03:00:00.000Z', '2018-11-05T02:00:00.000Z']); // 23 h
    expect(clinicDayBounds('America/Sao_Paulo', new Date('2018-11-03T16:00:00Z')).to).toEqual(
      jump.from,
    );
    expect(iso(clinicDayBounds('America/Sao_Paulo', new Date('2019-02-16T16:00:00Z')))).toEqual([
      '2019-02-16T02:00:00.000Z',
      '2019-02-17T03:00:00.000Z', // 25 h
    ]);
  });
});

describe('clinicDayBounds / clinicMonthBounds — Nova York (dias de 23 h e 25 h)', () => {
  it('14/03/2027 tem 23 h e 07/11/2027 tem 25 h, cada borda no seu próprio offset', () => {
    const spring = clinicDayBounds('America/New_York', new Date('2027-03-14T16:00:00Z'));
    expect(iso(spring)).toEqual(['2027-03-14T05:00:00.000Z', '2027-03-15T04:00:00.000Z']);
    expect(spring.to.getTime() - spring.from.getTime()).toBe(23 * H);
    const fall = clinicDayBounds('America/New_York', new Date('2027-11-07T16:00:00Z'));
    expect(iso(fall)).toEqual(['2027-11-07T04:00:00.000Z', '2027-11-08T05:00:00.000Z']);
    expect(fall.to.getTime() - fall.from.getTime()).toBe(25 * H);
  });

  it('março começa em 01/03 05h00Z (não 28/02 às 23h) e novembro termina em 01/12 05h00Z', () => {
    expect(iso(clinicMonthBounds('America/New_York', new Date('2027-03-20T12:00:00Z')))).toEqual([
      '2027-03-01T05:00:00.000Z',
      '2027-04-01T04:00:00.000Z',
    ]);
    expect(iso(clinicMonthBounds('America/New_York', new Date('2027-11-10T12:00:00Z')))).toEqual([
      '2027-11-01T04:00:00.000Z',
      '2027-12-01T05:00:00.000Z',
    ]);
  });
  // O rótulo do mês é conferido na página real: financeiro/page.test.tsx.
});

describe('meia-noite repetida começa na PRIMEIRA ocorrência; dias formam partição', () => {
  it('Asia/Amman 29/10/2021: começa às 21h00Z e o dia anterior termina no mesmo instante', () => {
    const day = clinicDayBounds('Asia/Amman', new Date('2021-10-29T12:00:00Z'));
    expect(iso(day)).toEqual(['2021-10-28T21:00:00.000Z', '2021-10-29T22:00:00.000Z']);
    expect(clinicDayBounds('Asia/Amman', new Date('2021-10-28T12:00:00Z')).to).toEqual(day.from);
    expect(inWindow(day, '2021-10-28T21:30:00Z')).toBe(true); // primeira hora 00h–01h do dia 29
  });

  it('America/Havana 01/11/2020: começa na primeira meia-noite (04h00Z)', () => {
    const day = clinicDayBounds('America/Havana', new Date('2020-11-01T16:00:00Z'));
    expect(iso(day)).toEqual(['2020-11-01T04:00:00.000Z', '2020-11-02T05:00:00.000Z']);
    expect(clinicDayBounds('America/Havana', new Date('2020-10-31T16:00:00Z')).to).toEqual(
      day.from,
    );
  });

  it('America/St_Johns 01/11/2009: às 02h30min30Z o dia e o mês já começaram (primeira meia-noite 02h30Z)', () => {
    const now = new Date('2009-11-01T02:30:30Z');
    const day = clinicDayBounds('America/St_Johns', now);
    expect(iso(day)).toEqual(['2009-11-01T02:30:00.000Z', '2009-11-02T03:30:00.000Z']);
    expect(inWindow(day, now.toISOString())).toBe(true);
    expect(clinicMonthBounds('America/St_Johns', now).from.toISOString()).toBe(
      '2009-11-01T02:30:00.000Z',
    );
    // A véspera termina na primeira meia-noite. O relógio volta a 31/10 entre 02h31Z e 03h30Z;
    // esse trecho fica dentro de [from, to) de 01/11, porque o intervalo é contínuo.
    expect(clinicDayBounds('America/St_Johns', new Date('2009-10-31T15:00:00Z')).to).toEqual(
      day.from,
    );
  });
});

describe('anos com menos de quatro dígitos', () => {
  it('UTC 0999-01-15: dia e mês exatos, sem laço sem limite', () => {
    const now = new Date('0999-01-15T12:00:00Z');
    expect(iso(clinicDayBounds('UTC', now))).toEqual([
      '0999-01-15T00:00:00.000Z',
      '0999-01-16T00:00:00.000Z',
    ]);
    expect(iso(clinicMonthBounds('UTC', now))).toEqual([
      '0999-01-01T00:00:00.000Z',
      '0999-02-01T00:00:00.000Z',
    ]);
  });

  it('UTC 0050-06-10: ano 50 não vira 1950', () => {
    expect(iso(clinicDayBounds('UTC', new Date('0050-06-10T12:00:00Z')))).toEqual([
      '0050-06-10T00:00:00.000Z',
      '0050-06-11T00:00:00.000Z',
    ]);
  });
});

describe('custo delimitado', () => {
  /** Chamadas a formatToParts durante `run` (o algoritmo só usa formatToParts). */
  function intlCalls(run: () => void): number {
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
    try {
      run();
      return spy.mock.calls.length;
    } finally {
      spy.mockRestore();
    }
  }

  it('dia comum: poucas chamadas; salto sem meia-noite: busca limitada', () => {
    expect(
      intlCalls(() => clinicDayBounds('America/Sao_Paulo', new Date('2026-12-03T15:00:00.625Z'))),
    ).toBeLessThanOrEqual(12);
    expect(
      intlCalls(() => clinicDayBounds('UTC', new Date('0999-01-15T12:00:00Z'))),
    ).toBeLessThanOrEqual(12);
    expect(
      intlCalls(() => clinicDayBounds('America/Sao_Paulo', new Date('2018-11-04T16:00:00Z'))),
    ).toBeLessThanOrEqual(48);
  });
});

describe('fuso inválido', () => {
  it('lança RangeError, como antes, sem cair num fuso padrão', () => {
    expect(() => clinicDayBounds('Invalida/Zona')).toThrow(RangeError);
    expect(() => clinicMonthBounds('Invalida/Zona')).toThrow(RangeError);
  });
});
