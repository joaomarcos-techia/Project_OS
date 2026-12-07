import { Badge } from '@/components/ui/badge';

import styles from '../dashboard.module.css';
import type { DashboardNextAction } from '../data';
import type { NextActionKind } from '../next-action';
import { hora, situacao } from '../format';
import { PatientAction } from './patient-action';
import { PatientName } from './patient-name';

const KICKER: Record<NextActionKind, string> = {
  continuar: 'Continue o atendimento',
  chamar: 'Próximo da fila',
  receber: 'Próxima chegada',
};

/**
 * O destaque da tela: uma pessoa, uma ação. Primeiro item de "Precisa de você" e o
 * único com botão primário.
 */
export function NextPatient({
  acao,
  tz,
  agora,
  canCheckIn,
  canViewPatient,
}: {
  acao: DashboardNextAction;
  tz: string;
  agora: Date;
  canCheckIn: boolean;
  canViewPatient: boolean;
}) {
  const { consulta } = acao;
  const fato = situacao(consulta, agora);
  return (
    <li className={styles.lead} data-next-action={acao.kind}>
      <span className={styles.leadTime}>{hora(consulta.horario, tz)}</span>
      <div className={styles.leadCopy}>
        <p className={styles.leadKicker}>
          {KICKER[acao.kind]}
          {consulta.urgencia ? <Badge tone="red">Urgência</Badge> : null}
        </p>
        <p className={styles.leadName}>
          <PatientName
            nome={consulta.nome}
            patientId={consulta.patientId}
            canViewPatient={canViewPatient}
          />
        </p>
        <p className={styles.leadMeta}>
          {[consulta.procedimento, consulta.profissional, fato].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className={styles.leadAction}>
        <PatientAction consulta={consulta} canCheckIn={canCheckIn} primary />
      </div>
    </li>
  );
}
