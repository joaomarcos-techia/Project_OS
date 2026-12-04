/**
 * Financial domain logic (C9) — state machine de `lancamentos` + helpers puros.
 *
 * [R1] A transição de status vive AQUI (domínio), não num trigger de banco. O
 * trigger só barra colunas imutáveis (valor/tipo/created_via/...). Toda Server
 * Action que muda status DEVE chamar `assertLancamentoTransition` antes do UPDATE
 * (espelho de scheduling/state-machine.ts).
 *
 * Estados:
 *   pendente → parcial → pago
 *      ↓  ↘        ↓  ↘     ↓
 *   cancelado  estornado (compensação append-only)
 *
 * Terminais (cancelado / estornado): sem saída.
 * `pago` só pode ir para `estornado` (nunca volta a pendente/parcial).
 *
 * Sem `if (status === ...)` de transição em nenhum outro lugar do sistema.
 */
import { LancamentoStateError } from './errors';
import type { LancamentoStatus, LancamentoTipo } from './types';

export const LANCAMENTO_STATES = ['pendente', 'parcial', 'pago', 'cancelado', 'estornado'] as const;

export const TERMINAL_LANCAMENTO_STATES = ['cancelado', 'estornado'] as const;

/** Tabela de transições congelada. Mudar aqui exige atualizar logic.test.ts. */
const VALID_TRANSITIONS: Record<LancamentoStatus, readonly LancamentoStatus[]> = {
  pendente: ['parcial', 'pago', 'cancelado', 'estornado'],
  parcial: ['parcial', 'pago', 'cancelado', 'estornado'],
  pago: ['estornado'],
  cancelado: [],
  estornado: [],
};

export function isTerminalLancamento(status: LancamentoStatus): boolean {
  return (TERMINAL_LANCAMENTO_STATES as readonly string[]).includes(status);
}

export function canTransitionLancamento(from: LancamentoStatus, to: LancamentoStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Lança LancamentoStateError (409) quando `from → to` não é permitido. */
export function assertLancamentoTransition(from: LancamentoStatus, to: LancamentoStatus): void {
  if (!canTransitionLancamento(from, to)) {
    throw new LancamentoStateError(`transição inválida de lançamento: '${from}' → '${to}'`);
  }
}

/** Arredonda para 2 casas (centavos) — evita drift de ponto flutuante. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Status resultante de um pagamento: total pago >= valor ⇒ 'pago', senão 'parcial'.
 * Não decide cancelado/estornado (isso é ação explícita do operador).
 */
export function calcStatusPagamento(valor: number, valorPagoTotal: number): 'parcial' | 'pago' {
  return round2(valorPagoTotal) >= round2(valor) ? 'pago' : 'parcial';
}

/** Tipo do lançamento de compensação (estorno) = oposto do original. */
/**
 * Como um lançamento NASCE quando já existe dinheiro alocado a ele
 * (ADR-051 1.5b.2 — sinal pago antes do atendimento).
 *
 * Existe separado de `calcStatusPagamento` porque aquela função **nunca devolve
 * `pendente`**: `calcStatusPagamento(200, 0)` responde `'parcial'`, o que estaria
 * errado num lançamento sem nenhum pagamento. Ela assume que houve uma baixa;
 * aqui o zero é um caso legítimo e frequente (a esmagadora maioria dos
 * atendimentos não tem sinal).
 */
export function statusAoCriar(valor: number, valorPago: number): LancamentoStatus {
  if (round2(valorPago) <= 0) return 'pendente';
  return calcStatusPagamento(valor, valorPago);
}

/**
 * Quanto de cada crédito é consumido, na ordem recebida, até cobrir o valor.
 *
 * Devolve alocação PARCIAL quando o crédito é maior que o saldo restante — não
 * se descarta a sobra nem se aloca mais do que o lançamento vale (invariante 4
 * do ADR-051: `valorPago` só cresce por dinheiro recebido E alocado). Na 1.5b a
 * sobra não acontece (o sinal é percentual do valor), mas ela passa a existir no
 * dia em que houver reajuste de valor ou pagamento misto — e nesse dia o
 * comportamento tem de ser previsível, não uma surpresa.
 */
export function allocateCreditsTo(
  valor: number,
  creditos: readonly { id: string; amount: number }[],
): { allocations: { id: string; amount: number }[]; total: number } {
  const teto = round2(valor);
  const allocations: { id: string; amount: number }[] = [];
  let total = 0;
  for (const credito of creditos) {
    const restante = round2(teto - total);
    if (restante <= 0) break;
    const usar = round2(Math.min(restante, round2(credito.amount)));
    if (usar <= 0) continue;
    allocations.push({ id: credito.id, amount: usar });
    total = round2(total + usar);
  }
  return { allocations, total };
}

export function estornoTipoOposto(tipo: LancamentoTipo): LancamentoTipo {
  return tipo === 'receber' ? 'pagar' : 'receber';
}

/** Descrição do lançamento automático gerado pelo faturamento. */
export function atendimentoDescricao(procedureName: string): string {
  return `Atendimento - ${procedureName}`;
}

/** Descrição do lançamento de estorno (referencia o original). */
export function estornoDescricao(originalDescricao: string): string {
  return `Estorno - ${originalDescricao}`;
}

/**
 * A baixa original só pode se tornar `estornado` quando todo o valor que foi
 * efetivamente recebido/pago já foi devolvido. Enquanto houver saldo
 * reembolsável, o lançamento original continua sendo a fonte da entrada e a
 * compensação quitada registra a saída parcial.
 */
export function isEstornoIntegral(valorPago: number, valorEstornado: number): boolean {
  return round2(valorEstornado) >= round2(valorPago);
}

/**
 * Offset (ms) da timezone `tz` no instante `at`: wall-clock local − UTC.
 * Ex.: America/Sao_Paulo (UTC-3) → −10_800_000. Usa Intl (DST-aware).
 */
export function tzOffsetMs(tz: string, at: Date): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(at)) map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - at.getTime();
}

