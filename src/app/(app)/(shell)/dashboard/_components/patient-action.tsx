import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/ui/cn';

import type { DashboardUpcoming } from '../data';
import { CheckInButton } from './check-in-button';

/**
 * A ação que cabe a uma consulta agora. Quem ainda não chegou ganha a chegada em um
 * clique; o resto do atendimento acontece no Consultório, que é para onde o link leva.
 */
export function PatientAction({
  consulta,
  canCheckIn,
  primary = false,
}: {
  consulta: DashboardUpcoming;
  canCheckIn: boolean;
  primary?: boolean;
}) {
  if (!consulta.noConsultorio) return null;
  const variant = primary ? 'primary' : 'secondary';
  const arriving = consulta.status === 'agendado' || consulta.status === 'confirmado';
  if (arriving && canCheckIn) {
    return (
      <CheckInButton
        appointmentId={consulta.appointmentId}
        nome={consulta.nome}
        variant={variant}
      />
    );
  }
  return (
    <Link
      href="/consultorio"
      prefetch={false}
      aria-label={`Abrir no Consultório: ${consulta.nome}`}
      className={cn(buttonVariants({ variant, size: primary ? 'md' : 'sm' }))}
    >
      Abrir no Consultório
    </Link>
  );
}
