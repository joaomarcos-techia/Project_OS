import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  AuthError,
  captureBackgroundError,
  executeMock,
  getCheckInTimes,
  getWaitingQueueEntries,
  listAppointments,
  listPatientCards,
} = vi.hoisted(() => ({
  AuthError: class AuthError extends Error {},
  captureBackgroundError: vi.fn(),
  executeMock: vi.fn(),
  getCheckInTimes: vi.fn(),
  getWaitingQueueEntries: vi.fn(),
  listAppointments: vi.fn(),
  listPatientCards: vi.fn(),
}));
vi.mock('@/lib/auth/tenant-context', () => ({ AuthError }));
vi.mock('@/lib/observability/capture', () => ({ captureBackgroundError }));
vi.mock('@/contexts/scheduling/queries', () => ({
  getCheckInTimes,
  getWaitingQueueEntries,
  listAppointments,
}));
vi.mock('@/contexts/patient/queries', () => ({ listPatientCards }));
vi.mock('@/lib/db/tenant', () => ({
  withTenant: vi.fn(async (_clinicId: string, fn: (tx: unknown) => unknown) =>
    fn({ execute: executeMock }),
  ),
}));

import { withTenant } from '@/lib/db/tenant';

import { buildActivationChecklist, getDashboard, getWhatsappSendAlert } from './data';

describe('getDashboard — janela do dia civil no fuso da clínica (TEMPO-D1)', () => {
  const CLINIC = '22222222-2222-4222-8222-222222222222';

  /** Bordas que `getDashboard` envia a `listAppointments` com o relógio parado em `at`. */
  async function windowAt(tz: string, at: string): Promise<string[]> {
    // Só a janela enviada a `listAppointments` importa aqui; sem fila, a leitura da fila não acontece.
    listAppointments.mockResolvedValueOnce([]);
    getCheckInTimes.mockResolvedValueOnce({});
    listPatientCards.mockResolvedValueOnce([]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(at));
    try {
      await getDashboard(CLINIC, tz, { kind: 'none' });
    } finally {
      vi.useRealTimers();
    }
    const [clinicId, opts] = listAppointments.mock.calls.at(-1)!;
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

describe('getDashboard — próxima ação', () => {
  const CLINIC = '11111111-1111-4111-8111-111111111111';
  const consulta = (id: string, status: string, hora: string, extra: object = {}) => ({
    id,
    status,
    doctorId: 'dra-ana',
    patientId: `paciente-${id}`,
    scheduledAt: `2026-08-20T${hora}:00.000Z`,
    snapshotProcedureName: 'Consulta',
    snapshotDoctorNome: 'Dra. Ana',
    urgencia: false,
    faturamentoPendente: false,
    ...extra,
  });

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-08-20T13:00:00.000Z') });
    getCheckInTimes.mockResolvedValue({ b: '2026-08-20T12:40:00.000Z' });
    getWaitingQueueEntries.mockReset().mockResolvedValue([{ appointmentId: 'b' }]);
    listPatientCards.mockImplementation(async (_clinic: string, ids: string[]) =>
      ids.map((id) => ({ id, nome: `Nome ${id}` })),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('usa a ordem da fila, resolve o nome e conta a espera pelo check-in', async () => {
    listAppointments.mockResolvedValue([
      consulta('a', 'chegou', '12:00'),
      consulta('b', 'chegou', '12:30', { urgencia: true }),
    ]);

    const d = await getDashboard(CLINIC, 'America/Sao_Paulo', { kind: 'reception' });

    expect(getWaitingQueueEntries).toHaveBeenCalledWith(CLINIC, ['a', 'b']);
    expect(d.proximaAcao).toMatchObject({
      kind: 'chamar',
      consulta: { nome: 'Nome paciente-b', esperaMin: 20, urgencia: true, noConsultorio: true },
    });
    // Sem check-in registrado não há espera, nem zero.
    expect(d.proximos[0]).toMatchObject({ appointmentId: 'a', esperaMin: null });
  });

  it('a próxima ação tem nome mesmo fora das seis primeiras da agenda', async () => {
    const outros = Array.from({ length: 6 }, (_, i) =>
      consulta(`o${i}`, 'agendado', `13:0${i}`, { doctorId: 'dr-caio' }),
    );
    listAppointments.mockResolvedValue([...outros, consulta('minha', 'confirmado', '18:00')]);

    const d = await getDashboard(CLINIC, 'America/Sao_Paulo', {
      kind: 'professional',
      userId: 'dra-ana',
    });

    expect(d.proximos).toHaveLength(6);
    expect(d.proximos.every((p) => !p.noConsultorio)).toBe(true);
    expect(d.proximaAcao).toMatchObject({
      kind: 'receber',
      consulta: { appointmentId: 'minha', nome: 'Nome paciente-minha' },
    });
  });

  it('sem Consultório, a fila nem é consultada', async () => {
    listAppointments.mockResolvedValue([consulta('a', 'chegou', '12:00')]);

    const d = await getDashboard(CLINIC, 'America/Sao_Paulo', { kind: 'none' });

    expect(getWaitingQueueEntries).not.toHaveBeenCalled();
    expect(d.proximaAcao).toBeNull();
    expect(d.aguardando).toBe(1);
    expect(d.filaIndisponivel).toBe(false);
  });

  it('fila fora do ar: agenda, espera e indicadores ficam; ninguém é apontado', async () => {
    const failure = new Error('db fora do ar');
    getWaitingQueueEntries.mockRejectedValue(failure);
    listAppointments.mockResolvedValue([
      consulta('a', 'chegou', '12:00'),
      consulta('b', 'chegou', '12:30'),
      consulta('c', 'confirmado', '13:30'),
    ]);

    const d = await getDashboard(CLINIC, 'America/Sao_Paulo', { kind: 'reception' });

    expect(d).toMatchObject({
      filaIndisponivel: true,
      proximaAcao: null,
      consultasHoje: 3,
      aguardando: 2,
      maiorEsperaMin: 20,
    });
    expect(d.proximos.map((p) => p.appointmentId)).toEqual(['a', 'b', 'c']);
    expect(captureBackgroundError).toHaveBeenCalledWith(failure, {
      flow: 'dashboard.waiting_queue',
      clinicId: CLINIC,
    });
  });

  it('sessão derrubada na leitura da fila sobe, sem virar falha de bloco', async () => {
    const denied = new AuthError('sessão revogada');
    getWaitingQueueEntries.mockRejectedValue(denied);
    listAppointments.mockResolvedValue([consulta('a', 'chegou', '12:00')]);

    await expect(getDashboard(CLINIC, 'America/Sao_Paulo', { kind: 'reception' })).rejects.toBe(
      denied,
    );
  });
});