// --- janelas financeiras por dia civil (F2, QORO-1202-07) -------------------
//
// Cada borda é o PRIMEIRO instante civil do seu próprio dia no fuso da clínica, com precisão de ms. Não se
// reaproveita o offset de "agora" (errava em dia de 23/25 h e herdava a fração de segundo de `now`).
// - Meia-noite: candidatos `meia-noite de parede − offset`, com os offsets de antes e de depois dela; vale o
//   PRIMEIRO candidato em que o relógio marca exatamente 00:00:00.000 do dia (meia-noite repetida → primeira
//   ocorrência: Asia/Amman 29/10/2021, America/St_Johns 01/11/2009).
// - Meia-noite inexistente (salto ou dia pulado): busca binária delimitada (±15 h/13 h, ~27 passos) do primeiro
//   instante em que o relógio já marca o dia ou depois.
// Ressalva: se o relógio volta para a véspera depois da primeira meia-noite (St_Johns, 02:31Z–03:30Z de
// 01/11/2009), esse trecho fica dentro de [from, to) do novo dia; o intervalo contínuo não o exclui.
// Diferente de `startOfDayInTimeZone` (lib/datetime), que escolhe a segunda meia-noite e cai no fuso padrão se o
// fuso for inválido; aqui um fuso inválido lança o RangeError do Intl, como antes.

const HOUR_MS = 3_600_000;

interface CivilDay {
  y: number;
  m: number; // 1–12
  d: number;
}

/** Formatador de campos de parede no fuso; fuso inválido lança RangeError (sem fallback). */
function wallFormat(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
}

/** Instante UTC (ms) com os campos dados, sem o mapeamento de anos 0–99 do `Date.UTC`. */
function utcFields(y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0): number {
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  date.setUTCHours(h, mi, s, ms);
  return date.getTime();
}

