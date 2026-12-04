'use server';

/**
 * Agenda — Server Actions. Cria atendimento em dois modos:
 *   - 'agora'    → encaixe/walk-in (createWalkInAppointment, status 'chegou')
 *   - 'agendar'  → data/hora (createAppointment, status 'agendado')
 *
 * Segurança (defesa em profundidade):
 *   - gate por edit:agenda ANTES de qualquer leitura;
 *   - VALIDA que o paciente pertence à clínica para dar mensagem amigável cedo.
 *     O isolamento real (gap S1) é garantido no CORE do C6 desde R1
 *     (assertPatientInClinic em createAppointmentCore/walk-in), cobrindo TODOS os
 *     chamadores — esta checagem aqui é só UX/early-fail.
 *   - 'agendar' converte a hora local da CLÍNICA → instante UTC server-side
 *     (zonedWallToUtc, DST-correct) — nunca confia no fuso do browser.
 * As permissões finais (requireFreshPermission edit:agenda) e o anti-conflito
 * (EXCLUDE) são reaplicados dentro de createAppointment/createWalkInAppointment.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { processOutboxSoon } from '@/app/api/cron/outbox/process-soon';
import { getFailedJobChargeRef } from '@/contexts/ai-agent/queries';
import { clinicDayBoundsOf } from '@/contexts/financial/logic';
import { changeAppointmentModalityAction } from '@/contexts/health-insurance/config-actions';
import {
  checkSchedulingChoice,
  recordSchedulingCoverage,
  type SchedulingCoverageOutcome,
} from '@/contexts/health-insurance/scheduling-coverage';
import { getPatientSummaryById, listPatients } from '@/contexts/patient/queries';
import { paymentsApiV1 } from '@/contexts/payments';
import {
  cancelRecurringSeries,
  createAppointment,
  createDoctorAbsence,
  createRecurringAppointments,
  createWalkInAppointment,
  recoverAppointment,
} from '@/contexts/scheduling/actions';
import { SCHEDULING_EVENTS } from '@/contexts/scheduling';
import { getProcedure, listAppointments } from '@/contexts/scheduling/queries';
import { wallClockExists, zonedWallToUtc } from '@/contexts/scheduling/slot-resolver';
import { getClinicTimezone } from '@/contexts/tenancy/queries';
import { requestContext } from '@/lib/audit/request-context-from-headers';
import { PERMISSIONS } from '@/lib/auth/permissions';
import { requireCachedPermission, requireClinicId, requireUser } from '@/lib/auth/tenant-context';
import { metrics } from '@/lib/observability/metrics';
import { premiumAccessErrorFrom, premiumDenialMessage } from '@/lib/premium-access';

import { isCalendarYmd } from './range';

export type CriarAtendimentoInput = {
  patientId: string;
  procedureId: string;
  doctorId: string;
  urgencia?: boolean;
  observacoes?: string;
  resourceIds?: string[];
  paymentMethod?: 'pix' | 'cash' | 'credit_card';
  installmentCount?: number;
  /**
   * ADR-072 (P4.4): forma de atendimento "Convênio". Ausente = particular (nada muda).
   * O atendimento nasce como convênio e a cobertura é registrada logo em seguida.
   */
  convenio?: {
    insurerId: string;
    planId: string | null;
    membershipId: string | null;
    guideType: 'consulta' | 'sp_sadt';
  };
} & (
  | { modo: 'agora' }
  | {
      modo: 'agendar';
      date: string;
      time: string;
      recurrence?: { intervalWeeks: number; occurrences: number };
    }
);

export type CriarAtendimentoResult =
  | {
      ok: true;
      id: string;
      modo: 'agora' | 'agendar';
      createdCount: number;
      /** Só no convênio: o que aconteceu com a cobertura (pronta, com pendência ou não registrada). */
      coverage?: SchedulingCoverageOutcome;
    }
  | { ok: false; message: string };

export type AgendaOperationState =
  | { ok: true; message: string }
  | { ok: false; message: string }
  | null;

