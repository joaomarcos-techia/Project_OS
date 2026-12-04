/**
 * Lógica PURA do board do Consultório (C8) — sem I/O, sem `'use server'`, sem
 * `server-only`. Extraída de `actions.ts` (que, sendo `'use server'`, só pode
 * exportar funções async) para ficar testável em isolamento (vitest).
 *
 * Aqui mora: mapeamento de erro→`ActionResult` (o banner de concorrência depende
 * disso), a janela do dia no timezone da clínica (DST-correct), o cálculo de
 * idade e a montagem/bucketização dos cards. Nada toca o banco.
 */
import { ageOnDate, todayInTimeZone } from '@/lib/datetime/clinic-calendar';
import { allowedTransitions, type AppointmentState } from '@/contexts/scheduling/state-machine';
import type { AppointmentStatusDTO, AppointmentSummary } from '@/contexts/scheduling/types';

import type { ActionResult, BoardCardDTO, BoardDTO } from './board-types';

export const BOARD_LIMIT = 50;
export const DAY_FETCH_CAP = 200;
export const STATUS_TODAY: AppointmentStatusDTO[] = [
  'agendado',
  'confirmado',
  'chegou',
  'em_atendimento',
  'atendido',
];

export const EMPTY_BOARD: BoardDTO = {
  activeDoctorId: null,
  doctors: [],
  aChegar: [],
  salaEspera: [],
  emAtendimento: [],
  finalizadas: [],
  truncated: false,
};

export type Sexo = 'M' | 'F' | 'O' | 'N';

/** Forma mínima do paciente que o card precisa (subconjunto de PatientCard). */
export interface CardPatient {
  nome: string;
  alergias: string[];
  dataNascimento: string | null;
  sexo: Sexo | null;
}

// --- ActionResult helpers ---------------------------------------------------

export function ok<T>(data: T): { ok: true; data: T } {
  return { ok: true, data };
}

/** Formato canônico de UUID (8-4-4-4-12 hex), o mesmo que o banco devolve nos ids. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id que pode ir ao banco: fora do formato, o 22P02 do Postgres traria o SQL na mensagem. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Espera de bloqueio estourada (SQLSTATE 55P03). A tradução de `idempotentMutation`
 * só cobre o INSERT da chave; o `FOR UPDATE` da transição chega aqui embrulhado pelo
 * Drizzle, com o código em `.cause`. Mesmo critério de `isLockTimeout` (lib/outbox),
 * repetido aqui para este módulo continuar puro (aquele importa `env`).
 */
function isLockTimeout(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    const { code, message, cause } = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (code === '55P03') return true;
    if (typeof message === 'string' && /canceling statement due to lock timeout/i.test(message)) {
      return true;
    }
    current = cause;
  }
  return false;
}

/** Erros de domínio cuja mensagem já é escrita para o usuário: seguem como antes. */
const USER_MESSAGE_ERRORS = new Set([
  'ClinicalValidationError',
  'SchedulingValidationError',
  'ProntuarioImutavelError',
  'PremiumAccessError',
  'OperationalAccessError',
]);

const IN_FLIGHT = {
  ok: false,
  code: 'in_flight',
  message: 'Esta ação ainda está sendo processada. Aguarde alguns segundos e atualize a tela.',
} as const;

/**
 * Traduz um erro de domínio para `ActionResult` (sem redirect). O `name` do erro
 * é o contrato — as actions de C6/C7 lançam erros nomeados; aqui viram código +
 * mensagem em pt-BR para o usuário. Desconhecido → `error` genérico: o texto cru
 * (que pode trazer SQL e parâmetros) fica só no log do servidor, sem a mensagem.
 */
