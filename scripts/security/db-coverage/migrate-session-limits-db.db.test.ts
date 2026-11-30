// Gerado por scripts/security/db-coverage/gerar.ts a partir dos workflows de provas de banco — não editar.
import { test } from 'vitest';

import { runHarness } from './run-harness';

test.skipIf(!process.env.SECURITY_PG_BIN)(
  'migrate-session-limits-db',
  () => runHarness(() => import('../migrate-session-limits-db'), { PORT: '55653' }),
  20 * 60_000,
);
