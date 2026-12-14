'use client';

import { useActionState, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PanelCard } from '@/components/ui/panel-card';
import { Select } from '@/components/ui/select';

import { formatDateTime } from '../_lib/format';
import type {
  getPartnerMfaRecovery,
  partnerMfaRecoveryAction,
  PartnerMfaRecoveryState,
  RecoveryView,
} from '../actions/partner-mfa-recovery';

const statusText = {
  aberto: 'Aguardando conferência da identidade',
  verificado: 'Aguardando aprovação de outro administrador',
  aprovado: 'Aprovado. A recuperação ainda não foi executada.',
  executando: 'Recuperação em andamento. Confira o pedido antes de retomar.',
  executado: 'Recuperação concluída. O parceiro precisa configurar um novo autenticador.',
  recusado: 'Pedido recusado.',
  expirado: 'Pedido expirado.',
} satisfies Record<RecoveryView['status'], string>;

const labels = {
  verificar: 'Registrar verificação',
  aprovar: 'Aprovar recuperação',
  recusar: 'Recusar pedido',
  executar: 'Remover fator e encerrar sessões',
  retomar: 'Retomar o mesmo pedido',
};
const errors = {
  INVALIDO: 'Confira os dados e use um código novo do seu autenticador.',
  NEGADO: 'Você não pode realizar esta etapa.',
  EXPIRADO: 'O prazo deste pedido terminou.',
  INDISPONIVEL:
    'Não foi possível confirmar o resultado. Consulte o pedido antes de repetir a operação.',
};

type Props = {
  readAction: typeof getPartnerMfaRecovery;
  updateAction: typeof partnerMfaRecoveryAction;
};

const initial: PartnerMfaRecoveryState = { outcome: 'inicial' };
const unavailable: PartnerMfaRecoveryState = { outcome: 'erro', code: 'INDISPONIVEL' };

function StepUp() {
  return (
    <label className="grid gap-1 text-sm">
      Código do seu autenticador
      <Input
        name="stepUpCode"
        type="password"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        className="max-w-48 tabular-nums"
      />
      <span className="text-xs text-fg-muted">Use um código novo de 6 dígitos a cada etapa.</span>
    </label>
  );
}

