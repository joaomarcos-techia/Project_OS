import { Badge } from '@/components/ui/badge';
import { AppointmentStatusBadge } from '@/components/ui/status-badge';

import styles from '../dashboard.module.css';
import type { DashboardUpcoming } from '../data';
import { hora, situacao } from '../format';
import { PatientAction } from './patient-action';
import { PatientName } from './patient-name';

/** Uma consulta de "Próximos na agenda": quem, em que pé está e o que dá para fazer. */
export function UpcomingRow({
  consulta,
  tz,
  agora,
  canCheckIn,
  canViewPatient,
}: {
  consulta: DashboardUpcoming;
  tz: string;
  agora: Date;
  canCheckIn: boolean;
  canViewPatient: boolean;
}) {
  const fato = situacao(consulta, agora);
  return (
    <li className={styles.upRow}>
      <span className={styles.upTime}>{hora(consulta.horario, tz)}</span>
      <span className={styles.cell}>
        {/* Urgência fica onde o olho procura a pessoa, como na Agenda. */}
        <span className={styles.upName}>
          <PatientName
            nome={consulta.nome}
            patientId={consulta.patientId}
            canViewPatient={canViewPatient}
          />
          {consulta.urgencia ? <Badge tone="red">Urgência</Badge> : null}
        </span>
        <span className={styles.upDetail}>
          {[consulta.procedimento, consulta.profissional].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={styles.upStatus}>
        <AppointmentStatusBadge status={consulta.status} />
        {fato ? <span className={styles.upFact}>{fato}</span> : null}
      </span>
      {consulta.noConsultorio ? (
        <span className={styles.upAction}>
          <PatientAction consulta={consulta} canCheckIn={canCheckIn} />
        </span>
      ) : null}
    </li>
  );
}
