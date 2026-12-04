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
// Cada borda é o PRIMEIRO instante do seu próprio dia civil no fuso da clínica, com precisão de ms. Não se
// reaproveita o offset de "agora" (errava em dia de 23/25 h e herdava a fração de segundo de `now`). Meia-noite
// repetida (ex.: Asia/Amman, 29/10/2021) começa na PRIMEIRA ocorrência; meia-noite inexistente começa no primeiro
// instante do dia. O dia D vai do primeiro instante a partir do qual o relógio marca D ou depois, sem voltar, até o
// mesmo ponto do dia seguinte: dias consecutivos formam uma partição sem buraco nem sobreposição. Diferente de
// `startOfDayInTimeZone` (lib/datetime), que escolhe a segunda meia-noite e cai no fuso padrão se o fuso for
// inválido; aqui um fuso inválido lança o RangeError do Intl, como antes.

const CIVIL_SCAN_STEP_MS = 15 * 60_000; // menor que qualquer intervalo entre duas transições de um fuso
const CIVIL_SCAN_REACH_MS = 26 * 60 * 60_000; // offsets −12h…+14h e saltos de até um dia (Samoa, 2011)

/** Formatador `YYYY-MM-DD` no fuso; fuso inválido lança RangeError (sem fallback). */
function civilDateFormat(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

/** Primeiro instante (ms) a partir do qual o relógio do fuso marca `ymd` ou depois, para sempre. */
function civilDayStartMs(format: Intl.DateTimeFormat, ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  const wallMidnight = Date.UTC(y!, m! - 1, d!);
  const reached = (t: number) => format.format(new Date(t)) >= ymd; // YYYY-MM-DD ordena como data
  // Desce em passos até o último instante ainda antes de `ymd` (garantido em wallMidnight − 26 h).
  let hi = wallMidnight + CIVIL_SCAN_REACH_MS;
  let lo = hi - CIVIL_SCAN_STEP_MS;
  while (reached(lo)) {
    hi = lo;
    lo -= CIVIL_SCAN_STEP_MS;
  }
  // Entre lo (antes) e hi (já em `ymd`) há uma única virada: busca binária até o ms.
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (reached(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

function nextCivilDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
}

/** Janela [from, to) do dia atual na timezone da clínica, como instantes UTC. */
export function clinicDayBounds(tz: string, now: Date = new Date()): { from: Date; to: Date } {
  const format = civilDateFormat(tz);
  const today = format.format(now);
  return {
    from: new Date(civilDayStartMs(format, today)),
    to: new Date(civilDayStartMs(format, nextCivilDay(today))),
  };
}

/** Janela [1º do mês 00:00, 1º do mês seguinte 00:00) no fuso da clínica (UTC). */
export function clinicMonthBounds(tz: string, now: Date = new Date()): { from: Date; to: Date } {
  const format = civilDateFormat(tz);
  const [y, m] = format.format(now).split('-').map(Number);
  const first = (year: number, month: number) =>
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
  return {
    from: new Date(civilDayStartMs(format, first(y!, m!))),
    to: new Date(civilDayStartMs(format, m === 12 ? first(y! + 1, 1) : first(y!, m! + 1))),
  };
}
