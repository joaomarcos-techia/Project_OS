import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InvalidTransitionError } from '@/contexts/scheduling/state-machine';
import { IdempotencyInFlightError, IdempotencyPurgedError } from '@/lib/idempotency/errors';

import {
  ageFromBirthdate,
  buildCard,
  canCheckIn,
  canMarkNoShow,
  clinicDayBounds,
  demographicsLine,
  fail,
  isUuid,
  motivoOf,
  ok,
  pickByStatus,
  sexoLong,
  sexoShort,
  tzOffsetMs,
  type CardPatient,
} from './board-logic';

// Formato do erro do Drizzle 0.45 ao falhar uma consulta: SQL e parâmetros na
// mensagem, o erro do Postgres (com o SQLSTATE) em `.cause`. No escopo do módulo:
// dois `describe` irmãos usam o mesmo formato.
const drizzle = (sqlstate: string, pgMessage: string) =>
  Object.assign(
    new Error(
      'Failed query: select "id" from "appointments" where "id" = $1 for update\nparams: abc',
    ),
    { name: 'DrizzleQueryError', cause: Object.assign(new Error(pgMessage), { code: sqlstate }) },
  );

// --- ok / fail (contrato do banner de concorrência) ------------------------

describe('board-logic — ok', () => {
  it('wraps data', () => {
    expect(ok({ a: 1 })).toEqual({ ok: true, data: { a: 1 } });
  });
});

describe('board-logic — fail (erro de domínio → ActionResult)', () => {
  const named = (name: string) => Object.assign(new Error('boom'), { name });

  it('mapeia InvalidTransitionError → invalid_transition (banner "mudou de etapa")', () => {
    const r = fail(named('InvalidTransitionError'));
    expect(r).toEqual({
      ok: false,
      code: 'invalid_transition',
      message: 'Esta ação não é mais possível — o paciente já mudou de etapa.',
    });
  });

  it('mapeia cada erro nomeado conhecido para seu code', () => {
    expect(fail(named('SchedulingConflictError')).code).toBe('conflict');
    expect(fail(named('AppointmentNotFoundError')).code).toBe('not_found');
    expect(fail(named('AuthError')).code).toBe('forbidden');
    expect(fail(named('IdempotencyConflictError')).code).toBe('duplicate');
    expect(fail(named('ProntuarioConflitoError')).code).toBe('conflict');
  });

  const GENERICA = {
    ok: false,
    code: 'error',
    message: 'Não foi possível concluir a ação. Tente novamente.',
  };
  describe('erro desconhecido: mensagem genérica, sem texto técnico', () => {
    let log: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      log = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => log.mockRestore());

    it('Error qualquer → genérica; a mensagem crua não volta nem vai ao log', () => {
      expect(fail(new Error('algo quebrou'))).toEqual(GENERICA);
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain('algo quebrou');
    });

    it('id fora de UUID no banco (22P02): o SQL e os parâmetros não chegam ao cliente', () => {
      const r = fail(drizzle('22P02', 'invalid input syntax for type uuid: "abc"'));
      expect(r).toEqual(GENERICA);
      expect(r.message).not.toMatch(/select|params|uuid/i);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/Failed query|params: abc/);
    });

    it('valor não-Error → genérica', () => {
      expect(fail('x')).toEqual(GENERICA);
      expect(fail(null)).toEqual(GENERICA);
    });

    it('SQL multilinha com linha iniciada por "at" não entra no log; os quadros entram', () => {
      const err = new Error(
        'Failed query: select scheduled_at\n  at time zone \'America/Sao_Paulo\' from "appointments"\nparams: segredo',
      );
      err.name = 'DrizzleQueryError';
      expect(fail(err)).toEqual(GENERICA);
      const logado = JSON.stringify(log.mock.calls);
      expect(logado).not.toMatch(/time zone|segredo|Failed query/);
      expect(logado).toMatch(/ at /);
    });
  });

  it('bloqueio por cobrança → clinic_blocked com texto fixo, sem o status cru', () => {
    const err = Object.assign(new Error("[billing] escrita bloqueada: clínica está 'suspended'"), {
      name: 'ClinicAccessError',
      status: 'suspended',
    });
    const r = fail(err);
    expect(r).toEqual({
      ok: false,
      code: 'clinic_blocked',
      message:
        'As alterações estão bloqueadas pela situação da assinatura da clínica. Fale com o responsável pela conta.',
    });
    expect(r.message).not.toMatch(/suspended|billing/);
  });

  it.each([
    ['PremiumAccessError', 'Este recurso faz parte do plano Premium.'],
    [
      'OperationalAccessError',
      'Este recurso exige uma assinatura paga e ativa, incluída no seu plano.',
    ],
  ])('%s mantém a própria mensagem, já escrita para o usuário', (nome, texto) => {
    expect(fail(Object.assign(new Error(texto), { name: nome }))).toEqual({
      ok: false,
      code: 'error',
      message: texto,
    });
  });

  it('erros de validação com mensagem para o usuário continuam como antes', () => {
    for (const nome of [
      'ClinicalValidationError',
      'SchedulingValidationError',
      'ProntuarioImutavelError',
    ]) {
      expect(
        fail(Object.assign(new Error('Prontuário já está assinado.'), { name: nome })),
      ).toEqual({ ok: false, code: 'error', message: 'Prontuário já está assinado.' });
    }
  });
});

