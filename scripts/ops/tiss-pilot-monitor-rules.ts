/**
 * P15.8/P15.9: entrada de linha de comando do monitor do piloto TISS. As regras puras ficam em
 * `src/lib/operations/tiss-pilot-monitor-rules.ts` (o cron `/api/cron/tiss-pilot-monitor` usa as mesmas); este arquivo
 * as reexporta para o executor `scripts/ops/tiss-pilot-monitor.ts` e acrescenta só o parse dos argumentos.
 */
export * from '../../src/lib/operations/tiss-pilot-monitor-rules';

/** `--nome valor` da linha de comando; recusa valor ausente ou que pareça outra opção. */
export function argValue(argv: readonly string[], name: string): string | null {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw new Error(`${name} precisa de um valor`);
  return v;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/u;

export interface MonitorArgs {
  expectedRef: string;
  clinicId: string | null;
  since: string;
  expectedLedgerRows: number | null;
  out: string | null;
}

export function parseMonitorArgs(argv: readonly string[]): MonitorArgs {
  const expectedRef = argValue(argv, '--expected-ref');
  if (!expectedRef || !/^[a-z0-9]{20}$/u.test(expectedRef))
    throw new Error('--expected-ref <ref do projeto Supabase> é obrigatório');
  const clinicId = argValue(argv, '--clinic');
  if (clinicId !== null && !UUID.test(clinicId)) throw new Error('--clinic precisa ser um UUID');
  const since = argValue(argv, '--since');
  if (!since || !ISO.test(since) || Number.isNaN(Date.parse(since)))
    throw new Error('--since <instante UTC ISO> é obrigatório');
  const ledger = argValue(argv, '--expect-ledger');
  if (ledger !== null && !/^\d{1,4}$/u.test(ledger))
    throw new Error('--expect-ledger precisa ser um número');
  return {
    expectedRef,
    clinicId,
    since: new Date(Date.parse(since)).toISOString(),
    expectedLedgerRows: ledger === null ? null : Number(ledger),
    out: argValue(argv, '--out'),
  };
}