export function fail(err: unknown): { ok: false; code: string; message: string } {
  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
  switch (name) {
    case 'InvalidTransitionError': {
      // chegou→chegou: outra chamada já registrou a chegada (2º clique depois do
      // sucesso, resposta perdida). Nada mudou agora; o núcleo segue estrito.
      const { from, to } = err as { from?: unknown; to?: unknown };
      if (from === 'chegou' && to === 'chegou') {
        return { ok: false, code: 'already_checked_in', message: 'A chegada já foi registrada.' };
      }
      return {
        ok: false,
        code: 'invalid_transition',
        message: 'Esta ação não é mais possível — o paciente já mudou de etapa.',
      };
    }
    case 'IdempotencyInFlightError':
      return { ...IN_FLIGHT };
    case 'IdempotencyPurgedError':
      return {
        ok: false,
        code: 'already_done',
        message: 'Esta ação já foi concluída. Atualize a tela para ver a situação atual.',
      };
    case 'SchedulingConflictError':
      return { ok: false, code: 'conflict', message: 'Conflito de estado. Recarregue o quadro.' };
    case 'AppointmentNotFoundError':
      return { ok: false, code: 'not_found', message: 'Agendamento não encontrado.' };
    case 'AuthError':
      return { ok: false, code: 'forbidden', message: 'Você não tem permissão para esta ação.' };
    case 'IdempotencyConflictError':
      return {
        ok: false,
        code: 'duplicate',
        message: 'Reenvio duplicado com dados diferentes. Recarregue e tente de novo.',
      };
    case 'ProntuarioConflitoError':
      return {
        ok: false,
        code: 'conflict',
        message: 'O prontuário foi alterado em outra janela. Recarregue.',
      };
    case 'ClinicAccessError':
      // Escrita bloqueada pela cobrança (o servidor já barrou): não é falha passageira.
      // Texto fixo, sem o status cru da clínica. Texto provisório, sujeito a revisão.
      return {
        ok: false,
        code: 'clinic_blocked',
        message:
          'As alterações estão bloqueadas pela situação da assinatura da clínica. Fale com o responsável pela conta.',
      };
    default: {
      if (USER_MESSAGE_ERRORS.has(name) && err instanceof Error) {
        return { ok: false, code: 'error', message: err.message };
      }
      if (isLockTimeout(err)) return { ...IN_FLIGHT };
      // Sem a mensagem no log: no erro do Drizzle ela carrega o SQL e os parâmetros.
      console.error('[consultorio] erro não mapeado:', {
        name: name || typeof err,
        // Só os quadros `at …`: a pilha abre com "<nome>: <mensagem>", e a mensagem pode
        // ter várias linhas (até uma de SQL começando por "at"). Descarta o cabeçalho
        // inteiro antes de filtrar.
        stack:
          err instanceof Error
            ? err.stack
                ?.split('\n')
                .slice(String(err.message).split('\n').length)
                .filter((line) => /^\s+at /.test(line))
                .join('\n')
            : undefined,
      });
      return {
        ok: false,
        code: 'error',
        message: 'Não foi possível concluir a ação. Tente novamente.',
      };
    }
  }
}

// --- timezone / janela do dia ----------------------------------------------

/** local→UTC offset (ms) de uma data num timezone IANA (DST-correct via Intl). */
export function tzOffsetMs(date: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    // hourCycle:'h23' (não hour12:false): evita o bug do ICU que renderiza
    // meia-noite como "24" em alguns runtimes (Node/UTC do CI) → offset +21h errado.
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map: Record<string, number> = {};
  for (const p of dtf.formatToParts(date)) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(map.year!, map.month! - 1, map.day!, map.hour!, map.minute!, map.second!);
  return asUtc - date.getTime();
}

/** Janela [00:00, 24:00) de HOJE no timezone da clínica, como instantes UTC. */
export function clinicDayBounds(tz: string, now: Date = new Date()): { from: Date; to: Date } {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = ymd.split('-').map(Number);
  const utcGuess = Date.UTC(y!, m! - 1, d!, 0, 0, 0);
  const off = tzOffsetMs(new Date(utcGuess), tz);
  const from = new Date(utcGuess - off);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  return { from, to };
}

// --- demografia do card -----------------------------------------------------

/**
 * Idade em anos completos no dia de HOJE da clínica. `data_nascimento` é data
 * civil (YYYY-MM-DD) e é comparada com a data civil de hoje no fuso da clínica:
 * com o "hoje" do servidor (UTC), a idade subia na véspera do aniversário a
 * partir das 21h de Brasília. null se ausente/inválida.
 */
export function ageFromBirthdate(
  dateStr: string | null,
  timeZone: string,
  now: Date = new Date(),
): number | null {
  if (!dateStr) return null;
  return ageOnDate(dateStr.slice(0, 10), todayInTimeZone(timeZone, now));
}

