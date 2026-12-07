/**
 * Slot resolver (C6) — PURE. No DB, no I/O. `getAvailableSlots` (queries.ts) is
 * the thin wrapper that fetches rows and converts timezone at the boundary.
 *
 * Timezone (R10/M7): `doctor_availability` is wall-clock local (weekday +
 * start_time/end_time); `appointments.scheduled_at` is a UTC instant. Mixing
 * them without the clinic tz produces wrong slots near midnight (Sun 23:30 UTC =
 * Mon 00:30 in America/Sao_Paulo). We convert with `Intl.DateTimeFormat`
 * (built into Node's ICU — no dependency, DST-correct), so `computeSlots`
 * receives only local-naive primitives and stays trivially testable.
 *
 * CONGELADO: 1 clínica = 1 timezone (clinics.timezone) até existir override por
 * unidade (ADR-014).
 */

// --- local-naive shapes consumed by the pure core --------------------------

export interface LocalDay {
  date: string; // YYYY-MM-DD (clinic-local calendar day)
  weekday: number; // 0=domingo .. 6=sábado (matches Postgres dow + our column)
}
export interface LocalAvailability {
  doctorId: string;
  unitId: string | null;
  weekday: number;
  startMin: number; // minutes from local midnight
  endMin: number;
}
export interface LocalBusy {
  doctorId: string;
  date: string;
  startMin: number;
  endMin: number;
}
export interface LocalHoliday {
  date: string;
  unitId: string | null;
  startMin: number | null; // null = dia inteiro
  endMin: number | null;
}
export interface LocalSlot {
  doctorId: string;
  unitId: string | null;
  date: string;
  startMin: number;
  endMin: number;
}

export interface ComputeSlotsParams {
  days: LocalDay[];
  availabilities: LocalAvailability[];
  busy: LocalBusy[];
  holidays: LocalHoliday[];
  slotMinutes: number;
  doctorId?: string | undefined;
  unitId?: string | null | undefined;
}

/** Two half-open intervals [a1,a2) and [b1,b2) overlap iff a1 < b2 && b1 < a2. */
function overlaps(a1: number, a2: number, b1: number, b2: number): boolean {
  return a1 < b2 && b1 < a2;
}

/**
 * Pure slot computation: availability windows minus busy appointments minus
 * holidays, sliced into discrete `slotMinutes` blocks. Deterministic; no tz.
 */
export function computeSlots(params: ComputeSlotsParams): LocalSlot[] {
  const { days, availabilities, busy, holidays, slotMinutes } = params;
  if (slotMinutes <= 0) return [];
  const out: LocalSlot[] = [];

  for (const day of days) {
    const dayHolidays = holidays.filter((h) => h.date === day.date);

    for (const av of availabilities) {
      if (av.weekday !== day.weekday) continue;
      if (params.doctorId !== undefined && av.doctorId !== params.doctorId) continue;
      if (params.unitId !== undefined && av.unitId !== params.unitId) continue;

      // Holidays that apply to this window's unit (NULL holiday = toda a clínica).
      const applicable = dayHolidays.filter((h) => h.unitId === null || h.unitId === av.unitId);
      const fullDay = applicable.some((h) => h.startMin === null);
      if (fullDay) continue;

      const blocked: Array<[number, number]> = [];
      for (const h of applicable) {
        if (h.startMin !== null && h.endMin !== null) blocked.push([h.startMin, h.endMin]);
      }
      for (const b of busy) {
        if (b.doctorId === av.doctorId && b.date === day.date) blocked.push([b.startMin, b.endMin]);
      }

      for (let s = av.startMin; s + slotMinutes <= av.endMin; s += slotMinutes) {
        const e = s + slotMinutes;
        const collides = blocked.some(([b1, b2]) => overlaps(s, e, b1, b2));
        if (!collides) {
          out.push({
            doctorId: av.doctorId,
            unitId: av.unitId,
            date: day.date,
            startMin: s,
            endMin: e,
          });
        }
      }
    }
  }
  return out;
}