/** Relógio de parede do fuso no instante `t`, como ms "UTC" (campos numéricos, com os ms de `t`). */
function wallMs(format: Intl.DateTimeFormat, t: number): number {
  const f: Record<string, number> = {};
  for (const p of format.formatToParts(new Date(t)))
    if (p.type !== 'literal') f[p.type] = Number(p.value);
  return utcFields(
    f.year!,
    f.month!,
    f.day!,
    f.hour!,
    f.minute!,
    f.second!,
    ((t % 1000) + 1000) % 1000,
  );
}

function civilDayAt(format: Intl.DateTimeFormat, t: number): CivilDay {
  const w = new Date(wallMs(format, t));
  return { y: w.getUTCFullYear(), m: w.getUTCMonth() + 1, d: w.getUTCDate() };
}

/** Primeiro instante civil (ms) do dia `day` no fuso. */
function civilDayStartMs(format: Intl.DateTimeFormat, day: CivilDay): number {
  const wallMidnight = utcFields(day.y, day.m, day.d);
  // A meia-noite real cai em [parede − 14 h, parede + 12 h]; offsets de antes e de depois dela.
  const offsets = [wallMidnight - 15 * HOUR_MS, wallMidnight + 13 * HOUR_MS].map(
    (t) => wallMs(format, t) - t,
  );
  const midnights = [...new Set(offsets.map((off) => wallMidnight - off))]
    .filter((t) => wallMs(format, t) === wallMidnight)
    .sort((a, b) => a - b);
  if (midnights.length > 0) return midnights[0]!;
  // Sem meia-noite: primeiro instante já no dia ou depois, por busca binária delimitada.
  const reached = (t: number) => wallMs(format, t) >= wallMidnight;
  let lo = wallMidnight - 15 * HOUR_MS; // relógio ainda na véspera (offset ≤ +14 h)
  let hi = wallMidnight + 13 * HOUR_MS; // relógio já no dia (offset ≥ −12 h)
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (reached(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Dia civil deslocado (aritmética de calendário normalizada, sem fuso). */
function shiftCivilDay(day: CivilDay, days: number, months = 0): CivilDay {
  const w = new Date(utcFields(day.y, day.m + months, day.d + days));
  return { y: w.getUTCFullYear(), m: w.getUTCMonth() + 1, d: w.getUTCDate() };
}

/** Janela [from, to) do dia atual na timezone da clínica, como instantes UTC. */
export function clinicDayBounds(tz: string, now: Date = new Date()): { from: Date; to: Date } {
  const format = wallFormat(tz);
  const today = civilDayAt(format, now.getTime());
  return {
    from: new Date(civilDayStartMs(format, today)),
    to: new Date(civilDayStartMs(format, shiftCivilDay(today, 1))),
  };
}

/**
 * Janela [from, to) do dia civil `ymd` ('AAAA-MM-DD') na timezone da clínica, como instantes UTC. Mesmas bordas
 * de `clinicDayBounds`, para um dia escolhido (ex.: a data de um agendamento) em vez de "hoje"; o dia pode ter
 * 23 h ou 25 h (TEMPO-D2).
 */
export function clinicDayBoundsOf(tz: string, ymd: string): { from: Date; to: Date } {
  const format = wallFormat(tz);
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const day: CivilDay = { y, m, d };
  return {
    from: new Date(civilDayStartMs(format, day)),
    to: new Date(civilDayStartMs(format, shiftCivilDay(day, 1))),
  };
}

/** Janela [1º do mês 00:00, 1º do mês seguinte 00:00) no fuso da clínica (UTC). */
export function clinicMonthBounds(tz: string, now: Date = new Date()): { from: Date; to: Date } {
  const format = wallFormat(tz);
  const today = civilDayAt(format, now.getTime());
  const first = { y: today.y, m: today.m, d: 1 };
  return {
    from: new Date(civilDayStartMs(format, first)),
    to: new Date(civilDayStartMs(format, shiftCivilDay(first, 0, 1))),
  };
}
