'use client';

import { useActionState, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';

import {
  setConveniosAvailabilityAction,
  type ConveniosAvailabilityFormState,
} from '../actions/convenios-availability';

const INITIAL: ConveniosAvailabilityFormState = { error: null };

/**
 * P1.13/P15.8: disponibilidade comercial de Convênios. Desligada por padrão. Ligar não liga clínica nenhuma: cada
 * clínica depende do próprio interruptor (Clínicas › clínica › Convênios) e da assinatura que inclua Convênios. Toda
 * mudança pede motivo e o código do autenticador (TOTP).
 */
export function ConveniosAvailabilityForm({ available }: { available: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(setConveniosAvailabilityAction, INITIAL);
  const on = state.done === 'enabled' ? true : state.done === 'disabled' ? false : available;
  const target = !on;

  return (
    <div data-convenios-availability className="flex flex-col items-end gap-2">
      <Badge tone={on ? 'green' : 'gray'}>{on ? 'Disponível' : 'Indisponível'}</Badge>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={buttonVariants({ variant: target ? 'primary' : 'secondary', size: 'sm' })}
        >
          {target ? 'Tornar disponível' : 'Tornar indisponível'}
        </button>
      ) : (
        <form action={formAction} className="flex w-full max-w-sm flex-col gap-2">
          <input type="hidden" name="available" value={String(target)} />
          <label className="text-sm">
            Motivo (fica na trilha da plataforma)
            <textarea
              name="reason"
              required
              minLength={5}
              maxLength={300}
              className="input mt-1 w-full"
              rows={2}
            />
          </label>
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="Código do autenticador"
            aria-label="Código do autenticador (TOTP)"
            className="input w-44"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className={buttonVariants({ variant: 'primary', size: 'sm' })}
            >
              {pending ? 'Verificando…' : target ? 'Confirmar disponibilidade' : 'Confirmar indisponibilidade'}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      {state.error ? <span className="text-sm text-danger-600">{state.error}</span> : null}
      {state.done === 'unchanged' ? (
        <span className="text-sm text-fg-subtle">Já estava assim: nada foi alterado.</span>
      ) : null}
      {state.done === 'disabled' && (state.clinicsEnabled ?? 0) > 0 ? (
        <span className="text-sm text-fg-subtle">
          {state.clinicsEnabled} clínica(s) seguem com Convênios ligado. Para conter, desligue cada uma em Clínicas.
        </span>
      ) : null}
    </div>
  );
}
