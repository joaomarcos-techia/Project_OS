'use client';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

/**
 * Vagas de parceiro (ordem complementar, §5): 1 contador e 1 agência por clínica paga.
 *
 * Só a tela. Os nomes de `PartnerSeat` seguem o retorno de `parceiro_vagas(clinic)` do contrato do
 * Orion (ORI-PARCEIROS-VAGAS, §3): quem ocupa a vaga, o prazo e a elegibilidade são decididos pelo
 * banco (migration 0177).
 */
export type PartnerKind = 'contabil' | 'marketing';

export type SeatState =
  | 'disponivel'
  | 'convite_pendente'
  | 'ativo'
  | 'suspenso'
  | 'revogado'
  | 'convite_expirado';

export type PartnerSeat = {
  kind: PartnerKind;
  estado: SeatState;
  link_id: string | null;
  convidado_email: string | null;
  convite_expira_em: string | null;
  elegivel: boolean;
  acesso_desde: string | null;
  versao: number | null;
};

export type SeatAction =
  | 'convidar'
  | 'reenviar'
  | 'cancelar'
  | 'suspender'
  | 'reativar'
  | 'substituir'
  | 'revogar';

const TITLE: Record<PartnerKind, string> = {
  contabil: 'Contador — 1 acesso gratuito',
  marketing: 'Agência de marketing — 1 acesso gratuito',
};

const STATE: Record<
  SeatState,
  { label: string; tone: 'gray' | 'blue' | 'amber' | 'green' | 'red'; actions: SeatAction[] }
> = {
  disponivel: { label: 'Disponível', tone: 'gray', actions: ['convidar'] },
  convite_pendente: { label: 'Convite pendente', tone: 'blue', actions: ['reenviar', 'cancelar'] },
  ativo: { label: 'Ativa', tone: 'green', actions: ['substituir', 'suspender', 'revogar'] },
  suspenso: { label: 'Suspensa', tone: 'amber', actions: ['reativar', 'substituir', 'revogar'] },
  revogado: { label: 'Revogada', tone: 'red', actions: ['convidar'] },
  convite_expirado: { label: 'Convite expirado', tone: 'gray', actions: ['convidar'] },
};

const ACTION_LABEL: Record<SeatAction, string> = {
  convidar: 'Convidar',
  reenviar: 'Reenviar convite',
  cancelar: 'Cancelar convite',
  suspender: 'Suspender',
  reativar: 'Reativar',
  substituir: 'Substituir',
  revogar: 'Revogar',
};

/** Clínica não elegível: o vínculo continua registrado, mas o parceiro não acessa. */
const BLOCKED = { label: 'Acesso bloqueado', tone: 'amber' } as const;

/** Sem assinatura elegível não se convida, reenvia nem reativa; retirar acesso continua possível. */
const NEEDS_ELIGIBILITY: SeatAction[] = ['convidar', 'reenviar', 'reativar', 'substituir'];

/** `acesso_desde` é uma data civil (sem fuso): formata direto do texto. */
export function accessSince(value: string): string {
  if (value <= '1900-01-01') return 'Acesso a todo o histórico';
  const [year, month, dayOfMonth] = value.split('-');
  return `Acesso às informações desde ${dayOfMonth}/${month}/${year}`;
}

export function seatActions(
  seat: PartnerSeat,
  canManage: boolean,
  invitesOpen: boolean,
): SeatAction[] {
  if (!canManage) return [];
  // Interruptor da plataforma desligado ou sem assinatura: só se retira acesso.
  return STATE[seat.estado].actions.filter(
    (action) => (seat.elegivel && invitesOpen) || !NEEDS_ELIGIBILITY.includes(action),
  );
}

export function PartnerSeats({
  seats,
  canManage,
  invitesOpen,
  timeZone,
  pending = false,
  onAction,
}: {
  seats: readonly PartnerSeat[];
  canManage: boolean;
  invitesOpen: boolean;
  timeZone: string;
  pending?: boolean;
  onAction: (action: SeatAction, seat: PartnerSeat) => void;
}) {
  const day = (value: string) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone }).format(new Date(value));

  return (
    <section aria-label="Acessos de parceiros" className="flex flex-col gap-3">
      {invitesOpen ? null : (
        <Alert variant="info">Os convites de contador e agência ainda não estão disponíveis.</Alert>
      )}
      {seats.some((seat) => !seat.elegivel) ? (
        <Alert variant="info">
          Sem assinatura ativa, os parceiros ficam sem acesso e não é possível convidar nem
          reativar.
        </Alert>
      ) : null}
      <ul className="flex flex-col gap-3">
        {seats.map((seat) => {
          const state = seat.estado === 'ativo' && !seat.elegivel ? BLOCKED : STATE[seat.estado];
          const actions = seatActions(seat, canManage, invitesOpen);
          // Vaga livre não mostra quem passou por ela: o histórico fica na auditoria.
          const occupied = ['convite_pendente', 'ativo', 'suspenso'].includes(seat.estado);
          return (
            <li key={seat.kind}>
              <Card>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="text-(length:--fs-sm) font-semibold">{TITLE[seat.kind]}</h3>
                    <Badge tone={state.tone}>{state.label}</Badge>
                  </div>
                  {occupied && seat.convidado_email ? (
                    <p className="text-(length:--fs-sm) break-all text-fg-muted">
                      {seat.convidado_email}
                    </p>
                  ) : null}
                  {occupied && seat.acesso_desde ? (
                    <p className="text-(length:--fs-xs) text-fg-muted">
                      {accessSince(seat.acesso_desde)}.
                    </p>
                  ) : null}
                  {seat.estado === 'convite_pendente' && seat.convite_expira_em ? (
                    <p className="text-(length:--fs-xs) text-fg-muted">
                      O convite vale até {day(seat.convite_expira_em)}.
                    </p>
                  ) : null}
                  {actions.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {actions.map((action) => (
                        <Button
                          key={action}
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pending}
                          aria-label={`${ACTION_LABEL[action]}: ${TITLE[seat.kind]}`}
                          onClick={() => onAction(action, seat)}
                        >
                          {ACTION_LABEL[action]}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
