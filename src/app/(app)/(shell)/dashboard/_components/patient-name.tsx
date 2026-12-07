import Link from 'next/link';

import styles from '../dashboard.module.css';

/** O nome leva à ficha quando a pessoa pode abri-la; encaixe sem cadastro é só texto. */
export function PatientName({
  nome,
  patientId,
  canViewPatient,
}: {
  nome: string;
  patientId: string | null;
  canViewPatient: boolean;
}) {
  if (!patientId || !canViewPatient) return <b title={nome}>{nome}</b>;
  return (
    <b title={nome}>
      <Link href={`/pacientes/${patientId}`} prefetch={false} className={styles.nameLink}>
        {nome}
      </Link>
    </b>
  );
}