describe('board-logic — fail no check-in (respostas ao usuário)', () => {
  it('chegou→chegou: a chegada já foi registrada (2ª chamada depois do sucesso)', () => {
    expect(fail(new InvalidTransitionError('chegou', 'chegou'))).toEqual({
      ok: false,
      code: 'already_checked_in',
      message: 'A chegada já foi registrada.',
    });
  });

  it('outras transições inválidas continuam "mudou de etapa"', () => {
    for (const [from, to] of [
      ['em_atendimento', 'chegou'],
      ['chegou', 'atendido'],
      ['atendido', 'chegou'],
    ] as const) {
      expect(fail(new InvalidTransitionError(from, to)).code).toBe('invalid_transition');
    }
  });

  const EM_PROCESSAMENTO = {
    ok: false,
    code: 'in_flight',
    message: 'Esta ação ainda está sendo processada. Aguarde alguns segundos e atualize a tela.',
  };

  it('pedido ainda em processamento (mesma chave) → português, sem a chave', () => {
    expect(fail(new IdempotencyInFlightError('scheduling:checkin:abc123'))).toEqual(
      EM_PROCESSAMENTO,
    );
  });

  it('espera de bloqueio estourada no FOR UPDATE (55P03 embrulhado pelo Drizzle)', () => {
    expect(fail(drizzle('55P03', 'canceling statement due to lock timeout'))).toEqual(
      EM_PROCESSAMENTO,
    );
    // Só pela mensagem canônica do Postgres, sem o código (outro driver).
    const semCodigo = Object.assign(new Error('Failed query: select 1'), {
      cause: new Error('canceling statement due to lock timeout'),
    });
    expect(fail(semCodigo)).toEqual(EM_PROCESSAMENTO);
  });

  it('resposta apagada de chave já concluída → português, sem a chave', () => {
    expect(fail(new IdempotencyPurgedError('scheduling:checkin:abc123'))).toEqual({
      ok: false,
      code: 'already_done',
      message: 'Esta ação já foi concluída. Atualize a tela para ver a situação atual.',
    });
  });
});

describe('board-logic — isUuid (fronteira da action)', () => {
  it('aceita o formato canônico, em qualquer caixa', () => {
    expect(isUuid('3f2b8c1e-9a4d-4e7b-8c21-5d6e7f8a9b0c')).toBe(true);
    expect(isUuid('3F2B8C1E-9A4D-4E7B-8C21-5D6E7F8A9B0C')).toBe(true);
  });

  it('recusa o que viraria 22P02 no banco', () => {
    for (const v of [
      'abc',
      '',
      ' 3f2b8c1e-9a4d-4e7b-8c21-5d6e7f8a9b0c',
      "1' or '1'='1",
      null,
      42,
    ]) {
      expect(isUuid(v)).toBe(false);
    }
  });
});

