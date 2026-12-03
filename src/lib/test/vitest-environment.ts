/**
 * Trava de entrada do Vitest: recusa ambiente herdado de build ou deploy, antes de qualquer teste.
 *
 * O Vitest só define `NODE_ENV` quando ela falta. Se a suíte herda `NODE_ENV=production` (por exemplo, do mesmo
 * shell que rodou o build), o React perde `act`, o Vite troca os módulos nativos do Node por um vazio nos testes com
 * DOM e o controle do AbacatePay passa a exigir Redis. `VERCEL_ENV` também liga esse controle. São centenas de falhas
 * que não existem no produto. A trava recusa em vez de sobrescrever: quem herdou estas variáveis herdou também as
 * outras do build, e o conserto é separar os processos.
 */
export function assertTestEnvironment(env: Readonly<Record<string, string | undefined>>): void {
  const inherited: string[] = [];
  if (env.NODE_ENV !== undefined && env.NODE_ENV !== 'test') inherited.push('NODE_ENV');
  if (env.VERCEL_ENV) inherited.push('VERCEL_ENV');
  if (inherited.length === 0) return;
  throw new Error(
    `Ambiente de teste recusado: ${inherited.join(' e ')} veio de outra etapa (build, deploy ou shell). ` +
      'Esperado: NODE_ENV ausente ou "test" e VERCEL_ENV ausente. ' +
      'Rode os testes num processo separado, sem as variáveis do build. Ver docs/development/environment.md.',
  );
}
