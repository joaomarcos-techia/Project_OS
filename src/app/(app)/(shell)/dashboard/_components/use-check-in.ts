import { useCallback, useSyncExternalStore } from 'react';

import { uuidv4 } from '@/lib/ui/uuid';

import { checkInPatient } from '../../consultorio/actions';

interface Operation {
  pending: boolean;
  key: string | null;
  listeners: Set<() => void>;
}

/**
 * Uma chegada por CONSULTA, não por botão: a mesma pessoa pode estar no destaque e
 * na agenda, e os dois controles precisam dividir a espera e a chave.
 */
const operations = new Map<string, Operation>();

function operationOf(appointmentId: string): Operation {
  let operation = operations.get(appointmentId);
  if (!operation) {
    operation = { pending: false, key: null, listeners: new Set() };
    operations.set(appointmentId, operation);
  }
  return operation;
}

/**
 * Sem controle na tela e sem pedido no ar, a chave morre: uma chegada futura da
 * mesma consulta (desfeita e refeita) é outro pedido.
 */
function forget(appointmentId: string, operation: Operation) {
  if (!operation.pending && operation.listeners.size === 0) operations.delete(appointmentId);
}

export function useCheckIn(appointmentId: string) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const operation = operationOf(appointmentId);
      operation.listeners.add(listener);
      return () => {
        operation.listeners.delete(listener);
        forget(appointmentId, operation);
      };
    },
    [appointmentId],
  );
  const pending = useSyncExternalStore(
    subscribe,
    () => operations.get(appointmentId)?.pending ?? false,
    () => false,
  );

  /**
   * A chave só troca depois de uma resposta: se a rede cair sem dizer o resultado,
   * tentar de novo, por qualquer controle, repete o mesmo pedido.
   *
   * Com um pedido no ar devolve `null`. A conferência é aqui, e não no render: o
   * outro controle pode ter começado antes de este se redesenhar.
   */
  const checkIn = async () => {
    const operation = operationOf(appointmentId);
    if (operation.pending) return null;
    const setPending = (value: boolean) => {
      operation.pending = value;
      operation.listeners.forEach((listener) => listener());
    };
    operation.key ??= uuidv4();
    setPending(true);
    try {
      const result = await checkInPatient(appointmentId, operation.key);
      operation.key = null;
      return result;
    } finally {
      setPending(false);
      forget(appointmentId, operation);
    }
  };

  return { pending, checkIn };
}
