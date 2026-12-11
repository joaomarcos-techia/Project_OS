'use client';

import { useState, useTransition } from 'react';

import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';
import { uuidv4 } from '@/lib/ui/uuid';

import {
  changePartnerSeatAction,
  invitePartnerAction,
  replacePartnerAction,
  type PartnerActionResult,
} from './actions';
import { PartnerSeats, type PartnerSeat, type SeatAction } from './partner-seats';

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
    description:
      'Quem ocupa a vaga perde o acesso agora, e um novo convite é registrado para o outro e-mail.',
    confirm: 'Substituir',
    danger: true,
    done: 'Acesso substituído.',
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
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const asksEmail = intent?.action === 'convidar' || intent?.action === 'substituir';

  // A chave nasce com a intenção: repetir a confirmação depois de uma falha não repete o efeito.
  function open(action: SeatAction, seat: PartnerSeat) {
    setEmail('');
    setError(null);
    setIntent({ action, seat, idempotencyKey: uuidv4() });
  }

  function send({ action, seat, idempotencyKey }: Intent): Promise<PartnerActionResult> {
    if (action === 'convidar') {
      return invitePartnerAction({ kind: seat.kind, email, idempotencyKey });
    }
    const linkId = seat.link_id ?? '';
    if (action === 'substituir') return replacePartnerAction({ linkId, email, idempotencyKey });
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
          {error ? <Alert variant="warning">{error}</Alert> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
