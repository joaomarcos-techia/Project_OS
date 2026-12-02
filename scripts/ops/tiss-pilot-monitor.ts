/**
 * P15.8/P15.9: monitor do piloto TISS na Production. SÓ LEITURA: cada bloco numa transação `READ ONLY` própria (um
 * bloco que falha vira achado `check_failed`, não silêncio), sem SET de sessão, sem DML. A saída leva só contagens,
 * status e nomes de cron. A clínica piloto aparece apenas como os 12 primeiros caracteres do sha-256 do id. Leituras em
 * `src/lib/operations/tiss-pilot-snapshot.ts` e regras em `src/lib/operations/tiss-pilot-monitor-rules.ts`, as mesmas do
 * cron `/api/cron/tiss-pilot-monitor`.
 *
 *   # antes da ativação (estado inerte esperado: nenhuma clínica ligada):
 *   DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref <ref> --since <ISO> [--expect-ledger 175]
 *   # depois da ativação aprovada (P15.8), uma vez por dia durante 7 dias completos (P15.9):
 *   DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref <ref> --clinic <uuid> \
 *     --since <instante da ativação> [--expect-ledger N] [--out evidence/<pasta>]
 *
 * Idempotente: só lê; com `--out`, grava um arquivo novo por execução (`tiss-pilot-monitor-<instante>.json`).
 * Saída: 0 = sem achado acima de info; 2 = alerta; 3 = crítico (critério de reversão do piloto).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import postgres from 'postgres';

import {
  collectPilotSnapshot,
  type ReadOnlyRunner,
  type ReadTx,
} from '../../src/lib/operations/tiss-pilot-snapshot';
import { evaluatePilotSnapshot, exitCodeFor, parseMonitorArgs } from './tiss-pilot-monitor-rules';

const args = parseMonitorArgs(process.argv.slice(2));
const raw = process.env.DATABASE_URL_PROD ?? '';
if (!raw) throw new Error('DATABASE_URL_PROD ausente');
const url = new URL(raw);
if (!`${url.hostname} ${decodeURIComponent(url.username)}`.includes(args.expectedRef)) {
  throw new Error('DATABASE_URL_PROD não aponta para o --expected-ref informado');
}
url.searchParams.set('sslmode', 'require');
const sql = postgres(url.toString(), {
  max: 1,
  prepare: false,
  connect_timeout: 45,
  idle_timeout: 5,
  onnotice: () => {},
});

const run: ReadOnlyRunner = <T>(fn: (tx: ReadTx) => Promise<T>) =>
  sql.begin('READ ONLY', (tx) => fn(tx as unknown as ReadTx)) as Promise<T>;

const since = args.since;
const clinic = args.clinicId;
try {
  const { snapshot, period, failed } = await collectPilotSnapshot(run, {
    clinicId: clinic,
    since,
    expectedLedgerRows: args.expectedLedgerRows,
  });
  const findings = [...failed, ...evaluatePilotSnapshot(snapshot)];
  const report = {
    lido_em: new Date().toISOString(),
    desde: since,
    piloto: clinic === null ? null : createHash('sha256').update(clinic).digest('hex').slice(0, 12),
    snapshot,
    periodo: period,
    achados: findings,
    resultado: { 0: 'ok', 2: 'alerta', 3: 'crítico' }[exitCodeFor(findings)],
  };
  const text = JSON.stringify(report, null, 1);
  console.log(text);
  if (args.out) {
    mkdirSync(args.out, { recursive: true });
    writeFileSync(
      join(args.out, `tiss-pilot-monitor-${report.lido_em.replace(/[:.]/gu, '-')}.json`),
      `${text}\n`,
    );
  }
  process.exitCode = exitCodeFor(findings);
} finally {
  await sql.end();
}
