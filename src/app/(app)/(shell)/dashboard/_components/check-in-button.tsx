'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type MouseEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/use-toast';
import { uuidv4 } from '@/lib/ui/uuid';

import { checkInPatient } from '../../consultorio/actions';
import styles from '../dashboard.module.css';

/**
 * "Registrar chegada" sem sair do painel. É a MESMA action do Consultório: a
 * permissão fresca, a máquina de estados e a auditoria continuam no servidor.
 *
 * A chave de idempotência só troca depois de uma resposta: se a rede cair sem
 * dizer o resultado, tentar de novo repete o mesmo pedido, não cria outro.
 *
 * Enquanto espera, o botão usa `aria-disabled` e não `disabled`/`loading`: desabilitar
 * de verdade joga o foco do teclado para a página, e quem recebe uma recusa precisa
 * poder tentar de novo dali. Assim o foco também nunca precisa ser devolvido.
 */
export function CheckInButton({
  appointmentId,
  nome,
  variant = 'secondary',
}: {
  appointmentId: string;
  nome: string;
  variant?: 'primary' | 'secondary';
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string | null>(null);

  const register = (event: MouseEvent<HTMLButtonElement>) => {
    if (pending) return;
    const button = event.currentTarget;
    const region = button.closest<HTMLElement>('[role="region"]');
    setError(null);
    start(async () => {
      key.current ??= uuidv4();
      try {
        const result = await checkInPatient(appointmentId, key.current);
        key.current = null;
        if (!result.ok) {
          setError(result.message);
          return;
        }
      } catch {
        setError('Não foi possível confirmar. Verifique a conexão e tente de novo.');
        return;
      }
      toast.success(`Chegada de ${nome} registrada`);
      // O botão some quando a lista atualiza; o foco fica no bloco, não no topo da
      // página. Quem já navegou para outro lugar continua onde está.
      const focused = document.activeElement;
      if (focused === button || focused === document.body) {
        region?.setAttribute('tabindex', '-1');
        region?.focus({ preventScroll: true });
      }
      router.refresh();
    });
  };

  return (
    <span className={styles.checkIn}>
      <Button
        size={variant === 'primary' ? 'md' : 'sm'}
        variant={variant}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        onClick={register}
        aria-label={`Registrar chegada de ${nome}`}
      >
        {pending ? <Spinner /> : null}
        Registrar chegada
      </Button>
      {error ? (
        <span role="alert" className={styles.checkInError}>
          {error}
        </span>
      ) : null}
    </span>
  );
}
