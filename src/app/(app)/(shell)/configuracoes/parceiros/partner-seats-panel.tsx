'use client';

import { useState, useTransition } from 'react';

import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { OptionCardGroup } from '@/components/ui/option-card-group';
import { toast } from '@/components/ui/use-toast';
import { uuidv4 } from '@/lib/ui/uuid';

import {
  changePartnerSeatAction,
  invitePartnerAction,
  replacePartnerAction,
  resendPartnerInviteAction,
  type PartnerActionResult,
} from './actions';
import { accessSince, PartnerSeats, type PartnerSeat, type SeatAction } from './partner-seats';

const DIALOG: Record<
  SeatAction,
  { title: string; description: string; confirm: string; danger: boolean; done: string }
> = {
  convidar: {
    title: 'Convidar',
    description: 'O convite reserva a vaga por 7 dias.',
    confirm: 'Convidar',
    danger: false,
    done: 'Convite registrado.',
  },
  substituir: {
    title: 'Substituir este acesso?',
    description: 'Confira o que muda antes de confirmar.',
    confirm: 'Substituir',
    danger: true,
    done: 'Acesso substituído.',
  },
  reenviar: {
    title: 'Reenviar o convite?',
    description:
      'Um novo link vai para o mesmo e-mail e o anterior deixa de valer. O prazo não muda.',
    confirm: 'Reenviar',
    danger: false,
    done: 'Convite reenviado.',
  },
  cancelar: {
    title: 'Cancelar o convite?',
    description: 'A vaga volta a ficar disponível.',
    confirm: 'Cancelar convite',
    danger: true,
    done: 'Convite cancelado.',
  },
  suspender: {
    title: 'Suspender o acesso?',
    description: 'O acesso para agora e a vaga continua ocupada até você reativar ou revogar.',
    confirm: 'Suspender',
    danger: true,
    done: 'Acesso suspenso.',
  },
  reativar: {
    title: 'Reativar o acesso?',
    description: 'O parceiro volta a acessar a clínica.',
    confirm: 'Reativar',
    danger: false,
    done: 'Acesso reativado.',
  },
  revogar: {
    title: 'Revogar o acesso?',
    description: 'O acesso termina agora. Para voltar, é preciso um novo convite.',
    confirm: 'Revogar',
    danger: true,
    done: 'Acesso revogado.',
  },
};

type History = 'mes_atual' | 'doze_meses' | 'tudo';

/** DJ-21: o padrão é o mês atual mais os 12 anteriores. */
const HISTORY: Array<{ value: History; label: string }> = [
  { value: 'mes_atual', label: 'Só a partir do mês atual' },
  { value: 'doze_meses', label: 'Mês atual e os 12 meses anteriores' },
  { value: 'tudo', label: 'Todo o histórico' },
];

type Intent = { action: SeatAction; seat: PartnerSeat; idempotencyKey: string };

export function PartnerSeatsPanel({
  seats,
  canManage,
  invitesOpen,
  timeZone,
}: {
  seats: readonly PartnerSeat[];
  canManage: boolean;
  invitesOpen: boolean;
  timeZone: string;
}) {
  const [intent, setIntent] = useState<Intent | null>(null);
  const [email, setEmail] = useState('');
  const [history, setHistory] = useState<History>('doze_meses');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const asksEmail = intent?.action === 'convidar' || intent?.action === 'substituir';

  // A chave nasce com a intenção: repetir a confirmação depois de uma falha não repete o efeito.
  function open(action: SeatAction, seat: PartnerSeat) {
    setEmail('');
    setHistory('doze_meses');
    setError(null);
    setIntent({ action, seat, idempotencyKey: uuidv4() });
  }

  function send({ action, seat, idempotencyKey }: Intent): Promise<PartnerActionResult> {
    if (action === 'convidar') {
      return invitePartnerAction({ kind: seat.kind, email, history, idempotencyKey });
    }
    const linkId = seat.link_id ?? '';
    if (action === 'substituir') {
      const version = seat.versao ?? 0;
      return replacePartnerAction({ linkId, email, history, version, idempotencyKey });
    }
    if (action === 'reenviar') return resendPartnerInviteAction({ linkId, idempotencyKey });
    return changePartnerSeatAction({ linkId, change: action, idempotencyKey });
  }

  function confirm() {
    if (!intent) return;
    startTransition(async () => {
      try {
        const result = await send(intent);
        if ('error' in result) {
          setError(result.error);
          return;
        }
        toast.success(DIALOG[intent.action].done);
        setIntent(null);
      } catch {
        setError('Não foi possível concluir a ação. Tente novamente.');
      }
    });
  }

  const dialog = intent ? DIALOG[intent.action] : null;

  return (
    <>
      <PartnerSeats
        seats={seats}
        canManage={canManage}
        invitesOpen={invitesOpen}
        timeZone={timeZone}
        pending={pending}
        onAction={open}
      />
      {intent && dialog ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next && !pending) setIntent(null);
          }}
          title={
            intent.action === 'convidar'
              ? `Convidar ${intent.seat.kind === 'contabil' ? 'o contador' : 'a agência'}`
              : dialog.title
          }
          description={dialog.description}
          confirmLabel={dialog.confirm}
          cancelLabel="Voltar"
          tone={dialog.danger ? 'danger' : 'primary'}
          loading={pending}
          onConfirm={confirm}
        >
          {intent.action === 'substituir' ? (
            <ul className="mb-3 list-disc pl-5 text-(length:--fs-sm) text-fg-muted">
              <li>
                <span className="break-all">{intent.seat.convidado_email}</span> perde o acesso
                agora.
                {intent.seat.acesso_desde
                  ? ` Hoje: ${accessSince(intent.seat.acesso_desde).toLowerCase()}.`
                  : ''}
              </li>
              <li>Quem entrar vê o histórico no período escolhido abaixo.</li>
              <li>
                Não há solicitações nem tarefas em aberto para transferir: essas ferramentas ainda
                não estão disponíveis.
              </li>
              <li>O que já foi baixado não volta.</li>
            </ul>
          ) : null}
          {asksEmail ? (
            <Field label="E-mail" htmlFor="partner-email" required>
              <Input
                id="partner-email"
                type="email"
                autoComplete="off"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                // Enter confirma em vez de recarregar a página pelo form do diálogo.
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    confirm();
                  }
                }}
              />
            </Field>
          ) : null}
          {asksEmail ? (
            <div className="mt-3 flex flex-col gap-1.5">
              <span className="text-(length:--fs-sm) font-medium">Informações a partir de</span>
              <OptionCardGroup
                name="partner-history"
                aria-label="Informações a partir de"
                value={history}
                onValueChange={setHistory}
                options={HISTORY}
                disabled={pending}
              />
            </div>
          ) : null}
          {error ? <Alert variant="warning">{error}</Alert> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
