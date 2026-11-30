// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./session-activity-actions', () => ({}));

import { InactivityGuard } from './inactivity-guard';
import { registerPendingWork } from './pending-work';

/** BroadcastChannel em memória: duas instâncias com o mesmo nome conversam (como duas abas). */
class FakeChannel {
  static all = new Set<FakeChannel>();
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public name: string) {
    FakeChannel.all.add(this);
  }
  postMessage(data: unknown) {
    for (const c of FakeChannel.all)
      if (c !== this && c.name === this.name) c.onmessage?.({ data } as MessageEvent);
  }
  close() {
    FakeChannel.all.delete(this);
  }
}

const MIN = 60_000;
const registerActivity = vi.fn(async () => ({ ok: true as const, enforced: true }));
const lockSession = vi.fn(async () => ({ ok: true as const }));
const navigate = vi.fn();

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
function mount() {
  return render(
    <InactivityGuard
      warnMs={9 * MIN}
      limitMs={10 * MIN}
      renewThrottleMs={30_000}
      registerActivity={registerActivity}
      lockSession={lockSession}
      navigate={navigate}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeChannel.all.clear();
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  registerActivity.mockClear();
  registerActivity.mockResolvedValue({ ok: true, enforced: true });
  lockSession.mockClear();
  navigate.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('InactivityGuard (S2 / requisito 83)', () => {
  it('6. ao montar (logo depois do login) grava o registro de atividade', async () => {
    mount();
    await advance(0);
    expect(registerActivity).toHaveBeenCalledTimes(1);
  });

  it('1. médico digitando: renova no servidor no máximo a cada 30 s e nunca avisa', async () => {
    mount();
    await advance(0);
    for (let i = 0; i < 24; i += 1) {
      await advance(30_000);
      fireEvent.keyDown(window, { key: 'a' });
    }
    expect(registerActivity.mock.calls.length).toBeGreaterThanOrEqual(20);
    expect(registerActivity.mock.calls.length).toBeLessThanOrEqual(25);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lockSession).not.toHaveBeenCalled();
  });

  it('4. aos 9 min parado: aviso de 1 minuto e o rascunho pendente é salvo (sessão ainda ativa)', async () => {
    const flush = vi.fn(async () => true);
    const off = registerPendingWork(flush);
    mount();
    await advance(9 * MIN + 1_000);
    expect(screen.getByRole('alertdialog').textContent).toMatch(/bloqueada em 1 minuto/u);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(lockSession).not.toHaveBeenCalled();
    off();
  });

  it('rolagem provocada pelo layout e "movimento" parado do cursor não contam como atividade (aviso aos 9 min)', async () => {
    mount();
    await advance(8 * MIN);
    // Um aviso que aparece e uma lista que recarrega rolam a tela e o navegador redispara o ponteiro parado.
    fireEvent.scroll(window);
    fireEvent.pointerMove(window, { movementX: 0, movementY: 0 });
    await advance(MIN + 1_000);
    expect(screen.getByRole('alertdialog').textContent).toMatch(/bloqueada em 1 minuto/u);
  });

  it('movimento real do ponteiro conta como atividade (sem aviso aos 9 min)', async () => {
    mount();
    await advance(8 * MIN);
    const move = new Event('pointermove', { bubbles: true });
    Object.defineProperties(move, { movementX: { value: 12 }, movementY: { value: 4 } });
    await act(async () => {
      window.dispatchEvent(move);
    });
    await advance(MIN + 1_000);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('"Continuar trabalhando" fecha o aviso e renova na hora', async () => {
    mount();
    await advance(9 * MIN + 1_000);
    registerActivity.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Continuar trabalhando' }));
    });
    await advance(0);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(registerActivity).toHaveBeenCalled();
    await advance(5 * MIN);
    expect(lockSession).not.toHaveBeenCalled();
  });

  it('5. aos 10 min: esconde a tela, salva, encerra a sessão e manda para o login', async () => {
    const flush = vi.fn(async () => true);
    const off = registerPendingWork(flush);
    mount();
    await advance(10 * MIN + 1_000);
    expect(document.querySelector('[data-session-locked]')).not.toBeNull();
    expect(flush).toHaveBeenCalledTimes(2); // no aviso e no bloqueio
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
    off();
  });

  it('10. rede fora no último salvamento: bloqueia do mesmo jeito e avisa no login', async () => {
    const off = registerPendingWork(async () => false);
    mount();
    await advance(10 * MIN + 1_000);
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity_unsaved');
    off();
  });

  it('servidor responde que a sessão está bloqueada: bloqueia na hora', async () => {
    registerActivity.mockResolvedValue({ ok: false, locked: true } as never);
    mount();
    await advance(0);
    expect(document.querySelector('[data-session-locked]')).not.toBeNull();
    await advance(1_000);
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('8. duas abas: a interação na outra aba mantém esta; esta avisa a outra; o bloqueio de uma bloqueia a outra', async () => {
    const otherTab = new FakeChannel('qoro-session-activity');
    const heard: Array<Record<string, unknown>> = [];
    otherTab.onmessage = (e) => heard.push(e.data as Record<string, unknown>);
    mount();
    await advance(0);
    for (let i = 0; i < 7; i += 1) {
      await advance(2 * MIN);
      await act(async () => otherTab.postMessage({ type: 'input', at: Date.now() }));
    }
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(lockSession).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'x' });
    expect(heard).toContainEqual(expect.objectContaining({ type: 'input' }));
    await act(async () => otherTab.postMessage({ type: 'locked', from: '0-lider' }));
    await advance(0);
    expect(document.querySelector('[data-session-locked]')).not.toBeNull();
    // Seguidora: avisa que está salvando, termina, e NÃO encerra a sessão (quem encerra é a líder).
    expect(heard).toContainEqual(expect.objectContaining({ type: 'flushing', to: '0-lider' }));
    expect(heard).toContainEqual(
      expect.objectContaining({ type: 'flushed', to: '0-lider', saved: true }),
    );
    await advance(2_000);
    expect(lockSession).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => otherTab.postMessage({ type: 'closed', from: '0-lider' }));
    await advance(100);
    expect(lockSession).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('R4 (30/11): a aba que bloqueia primeiro espera a outra salvar ANTES de encerrar a sessão', async () => {
    const otherTab = new FakeChannel('qoro-session-activity');
    const heard: Array<Record<string, unknown>> = [];
    const order: string[] = [];
    lockSession.mockImplementationOnce(async () => {
      order.push('lockSession');
      return { ok: true as const };
    });
    otherTab.onmessage = (e) => {
      const msg = e.data as { type: string; from?: string };
      heard.push(msg as Record<string, unknown>);
      if (msg.type === 'locked' && msg.from) {
        const leader = msg.from;
        // A aba do editor: avisa na hora e leva 2 s para salvar o pendente.
        otherTab.postMessage({ type: 'flushing', to: leader, from: 'editor' });
        setTimeout(() => {
          order.push('editor salvou');
          otherTab.postMessage({ type: 'flushed', to: leader, from: 'editor', saved: true });
        }, 2_000);
      }
    };
    mount();
    await advance(10 * MIN + 1_000);
    expect(document.querySelector('[data-session-locked]')).not.toBeNull();
    expect(lockSession).not.toHaveBeenCalled();
    await advance(2_000);
    expect(order).toEqual(['editor salvou', 'lockSession']);
    expect(heard).toContainEqual(expect.objectContaining({ type: 'closed' }));
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('a espera pela outra aba tem prazo: se ela não termina, a líder encerra mesmo assim', async () => {
    const otherTab = new FakeChannel('qoro-session-activity');
    otherTab.onmessage = (e) => {
      const msg = e.data as { type: string; from?: string };
      if (msg.type === 'locked' && msg.from)
        otherTab.postMessage({ type: 'flushing', to: msg.from, from: 'travada' });
    };
    mount();
    await advance(10 * MIN + 1_000);
    expect(lockSession).not.toHaveBeenCalled();
    await advance(7_000);
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('a líder sumiu (aba fechada antes de encerrar): a seguidora encerra depois do prazo', async () => {
    const otherTab = new FakeChannel('qoro-session-activity');
    mount();
    await advance(0);
    await act(async () => otherTab.postMessage({ type: 'locked', from: '0-lider' }));
    await advance(9_000);
    expect(lockSession).not.toHaveBeenCalled();
    await advance(1_500);
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('duas abas bloqueiam no mesmo instante: só uma encerra (desempate pelo id)', async () => {
    const otherTab = new FakeChannel('qoro-session-activity');
    const heard: Array<Record<string, unknown>> = [];
    otherTab.onmessage = (e) => heard.push(e.data as Record<string, unknown>);
    mount();
    await advance(10 * MIN);
    // Esta já é líder; chega o "locked" de uma aba de id menor, que também bloqueou.
    await act(async () => otherTab.postMessage({ type: 'locked', from: '0-outra' }));
    await advance(500);
    expect(heard).toContainEqual(expect.objectContaining({ type: 'flushed', to: '0-outra' }));
    expect(lockSession).not.toHaveBeenCalled();
    await act(async () => otherTab.postMessage({ type: 'closed', from: '0-outra' }));
    await advance(100);
    expect(lockSession).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login?reason=inactivity');
  });

  it('duas abas de verdade: uma encerra a sessão, as duas vão ao login com o motivo, o pendente sai antes', async () => {
    const order: string[] = [];
    const off = registerPendingWork(async () => {
      order.push('salvou');
      return true;
    });
    lockSession.mockImplementation(async () => {
      order.push('encerrou');
      return { ok: true as const };
    });
    mount();
    mount();
    await advance(10 * MIN + 2_000);
    expect(lockSession).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate.mock.calls.every(([url]) => url === '/login?reason=inactivity')).toBe(true);
    expect(order.at(-1)).toBe('encerrou');
    lockSession.mockImplementation(async () => ({ ok: true as const }));
    off();
  });
});
