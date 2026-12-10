'use client';

import { useSyncExternalStore } from 'react';
import { MessageSquarePlus } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * Entrada do feedback no cabeçalho, para as telas onde o botão flutuante cobriria a própria ação
 * principal. O formulário continua sendo o do lançador montado no shell (um rascunho só).
 */
let openLauncher: (() => void) | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function registerFeedbackLauncher(open: () => void) {
  openLauncher = open;
  listeners.forEach((listener) => listener());
  return () => {
    openLauncher = null;
    listeners.forEach((listener) => listener());
  };
}

export function FeedbackHeaderButton() {
  // Sem lançador (impersonação ou sem clínica) não há botão: ele não teria o que abrir.
  const available = useSyncExternalStore(
    subscribe,
    () => openLauncher !== null,
    () => false,
  );
  if (!available) return null;

  return (
    <Button type="button" variant="secondary" onClick={() => openLauncher?.()}>
      <MessageSquarePlus aria-hidden="true" className="size-4 text-fg-subtle" />
      Enviar feedback
    </Button>
  );
}
