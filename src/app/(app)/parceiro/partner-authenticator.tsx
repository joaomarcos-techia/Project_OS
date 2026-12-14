'use client';

import { useActionState } from 'react';

import { loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { MFAEnrollResult } from '@/lib/auth/mfa';

import { partnerAuthenticatorAction } from './authenticator-actions';

type State = { enrollment: MFAEnrollResult | null; error: string | null };

export function PartnerAuthenticator() {
  // O QR permanece só na tela. A confirmação envia apenas o ID e o código.
  const [{ enrollment, error }, submit, pending] = useActionState(
    async (previous: State, form: FormData): Promise<State> => {
      const reply = await partnerAuthenticatorAction(form);
      if ('enrollment' in reply) return { enrollment: reply.enrollment, error: null };
      return { enrollment: reply.retryCode ? previous.enrollment : null, error: reply.error };
    },
    { enrollment: null, error: null },
  );

  return (
    <form action={submit} className={loginFrame.form}>
      <input type="hidden" name="operation" value={enrollment ? 'confirm' : 'start'} />
      {enrollment ? (
        <>
          <input type="hidden" name="factorId" value={enrollment.factorId} />
          <p>Leia o QR no aplicativo ou digite a chave abaixo.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- QR local do Auth em data URL */}
          <img
            src={enrollment.qrCodeSvg}
            alt="QR do autenticador"
            className="mx-auto size-44 rounded-(--r-md) bg-white p-2"
          />
          <p className="text-center font-mono text-(length:--fs-caption) break-all select-all">
            {enrollment.secret}
          </p>
          <div className={loginFrame.field}>
            <Label htmlFor="partner-totp">Código de 6 dígitos</Label>
            <Input
              id="partner-totp"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              disabled={pending}
              className={loginFrame.code}
            />
          </div>
        </>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <Button type="submit" loading={pending} className="w-full">
        {enrollment ? 'Confirmar' : 'Cadastrar autenticador'}
      </Button>
    </form>
  );
}