const ConvenioChoice = z.object({
  insurerId: z.string().uuid(),
  planId: z.string().uuid().nullable(),
  membershipId: z.string().uuid().nullable(),
  guideType: z.enum(['consulta', 'sp_sadt']),
});

function messageFrom(err: unknown): string {
  // Bloqueio comercial (D24) e regras do banco sobre convênio: mensagem para a recepção.
  const premium = premiumAccessErrorFrom(err);
  if (premium) return premiumDenialMessage(premium.feature, premium.reason);
  const cause = (err as { cause?: { code?: string; message?: string } } | null)?.cause;
  if (cause?.code && ['55000', '23514'].includes(cause.code) && cause.message) return cause.message;
  if (err && typeof err === 'object' && 'name' in err) {
    const name = (err as { name?: string }).name;
    if (name === 'AuthError') return 'Sem permissão para criar atendimento.';
    if (name === 'SchedulingConflictError')
      return 'Já existe um atendimento nesse horário para este profissional.';
  }
  if (err instanceof Error) return err.message;
  return 'Erro ao criar atendimento.';
}

const INVALID_DATE_TIME = 'Informe data e hora válidas.';

/** Hora que o fuso da clínica pula na virada do horário de verão, escolhida diretamente. */
const horaInexistente = (quem = 'Esse horário') =>
  `${quem} não existe no fuso da clínica por causa da mudança de horário.`;

/** Data que existe no calendário e hora de 00:00 a 23:59: o conversor aceitaria 31/09 como 01/10. */
function isValidDateTime(date: string, time: string): boolean {
  const t = /^(\d{2}):(\d{2})$/.exec(time.trim());
  return isCalendarYmd(date.trim()) && !!t && Number(t[1]) < 24 && Number(t[2]) < 60;
}

/**
 * Escolha direta (consulta, 1ª ocorrência da série, ausência) → instante UTC. A hora que o fuso
 * pula é recusada aqui; só as ocorrências seguintes da série são deslocadas (recurrence-policy.ts).
 */
async function scheduledAtIso(
  clinicId: string,
  date: string,
  time: string,
  quem?: string,
): Promise<string> {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!d || !t || !isValidDateTime(date, time)) throw new Error(INVALID_DATE_TIME);
  const tz = (await getClinicTimezone(clinicId)) ?? 'America/Sao_Paulo';
  // Interpreta a hora informada como hora de PAREDE da clínica → instante UTC.
  const wall = [+d[1]!, +d[2]!, +d[3]!, +t[1]!, +t[2]!] as const;
  if (!wallClockExists(...wall, tz)) throw new Error(horaInexistente(quem));
  return zonedWallToUtc(...wall, tz).toISOString();
}

