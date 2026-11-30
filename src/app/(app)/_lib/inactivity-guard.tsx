'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { flushPendingWork } from './pending-work';
import type { SessionActivityResult } from './session-activity-actions';

const CHANNEL = 'qoro-session-activity';
/**
 * Só o que a PESSOA faz conta como atividade (S2: nada de renovação por polling, cron ou fundo). `scroll` saiu da lista
 * (regressão E2E de 30/11): com `capture`, a rolagem que o próprio layout provoca (um aviso que aparece, uma lista que
 * recarrega) adiava o bloqueio. A rolagem de verdade chega por `wheel`, `touchstart`, `keydown` ou `pointerdown`.
 */
const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'];
/** Mensagens entre abas no máximo a cada 5 s (a renovação no servidor já é limitada pelo `renewThrottleMs`). */
const BROADCAST_THROTTLE_MS = 5_000;
const TICK_MS = 1_000;
/**
 * Bloqueio com várias abas (resíduo do R4, 30/11): o cookie de sessão é do navegador inteiro, então a aba que encerra
 * a sessão encerra a de todas. Se ela encerrasse antes de as outras salvarem, o salvamento e a action de bloqueio da
 * aba do editor chegavam sem sessão; o middleware responde com o login genérico (sem o motivo) e o pendente se perdia.
 * Agora a aba que bloqueia primeiro (a "líder") avisa, espera as outras salvarem (com prazo) e só então encerra; as
 * outras salvam, esperam o encerramento e vão ao login com o próprio motivo. Nada disso reabre sessão: as mensagens
 * só ADIAM o encerramento por alguns segundos com a tela já escondida, e o servidor já recusa a sessão parada.
 */
const ACK_GRACE_MS = 300;
const FOLLOWERS_WAIT_MS = 7_000;
const CLOSED_WAIT_MS = 10_000;
const POLL_MS = 50;

type ChannelMessage =
  | { type: 'input'; at: number }
  | { type: 'locked'; from: string }
  | { type: 'flushing'; to: string; from: string }
  | { type: 'flushed'; to: string; from: string; saved: boolean }
  | { type: 'closed'; from: string };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const newTabId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export interface InactivityGuardProps {
  warnMs: number;
  limitMs: number;
  renewThrottleMs: number;
  registerActivity: () => Promise<SessionActivityResult>;
  lockSession: () => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Navegação depois do bloqueio (injetável para teste). */
  navigate?: (url: string) => void;
  now?: () => number;
}

/**
 * S2 / requisito 83 da ANS, no perfil de segurança TISS (o servidor só monta este guarda para quem está no alcance).
 *
 * - Interação (tecla, clique, toque, rolagem, ponteiro) renova a atividade no servidor, no máximo a cada 30 s.
 * - Abas abertas compartilham a última interação (BroadcastChannel): quem digita numa aba mantém as outras. No
 *   bloqueio, a primeira aba espera as outras salvarem antes de encerrar a sessão (que é do navegador todo).
 * - Aos 9 min sem interação: aviso de 1 minuto e salvamento do rascunho pendente (a sessão ainda está ativa).
 * - Aos 10 min, ou quando o servidor responder que a sessão está bloqueada: a tela deixa de exibir as
 *   informações (requisito 83 b), o que estiver pendente é salvo uma última vez, a sessão é encerrada e o
 *   desbloqueio exige novo login (83 d).
 *
 * O cliente é só conveniência: a autoridade é `authenticate()`, que recusa qualquer requisição da sessão parada
 * há 10 min mesmo se este componente for removido.
 */
