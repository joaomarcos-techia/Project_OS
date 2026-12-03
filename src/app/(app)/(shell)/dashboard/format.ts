/** No fuso da clínica: o servidor roda em UTC e a recepção lê o relógio dela. */
export function hora(iso: string, tz: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    timeZone: tz,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function duracao(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const resto = minutos % 60;
  const horas = `${Math.floor(minutos / 60)} h`;
  return resto === 0 ? horas : `${horas} ${resto} min`;
}

/**
 * O fato de tempo que muda a ação: há quanto está na sala, ou há quanto o horário
 * passou sem chegada registrada. Só o fato — o produto não define espera aceitável.
 */
export function situacao(
  consulta: { status: string; horario: string; esperaMin: number | null },
  agora: Date,
): string | null {
  if (consulta.status === 'chegou') {
    if (consulta.esperaMin === null) return null;
    return consulta.esperaMin === 0
      ? 'Acabou de chegar'
      : `Na sala há ${duracao(consulta.esperaMin)}`;
  }
  if (consulta.status !== 'agendado' && consulta.status !== 'confirmado') return null;
  const atraso = Math.floor((agora.getTime() - new Date(consulta.horario).getTime()) / 60_000);
  return atraso > 0 ? `Horário passou há ${duracao(atraso)}` : null;
}

/** "1 cobrança" / "3 cobranças" — o número sempre acompanha a palavra certa. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
