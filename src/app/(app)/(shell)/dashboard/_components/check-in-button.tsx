'use client';

import { useRouter } from 'next/navigation';
import { useState, type MouseEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/use-toast';

import styles from '../dashboard.module.css';
import { useCheckIn } from './use-check-in';

/**
 * "Registrar chegada" sem sair do painel. É a MESMA action do Consultório: a
 * permissão fresca, a máquina de estados e a auditoria continuam no servidor.
 *
 * A espera e a chave são da consulta, não do botão: ver `use-check-in.ts`.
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
  const { pending, checkIn } = useCheckIn(appointmentId);
  const [error, setError] = useState<string | null>(null);

  const register = async (event: MouseEvent<HTMLButtonElement>) => {
    if (pending) return;
    const button = event.currentTarget;
    setError(null);
    let jaRegistrada = false;
    try {
      const result = await checkIn();
      if (!result) return;
      if (!result.ok) {
        // Outra chamada já registrou esta chegada e a lista só está atrasada: é o
        // estado pedido, então segue como sucesso, sem novo efeito no servidor.
        if (result.code !== 'already_checked_in') {
          setError(result.message);
          return;
        }
        jaRegistrada = true;
      }
    } catch {
      setError('Não foi possível confirmar. Verifique a conexão e tente de novo.');
      return;
    }
    if (jaRegistrada) toast.info(`A chegada de ${nome} já foi registrada`);
    else toast.success(`Chegada de ${nome} registrada`);
    // Os botões desta consulta somem quando a lista atualiza; o foco que está num
    // deles fica no bloco, não no topo da página. Quem já navegou continua onde está.
    const focused = document.activeElement;
    const leaving =
      focused === document.body
        ? button
        : focused instanceof HTMLElement && focused.dataset.checkIn === appointmentId
          ? focused
          : null;
    const region = leaving?.closest<HTMLElement>('[role="region"]');
    region?.setAttribute('tabindex', '-1');
    region?.focus({ preventScroll: true });
    router.refresh();
  };

  return (
    <span className={styles.checkIn}>
      <Button
        size={variant === 'primary' ? 'md' : 'sm'}
        variant={variant}
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        onClick={(event) => void register(event)}
        data-check-in={appointmentId}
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
