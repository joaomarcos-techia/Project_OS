'use client';

import { useActionState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PanelCard } from '@/components/ui/panel-card';

import type { partnerBlockAction } from '../actions/partner-block';

const feedback = {
  denied: 'Não é possível bloquear esta conta.',
  invalid: 'Confira o identificador do parceiro e informe o motivo.',
  unavailable: 'Não foi possível confirmar o bloqueio. Confira a conta antes de tentar novamente.',
  pending:
    'Acessos revogados. O bloqueio da conta está pendente. Repita a operação com o mesmo identificador.',
  blocked: 'Conta bloqueada e acessos revogados.',
};

export function PartnerBlockForm({ action }: { action: typeof partnerBlockAction }) {
  const [state, submit, pending] = useActionState(action, 'initial');
  return (
    <PanelCard title="Bloquear conta de parceiro" headingLevel={2}>
      <form action={submit} className="grid gap-4">
        <p className="text-sm">
          O bloqueio encerra o acesso a todas as clínicas. Desbloquear a conta depois não restaura
          os vínculos.
        </p>
        <label className="grid gap-1 text-sm">
          Identificador da conta parceira
          <Input name="partnerId" autoComplete="off" maxLength={36} required />
        </label>
        <label className="grid gap-1 text-sm">
          Motivo do bloqueio
          <Input name="reason" autoComplete="off" maxLength={200} required />
        </label>
        <Button type="submit" className="justify-self-start" disabled={pending}>
          Bloquear parceiro
        </Button>
        {state !== 'initial' && !pending && (
          <div role="status">
            <Alert variant={state === 'blocked' ? 'success' : 'warning'}>{feedback[state]}</Alert>
          </div>
        )}
      </form>
    </PanelCard>
  );
}