const SEXO_SHORT: Record<Sexo, string> = { M: 'M', F: 'F', O: 'Outro', N: '—' };
const SEXO_LONG: Record<Sexo, string> = {
  M: 'Masculino',
  F: 'Feminino',
  O: 'Outro',
  N: 'Não informado',
};

export function sexoShort(sexo: Sexo | null): string | null {
  return sexo ? SEXO_SHORT[sexo] : null;
}
export function sexoLong(sexo: Sexo | null): string | null {
  return sexo ? SEXO_LONG[sexo] : null;
}

/** "42 anos · F" / "42 anos" / "F" / "" — linha de demografia do card (DS). */
export function demographicsLine(idade: number | null, sexo: Sexo | null): string {
  const parts: string[] = [];
  if (idade != null) parts.push(`${idade} anos`);
  const s = sexoShort(sexo);
  if (s) parts.push(s);
  return parts.join(' · ');
}

// --- montagem dos cards -----------------------------------------------------

export function motivoOf(
  a: Pick<AppointmentSummary, 'snapshotProcedureName' | 'observacoes'>,
): string {
  return a.observacoes ? `${a.snapshotProcedureName} · ${a.observacoes}` : a.snapshotProcedureName;
}

type CardAppointment = Pick<
  AppointmentSummary,
  | 'id'
  | 'patientId'
  | 'scheduledAt'
  | 'snapshotProcedureName'
  | 'observacoes'
  | 'status'
  | 'urgencia'
>;

/**
 * Monta um `BoardCardDTO` a partir do appointment + paciente resolvido +
 * check-in. Puro: `now` injetado para a idade ser determinística em teste.
 */
export function buildCard(
  a: CardAppointment,
  patient: CardPatient | undefined,
  checkInAt: string | null,
  clock: { now: Date; timeZone: string },
  queue?: { position: number; estimatedWaitMinutes: number },
): BoardCardDTO {
  return {
    appointmentId: a.id,
    patientId: a.patientId,
    pacienteNome: patient?.nome ?? (a.patientId ? 'Paciente' : 'Paciente sem cadastro'),
    alergias: patient?.alergias ?? [],
    idade: ageFromBirthdate(patient?.dataNascimento ?? null, clock.timeZone, clock.now),
    sexo: patient?.sexo ?? null,
    horario: a.scheduledAt,
    motivo: motivoOf(a),
    status: a.status,
    urgencia: a.urgencia,
    checkInAt,
    ...(queue
      ? { queuePosition: queue.position, estimatedWaitMinutes: queue.estimatedWaitMinutes }
      : {}),
  };
}

/** Filtra por status e corta no teto da coluna (ordem preservada). */
export function pickByStatus<T extends { status: AppointmentStatusDTO }>(
  appts: readonly T[],
  statuses: readonly AppointmentStatusDTO[],
  limit: number = BOARD_LIMIT,
): T[] {
  return appts.filter((a) => statuses.includes(a.status)).slice(0, limit);
}

export type { ActionResult };

/**
 * STATE-001 — quais ações a UI pode oferecer para um card, DERIVADO da máquina
 * de estados em vez de reescrito no layout.
 *
 * O bug: `CheckinStrip` (agendado/confirmado) não oferecia falta, e
 * `WaitingCard` (chegou) sempre oferecia. Só que a tabela de transições permite
 * `agendado|confirmado → faltou` e PROÍBE `chegou → faltou`. Resultado: a etapa
 * em que registrar falta é válido não tinha o botão, e a etapa que tinha o
 * botão rejeitava a transição com HTTP 200 e zero persistência — a clínica
 * simplesmente não conseguia registrar no-show pela interface.
 *
 * Derivar de `allowedTransitions` faz o layout seguir a regra automaticamente
 * se a tabela mudar, em vez de as duas versões divergirem em silêncio de novo.
 */
export function canMarkNoShow(status: AppointmentStatusDTO): boolean {
  return allowedTransitions(status as AppointmentState).includes('faltou');
}

export function canCheckIn(status: AppointmentStatusDTO): boolean {
  return allowedTransitions(status as AppointmentState).includes('chegou');
}
