import type { AppointmentSummary } from '@/contexts/scheduling/types';

/**
 * Quem está olhando o painel, do ponto de vista do Consultório (ADR-032/033):
 * quem atende vê só a própria fila; a recepção vê a de todos; quem não abre o
 * Consultório não recebe sugestão de paciente, porque não teria onde agir.
 */
export type DashboardViewer =
  | { kind: 'professional'; userId: string }
  | { kind: 'reception' }
  | { kind: 'none' };

export type NextActionKind = 'continuar' | 'chamar' | 'receber';

type Appointment = Pick<AppointmentSummary, 'id' | 'doctorId' | 'status'>;

/** A consulta aparece no Consultório de quem está olhando? */
export function isInViewerConsultorio(
  viewer: DashboardViewer,
  appointment: Pick<Appointment, 'doctorId'>,
): boolean {
  if (viewer.kind === 'none') return false;
  return viewer.kind === 'reception' || appointment.doctorId === viewer.userId;
}

/**
 * A próxima ação com paciente. Só aponta; quem muda o estado é a tela de destino
 * ou a action de sempre, com a autorização delas.
 *
 * Quem atende: terminar o atendimento aberto, chamar o primeiro da própria fila,
 * esperar a próxima chegada.
 * Recepção: encaminhar o primeiro da fila cujo profissional está livre; com todos
 * ocupados, a próxima chegada. Chamar alguém para uma sala ocupada não é ação.
 *
 * `appointments` vem em ordem de horário. `queueOrder` é a ordem do Consultório
 * (urgência, depois chegada); quem não tem entrada nela fica no fim, como lá.
 * `null` é ordem que não carregou: com gente para chamar, não se aponta ninguém.
 */
export function pickNextAction<T extends Appointment>(
  appointments: readonly T[],
  viewer: DashboardViewer,
  queueOrder: readonly string[] | null,
): { kind: NextActionKind; appointment: T } | null {
  const visible = appointments.filter((a) => isInViewerConsultorio(viewer, a));
  const inService = visible.filter((a) => a.status === 'em_atendimento');
  if (viewer.kind === 'professional' && inService[0]) {
    return { kind: 'continuar', appointment: inService[0] };
  }

  const position = new Map(queueOrder?.map((id, index) => [id, index]));
  const rank = (a: T) => position.get(a.id) ?? Number.MAX_SAFE_INTEGER;
  const busyDoctors = new Set(inService.map((a) => a.doctorId));
  const next = visible
    .filter((a) => a.status === 'chegou' && !busyDoctors.has(a.doctorId))
    .sort((left, right) => rank(left) - rank(right))[0];
  if (next) return queueOrder ? { kind: 'chamar', appointment: next } : null;

  const arrival = visible.find((a) => a.status === 'agendado' || a.status === 'confirmado');
  return arrival ? { kind: 'receber', appointment: arrival } : null;
}