const MINUTES_PER_DAY = 1440;

/**
 * Ocupação de um atendimento como trechos por dia local (QORO-1202-07 A1). Antes, toda a duração
 * ficava presa ao dia do início: um atendimento das 23h45 às 00h15 não bloqueava a meia-noite do
 * dia seguinte. Agora cada dia local tocado recebe o seu trecho; o fim continua exclusivo, então um
 * horário que começa exatamente no fim do atendimento segue livre.
 *
 * No mesmo dia, a conta é a de sempre (`início + duração` em minutos locais). Viradas de horário
 * dentro do mesmo dia ficam como estavam (fora do escopo de A1).
 */
export function busyLocalSegments(
  doctorId: string,
  startAt: Date,
  durationMin: number,
  timeZone: string,
): LocalBusy[] {
  const start = localDateMinutes(startAt, timeZone);
  const endAt = new Date(startAt.getTime() + durationMin * 60_000);
  const end = localDateMinutes(endAt, timeZone);
  if (end.date <= start.date) {
    return [
      { doctorId, date: start.date, startMin: start.minutes, endMin: start.minutes + durationMin },
    ];
  }
  return eachLocalDayInRange(startAt, endAt, timeZone).flatMap(({ date }) => {
    const startMin = date === start.date ? start.minutes : 0;
    const endMin = date === end.date ? end.minutes : MINUTES_PER_DAY;
    return endMin > startMin ? [{ doctorId, date, startMin, endMin }] : [];
  });
}

/** Piso local (wall-clock da clínica) usado por `filterSlotsFrom`. */
export interface LocalFloor {
  /** YYYY-MM-DD no fuso da clínica. */
  date: string;
  /** Minutos desde a meia-noite local. */
  minutes: number;
}

/**
 * Descarta os slots que COMEÇAM antes do piso local (auditoria 2026-08-14, F-03).
 *
 * `computeSlots` é deliberadamente cego ao relógio: ele recebe DIAS e devolve
 * todos os blocos de disponibilidade daqueles dias. Quem chama com `from` no
 * meio do dia — o agente, sempre — recebia os blocos da manhã inteira já
 * vencidos: às 15:00, `slots[0]` era 08:00, e `prepare_appointment` preparava
 * uma marcação no passado que o core recusava só na confirmação.
 *
 * Puro e local-naive de propósito: a comparação de `YYYY-MM-DD` é lexicográfica
 * e portanto cronológica, então não há conversão de fuso aqui — o caller já
 * traduziu o instante em piso local com `localDateMinutes`.
 *
 * NÃO é aplicado por padrão: Relatórios pede capacidade livre de janelas
 * PASSADAS (`relatorios/data.ts`), e filtrar ali zeraria a taxa de ocupação.
 */
export function filterSlotsFrom(slots: LocalSlot[], floor: LocalFloor): LocalSlot[] {
  return slots.filter(
    (s) => s.date > floor.date || (s.date === floor.date && s.startMin >= floor.minutes),
  );
}

// --- timezone helpers (Intl-based; DST-correct; no dependency) -------------

interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(instant)) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Offset (ms) of `timeZone` at `instant`: localWallClock - UTC. */
function tzOffsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - instant.getTime();
}

const ONE_DAY_MS = 86_400_000;

/** Instantes UTC em que o relógio de `timeZone` marca exatamente esta hora, em ordem. */
function wallClockInstants(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): { guess: number; matches: number[] } {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // Offsets de antes e de depois de uma virada próxima: a mesma hora pode valer 0, 1 ou 2 instantes.
  const offsets = new Set(
    [guess - ONE_DAY_MS, guess, guess + ONE_DAY_MS].map((at) => tzOffsetMs(new Date(at), timeZone)),
  );
  const matches = [...offsets]
    .map((offset) => guess - offset)
    .filter((at) => {
      const p = zonedParts(new Date(at), timeZone);
      return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) === guess;
    })
    .sort((a, b) => a - b);
  return { guess, matches: [...new Set(matches)] };
}