export function InactivityGuard({
  warnMs,
  limitMs,
  renewThrottleMs,
  registerActivity,
  lockSession,
  navigate = (url) => window.location.assign(url),
  now = () => Date.now(),
}: InactivityGuardProps) {
  const lastInput = useRef(now());
  const lastRenew = useRef(0);
  const lastBroadcast = useRef(0);
  const lockedRef = useRef(false);
  const warnedRef = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const tabId = useRef<string>('');
  if (!tabId.current) tabId.current = newTabId();
  /** Aba que encerra a sessão neste bloqueio (esta, ou a que avisou primeiro). */
  const leaderRef = useRef<string | null>(null);
  /** Abas que avisaram que estão salvando para esta líder: `null` = salvando; boolean = terminou. */
  const followersRef = useRef(new Map<string, boolean | null>());
  const closedRef = useRef(false);
  const [warning, setWarning] = useState(false);
  const [locked, setLocked] = useState(false);

  const post = useCallback((message: ChannelMessage) => {
    channel.current?.postMessage(message);
  }, []);

  const lock = useCallback(
    async (origin: 'idle' | 'server' | 'other_tab', from?: string) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      setWarning(false);
      setLocked(true);
      const me = tabId.current;
      leaderRef.current = origin === 'other_tab' && from ? from : me;
      followersRef.current.clear();
      if (leaderRef.current === me) post({ type: 'locked', from: me });
      else post({ type: 'flushing', to: leaderRef.current, from: me });
      const saved = await flushPendingWork();
      const reason = `/login?reason=${saved ? 'inactivity' : 'inactivity_unsaved'}`;

      if (leaderRef.current === me) {
        // Líder: espera quem avisou que está salvando (o prazo cobre o `flushPendingWork` de 5 s das outras).
        const deadline = now() + FOLLOWERS_WAIT_MS;
        await sleep(ACK_GRACE_MS);
        while (
          leaderRef.current === me &&
          [...followersRef.current.values()].some((done) => done === null) &&
          now() < deadline
        ) {
          await sleep(POLL_MS);
        }
      }
      if (leaderRef.current !== me) {
        // Seguidora (ou rebaixada no desempate): não encerra; espera a líder encerrar e vai ao login com o motivo.
        post({ type: 'flushed', to: leaderRef.current!, from: me, saved });
        const deadline = now() + CLOSED_WAIT_MS;
        while (!closedRef.current && now() < deadline) await sleep(POLL_MS);
        if (closedRef.current) {
          navigate(reason);
          return;
        }
        // A líder sumiu (aba fechada): esta encerra.
      }
      try {
        await lockSession();
      } catch {
        /* a porta única já recusa a sessão; o login novo substitui o que sobrou */
      }
      post({ type: 'closed', from: me });
      navigate(reason);
    },
    [lockSession, navigate, now, post],
  );

  const renew = useCallback(
    async (force: boolean) => {
      const t = now();
      if (lockedRef.current || (!force && t - lastRenew.current < renewThrottleMs)) return;
      lastRenew.current = t;
      try {
        const res = await registerActivity();
        if (!res.ok && res.locked) void lock('server');
      } catch {
        /* rede: a próxima interação tenta de novo; o servidor bloqueia se nada chegar em 10 min */
        lastRenew.current = 0;
      }
    },
    [lock, now, registerActivity, renewThrottleMs],
  );

  const onActivity = useCallback(
    (e?: Event) => {
      if (lockedRef.current) return;
      // `pointermove` sem deslocamento é o que o navegador dispara quando o LAYOUT muda sob um cursor parado: não é a pessoa.
      if (e?.type === 'pointermove') {
        const p = e as PointerEvent;
        if (!p.movementX && !p.movementY) return;
      }
      const t = now();
      lastInput.current = t;
      warnedRef.current = false;
      setWarning(false);
      if (t - lastBroadcast.current >= BROADCAST_THROTTLE_MS) {
        lastBroadcast.current = t;
        channel.current?.postMessage({ type: 'input', at: t } satisfies ChannelMessage);
      }
      void renew(false);
    },
    [now, renew],
  );

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel(CHANNEL);
      channel.current.onmessage = (e: MessageEvent<ChannelMessage>) => {
        const msg = e.data;
        const me = tabId.current;
        if (msg?.type === 'input') {
          lastInput.current = Math.max(lastInput.current, msg.at);
          warnedRef.current = false;
          setWarning(false);
        } else if (msg?.type === 'locked') {
          if (!lockedRef.current) void lock('other_tab', msg.from);
          else if (leaderRef.current === me && msg.from < me) {
            // Duas abas bloquearam ao mesmo tempo: fica a de id menor; esta passa a seguidora.
            leaderRef.current = msg.from;
            post({ type: 'flushing', to: msg.from, from: me });
          }
        } else if (msg?.type === 'flushing' && msg.to === me) {
          if (!followersRef.current.has(msg.from)) followersRef.current.set(msg.from, null);
        } else if (msg?.type === 'flushed' && msg.to === me) {
          followersRef.current.set(msg.from, msg.saved);
        } else if (msg?.type === 'closed') {
          closedRef.current = true;
        }
      };
    }
    // Ao montar (inclusive logo depois do login): grava o registro de atividade desta sessão.
    void renew(true);
    const opts = { capture: true, passive: true } as const;
    for (const ev of ACTIVITY_EVENTS) window.addEventListener(ev, onActivity, opts);
    const tick = setInterval(() => {
      if (lockedRef.current) return;
      const idle = now() - lastInput.current;
      if (idle >= limitMs) void lock('idle');
      else if (idle >= warnMs && !warnedRef.current) {
        warnedRef.current = true;
        setWarning(true);
        void flushPendingWork();
      }
    }, TICK_MS);
    return () => {
      clearInterval(tick);
      for (const ev of ACTIVITY_EVENTS) window.removeEventListener(ev, onActivity, opts);
      channel.current?.close();
      channel.current = null;
    };
  }, [limitMs, lock, now, onActivity, post, renew, warnMs]);

  if (locked) {
    return (
      <div
        role="alert"
        data-session-locked
        className="fixed inset-0 z-[2147483647] grid place-items-center bg-surface p-6 text-center"
      >
        <p className="max-w-md text-sm text-fg">
          Sessão bloqueada por inatividade. Salvando o que estava pendente e encerrando; entre
          novamente para continuar.
        </p>
      </div>
    );
  }

  return (
    <Dialog open={warning} onOpenChange={(open) => (open ? null : onActivity())}>
      <DialogContent role="alertdialog" data-session-warning showClose={false}>
        <DialogHeader>
          <DialogTitle>Sua sessão será bloqueada em 1 minuto</DialogTitle>
          <DialogDescription>
            Perfil de segurança de Convênios: depois de 10 minutos sem atividade a sessão é
            bloqueada e é preciso entrar de novo. O rascunho do prontuário está sendo salvo.
          </DialogDescription>
        </DialogHeader>
        <DialogBody />
        <DialogFooter>
          <Button
            onClick={() => {
              lastInput.current = now();
              warnedRef.current = false;
              setWarning(false);
              void renew(true);
            }}
          >
            Continuar trabalhando
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