export function PartnerRecoveryForm({ readAction, updateAction }: Props) {
  const [lookupId, setLookupId] = useState('');
  const [retryPartner, setRetryPartner] = useState('');
  async function read(id: string) {
    setLookupId(id);
    try {
      return await readAction(id);
    } catch {
      return unavailable;
    }
  }

  const [state, submit, pending] = useActionState(
    async (previous: PartnerMfaRecoveryState, data: FormData): Promise<PartnerMfaRecoveryState> => {
      const operation = data.get('operation');
      const id = data.get('requestId');
      setRetryPartner('');
      if (operation === 'novo') {
        setLookupId('');
        return initial;
      }
      if (operation === 'consultar' && typeof id === 'string') return read(id.trim());
      let result: PartnerMfaRecoveryState;
      try {
        result = await updateAction(previous, data);
      } catch {
        result = unavailable;
      }
      if (operation === 'abrir') setLookupId('');
      if (result.outcome === 'erro' && result.code === 'INDISPONIVEL') {
        if (typeof id === 'string') return read(id);
        const partner = data.get('partnerUserId');
        if (operation === 'abrir' && typeof partner === 'string') setRetryPartner(partner);
      }
      if ('request' in result) setLookupId(result.request.requestId);
      return result;
    },
    initial,
  );
  const request = 'request' in state ? state.request : null;
  const actions = request?.allowed ?? [];
  const separateRefusal = actions.includes('verificar') && actions.includes('recusar');
  const terminal = request && ['executado', 'expirado', 'recusado'].includes(request.status);

  return (
    <div className="grid max-w-3xl gap-5" aria-busy={pending}>
      <PanelCard title="Consultar pedido" headingLevel={2}>
        <form action={submit} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="operation" value="consultar" />
          <label className="grid min-w-0 flex-1 gap-1 text-sm">
            Identificador do pedido
            <Input
              name="requestId"
              value={lookupId}
              onChange={(event) => setLookupId(event.currentTarget.value)}
              required
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            Consultar
          </Button>
        </form>
      </PanelCard>
      {state.outcome === 'erro' && (
        <Alert variant="danger">
          {retryPartner
            ? 'A abertura ficou sem confirmação. Use a mesma conta de suporte e um código novo. Se o pedido ainda estiver aberto para este parceiro e autenticador, você receberá o mesmo número e prazo.'
            : errors[state.code]}
        </Alert>
      )}
      {request ? (
        <PanelCard title="Situação do pedido" headingLevel={2}>
          <div className="grid gap-3">
            <p role="status" className="text-pretty font-medium">
              {statusText[request.status]}
            </p>
            <code className="break-all text-sm">{request.requestId}</code>
            {request.status === 'verificado' && !actions.includes('aprovar') && (
              <p className="text-sm text-fg-muted">
                Informe o número do pedido ao segundo administrador pelo canal interno de suporte.
              </p>
            )}
            {request.status === 'recusado' && (
              <p className="text-sm text-fg-muted">
                Se a identidade não puder ser confirmada, oriente o parceiro a criar outra conta com
                um novo e-mail. Cada clínica deve revogar o vínculo antigo e convidar a nova conta.
              </p>
            )}
            {terminal && (
              <form action={submit}>
                <input type="hidden" name="operation" value="novo" />
                <Button type="submit" variant="secondary" disabled={pending}>
                  Iniciar outro pedido
                </Button>
              </form>
            )}
            {!terminal && request.expiresAt && (
              <p className="text-sm text-fg-muted">
                Válido até {formatDateTime(request.expiresAt)}.
              </p>
            )}
            {!terminal && actions.length > 0 && (
              <form key={request.requestId + request.status} action={submit} className="grid gap-4">
                <input type="hidden" name="requestId" value={request.requestId} />
                {actions.includes('verificar') && (
                  <>
                    <label className="grid gap-1 text-sm">
                      Método de verificação
                      <Select name="method" required defaultValue="">
                        <option value="" disabled>
                          Selecione o método utilizado
                        </option>
                        <option value="video">Videochamada</option>
                        <option value="presencial">Presencial</option>
                      </Select>
                    </label>
                    <label className="grid gap-1 text-sm">
                      A identidade foi confirmada?
                      <Select name="verified" required defaultValue="">
                        <option value="" disabled>
                          Selecione o resultado
                        </option>
                        <option value="sim">Sim</option>
                        <option value="nao">Não</option>
                      </Select>
                    </label>
                  </>
                )}
                {actions.includes('executar') && (
                  <Alert variant="warning">
                    O parceiro vai sair de todas as sessões e precisará configurar outro
                    autenticador.
                  </Alert>
                )}
                <StepUp />
                <div className="flex flex-wrap gap-3">
                  {actions
                    .filter((op) => !(separateRefusal && op === 'recusar'))
                    .map((op) => (
                      <Button
                        key={op}
                        type="submit"
                        name="operation"
                        value={op}
                        disabled={pending}
                        variant={op === 'recusar' || op === 'executar' ? 'danger' : 'primary'}
                      >
                        {labels[op]}
                      </Button>
                    ))}
                </div>
              </form>
            )}
            {!terminal && separateRefusal && (
              <details>
                <summary className="cursor-pointer text-sm font-medium">
                  Recusar sem verificar a identidade
                </summary>
                <form action={submit} className="mt-3 grid gap-3">
                  <input type="hidden" name="requestId" value={request.requestId} />
                  <input type="hidden" name="operation" value="recusar" />
                  <StepUp />
                  <Button
                    type="submit"
                    className="justify-self-start"
                    disabled={pending}
                    variant="danger"
                  >
                    Recusar pedido
                  </Button>
                </form>
              </details>
            )}
          </div>
        </PanelCard>
      ) : state.outcome !== 'erro' || !lookupId ? (
        <PanelCard
          title="Abrir pedido"
          headingLevel={2}
          description="Apenas para parceiros. Outro administrador deverá aprovar a recuperação."
        >
          <form key={retryPartner} action={submit} className="grid gap-4">
            <input type="hidden" name="operation" value="abrir" />
            <label className="grid gap-1 text-sm">
              Identificador da conta do parceiro
              <Input
                name="partnerUserId"
                defaultValue={retryPartner}
                readOnly={Boolean(retryPartner)}
                required
                spellCheck={false}
                autoComplete="off"
              />
            </label>
            <StepUp />
            <Button type="submit" className="justify-self-start" disabled={pending}>
              {retryPartner ? 'Repetir abertura' : 'Abrir pedido'}
            </Button>
          </form>
        </PanelCard>
      ) : null}
    </div>
  );
}