function todayYmd(tz: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Anti-duplicidade (guarda de aplicação): a MESMA paciente com a MESMA médica
 * não pode ter dois atendimentos ATIVOS no mesmo dia — bloqueia encaixe e
 * agendamento duplicados. (O EXCLUDE do C6 cobre conflito de horário, não este
 * caso; corrida residual entre requests simultâneos fica para um índice parcial
 * de hardening.)
 */
async function findDuplicadoNoDia(
  clinicId: string,
  input: { patientId: string; doctorId: string },
  ymd: string,
): Promise<boolean> {
  const tz = (await getClinicTimezone(clinicId)) ?? 'America/Sao_Paulo';
  // Dia civil inteiro no fuso da clínica: 23 h ou 25 h na troca de horário, não 24 h fixas.
  const { from, to } = clinicDayBoundsOf(tz, ymd);
  const ativos = await listAppointments(clinicId, {
    from,
    to,
    restrictToDoctorId: input.doctorId,
    status: ['agendado', 'confirmado', 'chegou', 'em_atendimento'],
    limit: 200,
  });
  return ativos.some((a) => a.patientId === input.patientId);
}

export async function criarAtendimento(
  input: CriarAtendimentoInput,
): Promise<CriarAtendimentoResult> {
  try {
    const user = await requireUser();
    await requireCachedPermission(PERMISSIONS.EDIT_AGENDA);
    const clinicId = await requireClinicId();

    if (!input.procedureId) return { ok: false, message: 'Selecione o procedimento.' };
    if (!input.doctorId) return { ok: false, message: 'Selecione o profissional.' };
    // Antes de qualquer leitura ou gravação que use o dia.
    if (input.modo === 'agendar' && !isValidDateTime(input.date, input.time)) {
      return { ok: false, message: INVALID_DATE_TIME };
    }
    // Paciente DEVE pertencer à clínica (getPatientSummaryById é tenant-scoped via RLS).
    const pat = await getPatientSummaryById(clinicId, input.patientId);
    if (!pat) return { ok: false, message: 'Paciente inválido para esta clínica.' };

    const procedure = await getProcedure(clinicId, input.procedureId);
    if (!procedure) return { ok: false, message: 'Procedimento inválido para esta clínica.' };
    if (input.paymentMethod !== undefined || input.installmentCount !== undefined) {
      return { ok: false, message: 'A forma de pagamento é escolhida pelo paciente no Checkout.' };
    }

    // Convênio: confere a escolha ANTES de criar (escolha inválida não cria nada).
    const convenio = input.convenio ? ConvenioChoice.parse(input.convenio) : null;
    if (convenio) {
      const problem = await checkSchedulingChoice(clinicId, input.patientId, convenio);
      if (problem) return { ok: false, message: problem };
    }

    const key = crypto.randomUUID();
    const common = {
      doctorId: input.doctorId,
      patientId: input.patientId,
      procedureId: input.procedureId,
      resourceIds: input.resourceIds ?? [],
      ...(input.urgencia ? { urgencia: true } : {}),
      ...(input.observacoes?.trim() ? { observacoes: input.observacoes.trim() } : {}),
      ...(convenio ? { billingMode: 'convenio' as const } : {}),
    };

    const tz = (await getClinicTimezone(clinicId)) ?? 'America/Sao_Paulo';
    const ymdOf = (at: Date | string) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(at));
    // Cobertura logo depois da criação (o atendimento já nasceu como convênio).
    const coverageFor = async (
      created: ReadonlyArray<{ id: string; scheduledAt: Date | string }>,
    ) =>
      convenio
        ? {
            coverage: await recordSchedulingCoverage({
              clinicId,
              userId: user.userId,
              patientId: input.patientId,
              procedureId: input.procedureId,
              appointments: created.map((a) => ({ id: a.id, date: ymdOf(a.scheduledAt) })),
              choice: convenio,
              requestContext: await requestContext(),
            }),
          }
        : {};
    // Escolha direta de uma hora que o fuso pula na virada do horário de verão: recusa antes de
    // gravar, em vez de mover a consulta. A recorrência segue a própria política nas semanas seguintes.
    if (input.modo === 'agendar') {
      const [y, m, d] = input.date.trim().split('-').map(Number) as [number, number, number];
      const [hh, mm] = input.time.trim().split(':').map(Number) as [number, number];
      if (!wallClockExists(y, m, d, hh, mm, tz)) return { ok: false, message: horaInexistente() };
    }
    const diaAlvo = input.modo === 'agendar' ? input.date.trim() : todayYmd(tz);
    if (await findDuplicadoNoDia(clinicId, input, diaAlvo)) {
      return {
        ok: false,
        message: `${pat.nome} já tem um atendimento ativo com este profissional neste dia.`,
      };
    }

    if (input.modo === 'agendar') {
      const scheduledAt = await scheduledAtIso(clinicId, input.date, input.time);
      if (input.recurrence) {
        const series = await createRecurringAppointments(
          {
            ...common,
            firstScheduledAt: scheduledAt,
            intervalWeeks: input.recurrence.intervalWeeks,
            occurrences: input.recurrence.occurrences,
          },
          key,
        );
        return {
          ok: true,
          id: series.appointments[0]!.id,
          modo: 'agendar',
          createdCount: series.appointments.length,
          ...(await coverageFor(series.appointments)),
        };
      }
      const r = await createAppointment({ ...common, scheduledAt }, key);
      return { ok: true, id: r.id, modo: 'agendar', createdCount: 1, ...(await coverageFor([r])) };
    }
    const r = await createWalkInAppointment(common, key);
    return { ok: true, id: r.id, modo: 'agora', createdCount: 1, ...(await coverageFor([r])) };
  } catch (err) {
    return { ok: false, message: messageFrom(err) };
  }
}