// --- idade ------------------------------------------------------------------

describe('board-logic — ageFromBirthdate', () => {
  const now = new Date('2026-06-04T12:00:00Z');
  const SP = 'America/Sao_Paulo';

  it('calcula a idade em anos completos', () => {
    expect(ageFromBirthdate('1984-06-03', SP, now)).toBe(42); // aniversário já passou
    expect(ageFromBirthdate('1984-06-04', SP, now)).toBe(42); // aniversário é hoje
    expect(ageFromBirthdate('1984-06-05', SP, now)).toBe(41); // aniversário ainda não chegou
  });

  it('usa o dia da clínica: véspera do aniversário às 22h de Brasília ainda não conta', () => {
    const vesperaAs22h = new Date('2026-06-04T01:00:00Z'); // 03/06 22h em Brasília
    expect(ageFromBirthdate('1984-06-04', SP, vesperaAs22h)).toBe(41);
    expect(ageFromBirthdate('1984-06-04', 'UTC', vesperaAs22h)).toBe(42);
    // Às 00h de Brasília o aniversário chega.
    expect(ageFromBirthdate('1984-06-04', SP, new Date('2026-06-04T03:00:00Z'))).toBe(42);
  });

  it('aceita o valor com hora e usa só a data civil', () => {
    expect(ageFromBirthdate('1984-06-04T00:00:00.000Z', SP, now)).toBe(42);
  });

  it('retorna null para ausente/inválida', () => {
    expect(ageFromBirthdate(null, SP, now)).toBeNull();
    expect(ageFromBirthdate('', SP, now)).toBeNull();
    expect(ageFromBirthdate('not-a-date', SP, now)).toBeNull();
  });

  it('rejeita idades absurdas (futuro / > 200 anos)', () => {
    expect(ageFromBirthdate('2999-01-01', SP, now)).toBeNull();
    expect(ageFromBirthdate('1500-01-01', SP, now)).toBeNull();
  });
});

// --- demografia -------------------------------------------------------------

describe('board-logic — sexo + demografia', () => {
  it('sexoShort / sexoLong', () => {
    expect(sexoShort('F')).toBe('F');
    expect(sexoLong('F')).toBe('Feminino');
    expect(sexoShort('M')).toBe('M');
    expect(sexoLong('M')).toBe('Masculino');
    expect(sexoShort(null)).toBeNull();
    expect(sexoLong(null)).toBeNull();
  });

  it('demographicsLine combina idade · sexo (DS "42 anos · F")', () => {
    expect(demographicsLine(42, 'F')).toBe('42 anos · F');
    expect(demographicsLine(42, null)).toBe('42 anos');
    expect(demographicsLine(null, 'M')).toBe('M');
    expect(demographicsLine(null, null)).toBe('');
  });
});

// --- janela do dia (DST-correct) -------------------------------------------

