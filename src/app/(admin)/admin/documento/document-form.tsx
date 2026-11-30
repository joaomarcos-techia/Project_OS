'use client';

import { useActionState } from 'react';

import { buttonVariants } from '@/components/ui/button';

import {
  registerPlatformDocumentAction,
  type PlatformDocumentFormState,
} from '../actions/platform-document';

const INITIAL: PlatformDocumentFormState = { error: null };

/** S6-A: CPF do suporte da plataforma. O campo nunca é pré-preenchido; depois de salvo, só a máscara aparece. */
export function PlatformDocumentForm({ masked }: { masked: string | null }) {
  const [state, formAction, pending] = useActionState(registerPlatformDocumentAction, INITIAL);
  const current = state.masked ?? masked;
  return (
    <div className="flex flex-col gap-3" data-platform-document>
      <p className="text-sm">
        Documento registrado: <strong>{current ?? 'nenhum'}</strong>
      </p>
      <form action={formAction} className="flex flex-col gap-2">
        <label className="text-sm">
          {current ? 'Substituir o CPF' : 'CPF'}
          <input
            name="cpf"
            required
            inputMode="numeric"
            autoComplete="off"
            minLength={11}
            maxLength={14}
            placeholder="000.000.000-00"
            className="input mt-1 w-full"
          />
        </label>
        {state.error ? (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        ) : null}
        <button type="submit" disabled={pending} className={buttonVariants({ size: 'sm' })}>
          {pending ? 'Aguarde…' : 'Salvar'}
        </button>
      </form>
    </div>
  );
}
