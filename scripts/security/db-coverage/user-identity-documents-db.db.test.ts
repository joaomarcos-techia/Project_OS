// Gerado por scripts/security/db-coverage/gerar.ts a partir dos workflows de provas de banco — não editar.
import { test } from 'vitest';

import { runHarness } from './run-harness';

test.skipIf(!process.env.SECURITY_PG_BIN)(
  'user-identity-documents-db',
  () => runHarness(() => import('../user-identity-documents-db'), { PORT: '55654' }),
  20 * 60_000,
);