/** Busca de pacientes para o seletor do formulário (nome → {id, nome}). */
export async function buscarPacientes(term: string): Promise<Array<{ id: string; nome: string }>> {
  await requireUser();
  await requireCachedPermission(PERMISSIONS.VIEW_PATIENT);
  const clinicId = await requireClinicId();
  const t = term.trim();
  if (t.length < 2) return [];
  // UX-001 — o seletor de "Novo atendimento" oferecia paciente falecido e só o
  // submit negava. A guarda do core continua (defesa em profundidade).
  const rows = await listPatients(clinicId, { search: t, limit: 10, excludeDeceased: true });
  return rows.map((p) => ({ id: p.id, nome: p.nome }));
}

export async function corrigirAtendimentoAction(
  _previous: AgendaOperationState,
  formData: FormData,
): Promise<AgendaOperationState> {
  const appointmentId = String(formData.get('appointmentId') ?? '');
  const newDoctorId = String(formData.get('newDoctorId') ?? '').trim();
  try {
    await recoverAppointment(
      {
        appointmentId,
        kind: String(formData.get('kind') ?? '') as
          | 'interrupt'
          | 'exceptional_cancel'
          | 'reopen'
          | 'transfer',
        reason: String(formData.get('reason') ?? ''),
        ...(newDoctorId ? { newDoctorId } : {}),
      },
      String(formData.get('idempotencyKey') ?? ''),
    );
    revalidatePath('/agenda');
    return { ok: true, message: 'Correção registrada na trilha do atendimento.' };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
}

/**
 * UX-003 — cancela as ocorrências FUTURAS de uma série recorrente.
 *
 * `cancelRecurringSeries()` já existia no domínio (permissão fresh, motivo
 * obrigatório, transição pela state machine, histórico preservado, idempotente
 * e auditada), mas a busca completa não encontrava página, action, rota ou
 * componente que a invocasse: a série era criada e não podia ser interrompida.
 * Este wrapper é o caller que faltava.
 */
export async function cancelarSerieRecorrenteAction(
  _previous: AgendaOperationState,
  formData: FormData,
): Promise<AgendaOperationState> {
  try {
    // A negativa de sessão/permissão precisa acontecer antes de tocar a entrada.
    // Além de evitar trabalho desnecessário, isso impede que um request sem o
    // payload esperado devolva detalhes internos antes de autenticar o ator.
    await requireUser();
    await requireCachedPermission(PERMISSIONS.EDIT_AGENDA);
    const result = await cancelRecurringSeries(
      String(formData.get('seriesId') ?? ''),
      String(formData.get('reason') ?? ''),
      String(formData.get('idempotencyKey') ?? ''),
    );
    revalidatePath('/agenda');
    return {
      ok: true,
      message:
        result.cancelledAppointments === 0
          ? 'A série foi encerrada. Não havia consultas futuras ativas.'
          : `${result.cancelledAppointments} consulta(s) futura(s) cancelada(s). As anteriores foram preservadas.`,
    };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
}

function localDateTimeToIso(
  clinicId: string,
  value: FormDataEntryValue | null,
  quem: string,
): Promise<string> {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(String(value ?? '').trim());
  if (!match) throw new Error('Informe data e hora válidas.');
  return scheduledAtIso(clinicId, match[1]!, match[2]!, quem);
}

export async function criarAusenciaMedicaAction(
  _previous: AgendaOperationState,
  formData: FormData,
): Promise<AgendaOperationState> {
  try {
    await requireUser();
    await requireCachedPermission(PERMISSIONS.MANAGE_AVAILABILITY);
    const clinicId = await requireClinicId();
    // As duas horas existem no fuso da clínica antes de tocar em qualquer consulta (D1).
    const startsAt = await localDateTimeToIso(
      clinicId,
      formData.get('startsAt'),
      'O início da ausência',
    );
    const endsAt = await localDateTimeToIso(clinicId, formData.get('endsAt'), 'O fim da ausência');
    const replacementDoctorId = String(formData.get('replacementDoctorId') ?? '').trim();
    const result = await createDoctorAbsence(
      {
        doctorId: String(formData.get('doctorId') ?? ''),
        startsAt,
        endsAt,
        reason: String(formData.get('reason') ?? ''),
        strategy: String(formData.get('strategy') ?? '') as 'cancel' | 'transfer',
        ...(replacementDoctorId ? { replacementDoctorId } : {}),
      },
      String(formData.get('idempotencyKey') ?? ''),
    );
    revalidatePath('/agenda');
    revalidatePath('/agenda/ausencias');
    return {
      ok: true,
      message: `${result.affected} atendimento(s) reorganizado(s): ${result.cancelled} cancelado(s) e ${result.transferred} transferido(s).`,
    };
  } catch (error) {
    return { ok: false, message: messageFrom(error) };
  }
}

export type CopiarLinkResult = { ok: true; url: string } | { ok: false; message: string };

const LINK_INDISPONIVEL =
  'Este link não está mais disponível: a cobrança foi paga, cancelada ou expirou.';

/**
 * EC-32 — o link do sinal ou do saldo que a Meta não entregou, para a recepção
 * mandar por outro canal. O WhatsApp do celular da clínica não depende da
 * cobrança da Meta, então ele chega mesmo com a conta pendente (131042).
 *
 *   - gate por edit:agenda ANTES de ler a entrada;
 *   - a entrada é o id do JOB, nunca o da cobrança: só sai o link de um envio
 *     da C14 desta clínica que terminou `failed`;
 *   - quem decide se o link ainda vale é o seam do Payments
 *     (`getPayableCharge`), o mesmo do envio: cobrança paga, cancelada ou
 *     expirada não devolve link;
 *   - o link nunca vai para log, métrica ou evento.
 */
export async function copiarLinkDeCobrancaAction(jobId: string): Promise<CopiarLinkResult> {
  try {
    await requireUser();
    await requireCachedPermission(PERMISSIONS.EDIT_AGENDA);
    const clinicId = await requireClinicId();

    const id = z.string().uuid().safeParse(jobId);
    if (!id.success) return { ok: false, message: LINK_INDISPONIVEL };
    const ref = await getFailedJobChargeRef(clinicId, id.data);
    const charge = ref ? await paymentsApiV1.getPayableCharge(clinicId, ref.chargeId) : null;
    if (!ref || !charge) return { ok: false, message: LINK_INDISPONIVEL };

    metrics.emit('proactive.link.copied', { clinicId, jobId: ref.jobId, type: ref.type });
    return { ok: true, url: charge.invoiceUrl };
  } catch (error) {
    if (error && typeof error === 'object' && (error as { name?: string }).name === 'AuthError') {
      return { ok: false, message: 'Sem permissão para copiar o link.' };
    }
    return { ok: false, message: 'Não foi possível obter o link agora. Tente de novo.' };
  }
}

/**
 * P4.3 — trocar particular ↔ convênio de um atendimento já criado (até a chegada). A regra e
 * as recusas são do Convênios (`changeAppointmentModalityAction`); aqui, depois do commit, o
 * `billing_mode_changed` é processado logo (o Payments anula o link particular aberto quando
 * vira convênio). O cron do outbox continua sendo a garantia.
 */
export async function trocarFormaDeAtendimentoAction(
  input: Parameters<typeof changeAppointmentModalityAction>[0],
): ReturnType<typeof changeAppointmentModalityAction> {
  const out = await changeAppointmentModalityAction(input);
  if (out.ok) {
    processOutboxSoon('agenda.billing_mode', [
      { eventType: SCHEDULING_EVENTS.BILLING_MODE_CHANGED, idempotencyKeys: [out.data.eventKey] },
    ]);
    revalidatePath('/agenda');
  }
  return out;
}