describe('board-logic — clinicDayBounds / tzOffsetMs', () => {
  it('janela = 24h e contém o "now"', () => {
    const now = new Date('2026-06-04T12:00:00Z');
    const { from, to } = clinicDayBounds('America/Sao_Paulo', now);
    expect(to.getTime() - from.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(from.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(now.getTime()).toBeLessThan(to.getTime());
  });

  it('São Paulo (UTC-3, sem DST): meia-noite local = 03:00Z', () => {
    const now = new Date('2026-06-04T12:00:00Z');
    const { from } = clinicDayBounds('America/Sao_Paulo', now);
    expect(from.toISOString()).toBe('2026-06-04T03:00:00.000Z');
  });

  it('pega o dia LOCAL, não o dia UTC (now logo após a meia-noite local)', () => {
    // 02:00Z = 23:00 do dia anterior em São Paulo → janela do dia anterior local.
    const now = new Date('2026-06-04T02:00:00Z');
    const { from, to } = clinicDayBounds('America/Sao_Paulo', now);
    expect(from.toISOString()).toBe('2026-06-03T03:00:00.000Z');
    expect(to.toISOString()).toBe('2026-06-04T03:00:00.000Z');
  });

  it('respeita DST: New York EDT (junho, UTC-4) vs EST (janeiro, UTC-5)', () => {
    const summer = clinicDayBounds('America/New_York', new Date('2026-06-04T12:00:00Z'));
    expect(summer.from.toISOString()).toBe('2026-06-04T04:00:00.000Z'); // EDT
    const winter = clinicDayBounds('America/New_York', new Date('2026-01-15T12:00:00Z'));
    expect(winter.from.toISOString()).toBe('2026-01-15T05:00:00.000Z'); // EST
  });

  it('tzOffsetMs reflete o offset local→UTC (São Paulo = -3h)', () => {
    const off = tzOffsetMs(new Date('2026-06-04T03:00:00Z'), 'America/Sao_Paulo');
    expect(off).toBe(-3 * 60 * 60 * 1000);
  });
});

describe('board-logic — clinicDayBounds em dia de 23 h e 25 h (TEMPO-D1)', () => {
  const H = 60 * 60 * 1000;
  const iso = (b: { from: Date; to: Date }) => [b.from.toISOString(), b.to.toISOString()];

  it.each([
    // [fuso, agora, início, fim exclusivo, horas]
    [
      'America/New_York',
      '2027-03-14T16:00:00Z',
      '2027-03-14T05:00:00.000Z',
      '2027-03-15T04:00:00.000Z',
      23,
    ],
    [
      'America/New_York',
      '2027-11-07T16:00:00Z',
      '2027-11-07T04:00:00.000Z',
      '2027-11-08T05:00:00.000Z',
      25,
    ],
    // 04/11/2018: a meia-noite não existe (00h → 01h); o dia começa no 1º instante, 01h00 local.
    [
      'America/Sao_Paulo',
      '2018-11-04T16:00:00Z',
      '2018-11-04T03:00:00.000Z',
      '2018-11-05T02:00:00.000Z',
      23,
    ],
    [
      'America/Sao_Paulo',
      '2019-02-16T16:00:00Z',
      '2019-02-16T02:00:00.000Z',
      '2019-02-17T03:00:00.000Z',
      25,
    ],
  ])('%s em %s: [%s, %s), %i h', (tz, now, from, to, hours) => {
    const day = clinicDayBounds(tz, new Date(now));
    expect(iso(day)).toEqual([from, to]);
    expect(day.to.getTime() - day.from.getTime()).toBe(hours * H);
  });

  it('dias consecutivos formam partição: o fim de um é o início do seguinte', () => {
    const sabado = clinicDayBounds('America/New_York', new Date('2027-03-13T16:00:00Z'));
    const domingo = clinicDayBounds('America/New_York', new Date('2027-03-14T16:00:00Z'));
    const segunda = clinicDayBounds('America/New_York', new Date('2027-03-15T16:00:00Z'));
    expect(sabado.to).toEqual(domingo.from);
    expect(domingo.to).toEqual(segunda.from);
  });
});

// --- montagem dos cards -----------------------------------------------------

type Appt = Parameters<typeof buildCard>[0];
function appt(over: Partial<Appt> = {}): Appt {
  return {
    id: 'a1',
    patientId: 'p1',
    scheduledAt: '2026-06-04T13:00:00.000Z',
    snapshotProcedureName: 'Consulta',
    observacoes: null,
    status: 'chegou',
    urgencia: false,
    ...over,
  };
}

const patient: CardPatient = {
  nome: 'Maria Helena',
  alergias: ['Dipirona'],
  dataNascimento: '1984-06-03',
  sexo: 'F',
};

describe('board-logic — motivoOf', () => {
  it('procedimento sozinho, ou com observação anexada', () => {
    expect(motivoOf({ snapshotProcedureName: 'Consulta', observacoes: null })).toBe('Consulta');
    expect(motivoOf({ snapshotProcedureName: 'Consulta', observacoes: 'retorno' })).toBe(
      'Consulta · retorno',
    );
  });
});

describe('board-logic — buildCard', () => {
  const now = new Date('2026-06-04T12:00:00Z');

  it('monta o card com idade/sexo/alergias do paciente', () => {
    const card = buildCard(appt(), patient, '2026-06-04T12:30:00.000Z', {
      now,
      timeZone: 'America/Sao_Paulo',
    });
    expect(card).toMatchObject({
      appointmentId: 'a1',
      patientId: 'p1',
      pacienteNome: 'Maria Helena',
      alergias: ['Dipirona'],
      idade: 42,
      sexo: 'F',
      horario: '2026-06-04T13:00:00.000Z',
      motivo: 'Consulta',
      status: 'chegou',
      urgencia: false,
      checkInAt: '2026-06-04T12:30:00.000Z',
    });
  });

  it('walk-in (sem paciente) → nome "Paciente sem cadastro", sem idade/sexo/alergias', () => {
    const card = buildCard(appt({ patientId: null }), undefined, null, {
      now,
      timeZone: 'America/Sao_Paulo',
    });
    expect(card.pacienteNome).toBe('Paciente sem cadastro');
    expect(card.idade).toBeNull();
    expect(card.sexo).toBeNull();
    expect(card.alergias).toEqual([]);
    expect(card.checkInAt).toBeNull();
  });

  it('paciente referenciado mas card ausente → fallback "Paciente"', () => {
    const card = buildCard(appt({ patientId: 'p9' }), undefined, null, {
      now,
      timeZone: 'America/Sao_Paulo',
    });
    expect(card.pacienteNome).toBe('Paciente');
  });
});

describe('board-logic — pickByStatus', () => {
  const rows = [
    { id: 1, status: 'chegou' as const },
    { id: 2, status: 'em_atendimento' as const },
    { id: 3, status: 'chegou' as const },
    { id: 4, status: 'atendido' as const },
  ];

  it('filtra por status preservando a ordem', () => {
    expect(pickByStatus(rows, ['chegou']).map((r) => r.id)).toEqual([1, 3]);
    expect(pickByStatus(rows, ['agendado', 'confirmado'])).toEqual([]);
  });

  it('respeita o teto da coluna (limit)', () => {
    expect(pickByStatus(rows, ['chegou'], 1).map((r) => r.id)).toEqual([1]);
  });
});

describe('STATE-001 — ações derivadas da máquina de estados', () => {
  it('falta é oferecida em agendado e confirmado (transição válida)', () => {
    expect(canMarkNoShow('agendado')).toBe(true);
    expect(canMarkNoShow('confirmado')).toBe(true);
  });

  it('falta NÃO é oferecida depois do check-in — `chegou → faltou` não existe', () => {
    // Era exatamente aqui que o botão aparecia e a action recusava com
    // HTTP 200 e zero persistência.
    expect(canMarkNoShow('chegou')).toBe(false);
    expect(canMarkNoShow('em_atendimento')).toBe(false);
  });

  it('estados terminais não oferecem nada', () => {
    for (const s of ['atendido', 'cancelado', 'faltou'] as const) {
      expect(canMarkNoShow(s)).toBe(false);
      expect(canCheckIn(s)).toBe(false);
    }
  });

  it('check-in é oferecido apenas onde `→ chegou` é válido', () => {
    expect(canCheckIn('agendado')).toBe(true);
    expect(canCheckIn('confirmado')).toBe(true);
    expect(canCheckIn('chegou')).toBe(false);
  });
});
