'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type {
  PartnerAcceptResult,
  PartnerInviteState,
} from '@/contexts/identity/internal/partner-accept';
import { isPartnerInviteToken, PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';

import {
  acceptPartnerInviteAction,
  confirmPartnerCodeAction,
  enrollPartnerMfaAction,
  leavePartnerSessionAction,
  readPartnerInviteAction,
  sendPartnerCodeAction,
  setPartnerPasswordAction,
  verifyPartnerMfaAction,
} from './actions';

const STORAGE_KEY = 'qoro.partner.invite';
const UNEXPECTED = 'Não foi possível concluir agora. Verifique a conexão e tente de novo.';

/**
 * O token chega no fragmento do link. Sai da barra de endereço na hora e fica só nesta aba, para a
 * pessoa poder recarregar ou voltar do login.
 */
function takeToken(): string | null {
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('t');
  if (window.location.hash) {
    const path = window.location.pathname;
    window.history.replaceState(null, '', path);
    // Na montagem, o roteador do Next ainda pode guardar a URL anterior à limpeza.
    queueMicrotask(() => {
      const { pathname, search, hash } = window.location;
      if (pathname === path && !search && !hash) window.history.replaceState(null, '', path);
    });
  }
  if (isPartnerInviteToken(fromHash)) {
    window.sessionStorage.setItem(STORAGE_KEY, fromHash);
    return fromHash;
  }
  const stored = window.sessionStorage.getItem(STORAGE_KEY);
  return isPartnerInviteToken(stored) ? stored : null;
}

const CLOSED: Partial<Record<PartnerInviteState['step'], [string, string]>> = {
  closed: ['Convites indisponíveis', 'Os convites de contador e agência ainda não estão abertos.'],
  invalid: [
    'Convite inválido ou expirado',
    'Se você já aceitou, entre pelo login. Se não, peça um novo convite à clínica.',
  ],
  unavailable: [
    'A clínica não pode receber este acesso agora',
    'Fale com a clínica que enviou o convite e tente de novo depois.',
  ],
  staff: [
    'Use outro e-mail',
    'Este e-mail já é usado por uma equipe no Qoro. Peça à clínica um convite para outro endereço.',
  ],
};

export function PartnerAccept() {
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<PartnerInviteState | 'loading' | 'no_token' | 'failed'>(
    'loading',
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [enrollment, setEnrollment] = useState<{
    factorId: string;
    qrCodeSvg: string;
    secret: string;
  } | null>(null);

  const load = useCallback(async (current: string) => {
    try {
      setState(await readPartnerInviteAction(current));
    } catch {
      setState('failed');
    }
  }, []);

  useEffect(() => {
    const found = takeToken();
    setToken(found);
    if (found) void load(found);
    else setState('no_token');
  }, [load]);

  /** Executa um passo e relê a situação: quem diz qual é o próximo passo é o servidor. */
  async function run(
    action: (current: string) => Promise<PartnerAcceptResult>,
    options: { reload?: boolean; onDone?: () => void } = {},
  ) {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await action(token);
      if (!result.ok) setError(result.error);
      else options.onDone?.();
      if (options.reload !== false) await load(token);
    } catch {
      setError(UNEXPECTED);
    } finally {
      setBusy(false);
    }
  }

  function field(event: FormEvent<HTMLFormElement>, name: string): string {
    return String(new FormData(event.currentTarget).get(name) ?? '');
  }

  const alert = error ? <Alert variant="danger">{error}</Alert> : null;

  if (state === 'loading') {
    return (
      <Screen title="Convite de parceiro" lead="Conferindo o convite...">
        <noscript>Ative o JavaScript do navegador para abrir o convite.</noscript>
      </Screen>
    );
  }
  if (state === 'no_token') {
    return (
      <Screen
        title="Abra o link do convite"
        lead="Use o botão do e-mail de convite que a clínica enviou para você."
      />
    );
  }
  if (state === 'failed' || state.step === 'error') {
    return (
      <Screen title="Não foi possível abrir o convite" lead={UNEXPECTED}>
        <Button type="button" className="w-full" onClick={() => token && void load(token)}>
          Tentar de novo
        </Button>
      </Screen>
    );
  }

  const closed = CLOSED[state.step];
  if (closed) {
    return (
      <Screen title={closed[0]} lead={closed[1]}>
        <Link className={loginFrame.link} href="/login">
          Ir para o login
        </Link>
      </Screen>
    );
  }

  const clinic = state.invite?.clinicName ?? 'A clínica';
  const role = state.invite ? PARTNER_KIND_LABEL[state.invite.kind] : 'parceiro';
  const lead = `${clinic} convidou ${state.invite?.emailMasked ?? 'você'} como ${role}.`;

  if (state.step === 'accepted') {
    return (
      <Screen title="Convite aceito" lead={`Seu acesso a ${clinic} como ${role} está ativo.`}>
        <Button
          type="button"
          className="w-full"
          onClick={() => {
            window.sessionStorage.removeItem(STORAGE_KEY);
            window.location.assign('/parceiro');
          }}
        >
          Continuar
        </Button>
      </Screen>
    );
  }

  if (state.step === 'wrong_account') {
    return (
      <Screen
        title="Você está em outra conta"
        lead={`${lead} Saia desta conta para continuar com o e-mail convidado.`}
      >
        {alert}
        <Button
          type="button"
          className="w-full"
          loading={busy}
          onClick={() => void run(() => leavePartnerSessionAction())}
        >
          Sair e continuar
        </Button>
      </Screen>
    );
  }

  if (state.step === 'login') {
    return (
      <Screen
        title="Entre na sua conta"
        lead={`${lead} Este e-mail já tem conta no Qoro: entre e depois abra o link do convite de novo.`}
      >
        <Link className={loginFrame.link} href="/login">
          Ir para o login
        </Link>
      </Screen>
    );
  }

  if (state.step === 'send_code') {
    return (
      <Screen title="Confirme seu e-mail" lead={lead}>
        {codeSent ? (
          <form
            className={loginFrame.form}
            onSubmit={(event) => {
              event.preventDefault();
              const code = field(event, 'code');
              void run((current) => confirmPartnerCodeAction(current, code));
            }}
          >
            <div className={loginFrame.field}>
              <Label htmlFor="partner-code">Código que chegou no e-mail</Label>
              <Input
                id="partner-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6,10}"
                maxLength={10}
                required
                disabled={busy}
                className={loginFrame.code}
              />
            </div>
            {alert}
            <Button type="submit" loading={busy} className="w-full">
              Confirmar código
            </Button>
          </form>
        ) : (
          alert
        )}
        <Button
          type="button"
          variant={codeSent ? 'ghost' : 'primary'}
          className="w-full"
          disabled={busy}
          onClick={() =>
            void run(sendPartnerCodeAction, { reload: false, onDone: () => setCodeSent(true) })
          }
        >
          {codeSent ? 'Enviar outro código' : 'Enviar código para o meu e-mail'}
        </Button>
      </Screen>
    );
  }

  if (state.step === 'password') {
    return (
      <Screen title="Crie sua senha" lead="Mínimo de 8 caracteres, com letra, número e símbolo.">
        <form
          className={loginFrame.form}
          onSubmit={(event) => {
            event.preventDefault();
            const password = field(event, 'password');
            const confirm = field(event, 'confirm');
            void run((current) => setPartnerPasswordAction(current, password, confirm));
          }}
        >
          <div className={loginFrame.field}>
            <Label htmlFor="partner-password">Senha</Label>
            <Input
              id="partner-password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              disabled={busy}
            />
          </div>
          <div className={loginFrame.field}>
            <Label htmlFor="partner-confirm">Confirmar senha</Label>
            <Input
              id="partner-confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              disabled={busy}
            />
          </div>
          {alert}
          <Button type="submit" loading={busy} className="w-full">
            Criar senha
          </Button>
        </form>
      </Screen>
    );
  }

  if (state.step === 'mfa_enroll' && !enrollment) {
    return (
      <Screen
        title="Proteja sua conta"
        lead="O acesso de parceiro exige um segundo código, gerado por um aplicativo autenticador no seu celular."
      >
        {alert}
        <Button
          type="button"
          className="w-full"
          loading={busy}
          onClick={() => {
            if (!token || busy) return;
            setBusy(true);
            setError(null);
            enrollPartnerMfaAction(token)
              .then((result) => {
                if (result.ok) setEnrollment(result);
                else setError(result.error);
              })
              .catch(() => setError(UNEXPECTED))
              .finally(() => setBusy(false));
          }}
        >
          Configurar autenticador
        </Button>
      </Screen>
    );
  }

  if (state.step === 'mfa_enroll' || state.step === 'mfa_verify') {
    const enrolling = state.step === 'mfa_enroll' ? enrollment : null;
    return (
      <Screen
        title="Verificação em duas etapas"
        lead={
          enrolling
            ? 'Leia o QR no aplicativo autenticador e digite o código de 6 dígitos.'
            : 'Digite o código de 6 dígitos do seu aplicativo autenticador.'
        }
      >
        {enrolling ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL não passa pelo next/image */}
            <img
              src={enrolling.qrCodeSvg}
              alt="QR do autenticador"
              className="mx-auto size-44 rounded-(--r-md) bg-white p-2"
            />
            <p className="text-center font-mono text-(length:--fs-caption) break-all select-all">
              {enrolling.secret}
            </p>
          </>
        ) : null}
        <form
          className={loginFrame.form}
          onSubmit={(event) => {
            event.preventDefault();
            const code = field(event, 'code');
            void run((current) => verifyPartnerMfaAction(current, code, enrolling?.factorId));
          }}
        >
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
              disabled={busy}
              className={loginFrame.code}
            />
          </div>
          {alert}
          <Button type="submit" loading={busy} className="w-full">
            Confirmar
          </Button>
        </form>
      </Screen>
    );
  }

  return (
    <Screen title="Aceitar o convite" lead={lead}>
      {alert}
      <Button
        type="button"
        className="w-full"
        loading={busy}
        onClick={() => void run(acceptPartnerInviteAction)}
      >
        Aceitar convite
      </Button>
    </Screen>
  );
}

function Screen({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro title={title} lead={lead} />
        <div className={loginFrame.form}>{children}</div>
      </div>
    </LoginFrame>
  );
}