/** A hora de parede existe no fuso nesse dia (falso só dentro do salto do horário de verão). */
export function wallClockExists(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): boolean {
  return wallClockInstants(year, month, day, hour, minute, timeZone).matches.length > 0;
}

/**
 * Convert a wall-clock time in `timeZone` to the corresponding UTC instant, pela política de
 * `recurrence-policy.ts`: hora ambígua → PRIMEIRA ocorrência; hora inexistente → depois da virada,
 * deslocada pelo tamanho do salto (02:30 no dia do salto em Nova York vira 03:30).
 *
 * O deslocamento é das ocorrências seguintes da série. Escolha direta (consulta, ausência) confere
 * `wallClockExists` antes; vaga ordinária usa `localSlotInstants`.
 */
export function zonedWallToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const { guess, matches } = wallClockInstants(year, month, day, hour, minute, timeZone);
  if (matches.length > 0) return new Date(matches[0]!);
  // Inexistente: com o offset de antes da virada, o instante já cai depois dela.
  return new Date(guess - tzOffsetMs(new Date(guess - ONE_DAY_MS), timeZone));
}

/**
 * Instantes UTC de uma vaga de `computeSlots`, sem o deslocamento da recorrência. Início local
 * inexistente (salto do horário de verão) não vira vaga; hora repetida fica na primeira ocorrência.
 * O fim é o início mais a duração da vaga: início < fim, e o intervalo real tem os minutos que a
 * vaga promete, também quando o fim local cai no salto ou na hora repetida.
 */
export function localSlotInstants(
  slot: Pick<LocalSlot, 'date' | 'startMin' | 'endMin'>,
  timeZone: string,
): { startAt: Date; endAt: Date } | null {
  const durationMin = slot.endMin - slot.startMin;
  if (durationMin <= 0) return null;
  const [year, month, day] = slot.date.split('-').map(Number) as [number, number, number];
  const hour = Math.floor(slot.startMin / 60);
  const [start] = wallClockInstants(year, month, day, hour, slot.startMin % 60, timeZone).matches;
  if (start === undefined) return null;
  return { startAt: new Date(start), endAt: new Date(start + durationMin * 60_000) };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** UTC instant → { date: 'YYYY-MM-DD', minutes-from-midnight } in `timeZone`. */
export function localDateMinutes(
  instant: Date,
  timeZone: string,
): { date: string; minutes: number } {
  const p = zonedParts(instant, timeZone);
  return {
    date: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
    minutes: p.hour * 60 + p.minute,
  };
}

/** 'HH:MM' or 'HH:MM:SS' → minutes from midnight. */
export function parseTimeToMinutes(t: string): number {
  const [h, m] = t.split(':');
  return Number(h) * 60 + Number(m);
}

/** minutes → 'HH:MM:SS'. */
export function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${pad2(h)}:${pad2(m)}:00`;
}

/** Day-of-week (0=Sunday..6=Saturday) of a 'YYYY-MM-DD' calendar date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

/** Enumerate clinic-local calendar days in [fromUtc, toUtc] (inclusive endpoints). */
export function eachLocalDayInRange(fromUtc: Date, toUtc: Date, timeZone: string): LocalDay[] {
  const start = localDateMinutes(fromUtc, timeZone).date;
  const end = localDateMinutes(toUtc, timeZone).date;
  const days: LocalDay[] = [];
  const [sy, sm, sd] = start.split('-').map(Number);
  // step calendar dates in UTC-naive space (pure date arithmetic)
  const cursor = new Date(Date.UTC(sy!, sm! - 1, sd!));
  const endStamp = (() => {
    const [ey, em, ed] = end.split('-').map(Number);
    return Date.UTC(ey!, em! - 1, ed!);
  })();
  while (cursor.getTime() <= endStamp) {
    const date = `${cursor.getUTCFullYear()}-${pad2(cursor.getUTCMonth() + 1)}-${pad2(cursor.getUTCDate())}`;
    days.push({ date, weekday: cursor.getUTCDay() });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}
