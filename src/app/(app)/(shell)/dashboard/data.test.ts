import { describe, expect, it, vi } from 'vitest';

const { executeMock } = vi.hoisted(() => ({ executeMock: vi.fn() }));
vi.mock('@/lib/db/tenant', () => ({
  withTenant: vi.fn(async (_clinicId: string, fn: (tx: unknown) => unknown) =>
    fn({ execute: executeMock }),
  ),
}));

// Leituras do pulso do dia: só a janela enviada a `listAppointments` importa aqui (TEMPO-D1).
const reads = vi.hoisted(() => ({
  listAppointments: vi.fn(),
  getCheckInTimes: vi.fn(),
  listPatientCards: vi.fn(),
}));
vi.mock('@/contexts/scheduling/queries', () => ({
  listAppointments: reads.listAppointments,
  getCheckInTimes: reads.getCheckInTimes,
}));
vi.mock('@/contexts/patient/queries', () => ({ listPatientCards: reads.listPatientCards }));

import { withTenant } from '@/lib/db/tenant';

import { buildActivationChecklist, getDashboard, getWhatsappSendAlert } from './data';

describe('getDashboard — janela do dia civil no fuso da clínica (TEMPO-D1)', () => {
  const CLINIC = '22222222-2222-4222-8222-222222222222';

  /** Bordas que `getDashboard` envia a `listAppointments` com o relógio parado em `at`. */
  async function windowAt(tz: string, at: string): Promise<string[]> {
    reads.listAppointments.mockResolvedValueOnce([]);
    reads.getCheckInTimes.mockResolvedValueOnce({});
    reads.listPatientCards.mockResolvedValueOnce([]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(at));
    try {
      await getDashboard(CLINIC, tz);
    } finally {
      vi.useRealTimers();
    }
    const [clinicId, opts] = reads.listAppointments.mock.calls.at(-1)!;
    expect(clinicId).toBe(CLINIC);
    return [opts.from.toISOString(), opts.to.toISOString()];
  }

  it.each([
    // [fuso, agora, início, fim exclusivo]
    [
      'America/Sao_Paulo',
      '2026-12-03T15:00:00.625Z',
      '2026-12-03T03:00:00.000Z',
      '2026-12-04T03:00:00.000Z',
    ],
    [
      'America/New_York',
      '2027-03-14T16:00:00Z',
      '2027-03-14T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
    ],
    [
      'America/New_York',
      '2027-11-07T16:00:00Z',
      '2027-11-07T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
    ],
    [
      'America/Sao_Paulo',
      '2018-11-04T16:00:00Z',
      '2018-11-04T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
    ],
    [
      'America/Sao_Paulo',
      '2019-02-16T16:00:00Z',
      '2019-02-16T02:00:00.000Z',
      '2019-02-17T03:00:00.000Z',
    ],
  ])('%s em %s: [%s, %s)', async (tz, at, from, to) => {
    expect(await windowAt(tz, at)).toEqual([from, to]);
  });
});

describe('buildActivationChecklist', () => {
  it('só considera a clínica pronta para agendar quando há procedimento ativo', () => {
    const withoutProcedure = buildActivationChecklist({
      hasDoctor: true,
      hasHours: true,
      hasPatient: true,
      hasProcedure: false,
      hasWhatsapp: true,
    });

    expect(withoutProcedure.complete).toBe(false);
    expect(withoutProcedure.items).toContainEqual(
      expect.objectContaining({
        key: 'procedure',
        done: false,
        href: '/configuracoes/procedimentos',
      }),
    );

    const complete = buildActivationChecklist({
      hasDoctor: true,
      hasHours: true,
      hasPatient: true,
      hasProcedure: true,
      hasWhatsapp: true,
    });
    expect(complete).toMatchObject({ done: 5, total: 5, complete: true });
  });
});

describe('getWhatsappSendAlert — saúde de envio gravada (0116)', () => {
  const CLINIC = '11111111-1111-4111-8111-111111111111';

  it('bloqueada: faixa vermelha com a frase do painel, lida no tenant da clínica', async () => {
    executeMock.mockResolvedValueOnce([
      { messaging_health: 'blocked', messaging_health_codes: [141006, 141010] },
    ]);

    const alert = await getWhatsappSendAlert(CLINIC);

    expect(withTenant).toHaveBeenCalledWith(CLINIC, expect.any(Function));
    expect(alert.account).toEqual({
      state: 'blocked',
      headline: expect.stringContaining('A Meta bloqueou as mensagens automáticas'),
    });
    // As recusas por mensagem vêm de outra leitura (C14).
    expect(alert.refusals).toBeNull();
  });

  it('limitada: faixa âmbar', async () => {
    executeMock.mockResolvedValueOnce([
      { messaging_health: 'limited', messaging_health_codes: [141010] },
    ]);
    expect((await getWhatsappSendAlert(CLINIC)).account?.state).toBe('limited');
  });

  it.each([
    ['disponível', [{ messaging_health: 'available', messaging_health_codes: [] }]],
    ['nunca lida', [{ messaging_health: null, messaging_health_codes: [] }]],
    ['sem conexão ativa', []],
    ['valor inesperado', [{ messaging_health: 'BLOCKED?', messaging_health_codes: null }]],
  ])('%s: nenhuma faixa', async (_label, rows) => {
    executeMock.mockResolvedValueOnce(rows);
    expect((await getWhatsappSendAlert(CLINIC)).account).toBeNull();
  });
});
