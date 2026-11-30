/**
 * Trava central do destino de banco dos E2E (avaliada no `playwright.config.ts`, antes de qualquer spec).
 *
 * Specs de DEV/Preview leem `DATABASE_URL_DEV` ou `DATABASE_URL`; várias só comparavam a URL com
 * `DATABASE_URL_PROD` como texto, o que não protege nada quando a variável da Production não está definida, e uma
 * delas cai para `DATABASE_URL` se a de DEV faltar. Aqui o destino é decidido pelo REF do projeto Supabase na URL
 * (host ou usuário do pooler), não pela igualdade de strings:
 *
 *  - `DATABASE_URL` e `DATABASE_URL_DEV` NUNCA podem apontar para a Production;
 *  - `DATABASE_URL_PROD`, se definida, tem de ser a Production (senão uma spec "de Production" escreveria em outro
 *    banco achando que é o real);
 *  - a URL base continua conferida por cada spec de Production (algumas têm modo de Preview legítimo, com o banco
 *    do DEV; por isso a trava olha o BANCO, não a autorização).
 *
 * As specs `production-*` continuam exigindo a própria autorização e passam pela trava das trilhas
 * (`guardProtectedTrails`). Esta trava não libera nada: só recusa combinação perigosa.
 */
export const PRODUCTION_SUPABASE_REF = 'shlcbxawrxuaebazuiue';
export const DEV_SUPABASE_REF = 'pqhkirrszzpwezdaqrai';

export type DatabaseTarget = 'production' | 'dev' | 'loopback' | 'other' | 'invalid';

/** Variáveis que os E2E usam como banco de DEV/Preview: nunca a Production. */
export const NON_PRODUCTION_DATABASE_VARS = ['DATABASE_URL', 'DATABASE_URL_DEV'] as const;

export function databaseTarget(value: string): DatabaseTarget {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    // Sem URL legível não há como provar o destino: quem decide é o chamador (vazio é ignorado lá).
    return value.includes(PRODUCTION_SUPABASE_REF) ? 'production' : 'invalid';
  }
  const identity = `${url.hostname} ${decodeURIComponent(url.username)}`.toLowerCase();
  if (identity.includes(PRODUCTION_SUPABASE_REF)) return 'production';
  // Ref da Production escondido em outro lugar da URL (parâmetro, caminho) também conta como Production.
  if (value.includes(PRODUCTION_SUPABASE_REF)) return 'production';
  if (identity.includes(DEV_SUPABASE_REF)) return 'dev';
  if (['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)) return 'loopback';
  return 'other';
}

export function assertE2EDatabaseTargets(env: Readonly<Record<string, string | undefined>>): void {
  for (const name of NON_PRODUCTION_DATABASE_VARS) {
    const value = env[name]?.trim();
    if (value && databaseTarget(value) === 'production') {
      throw new Error(
        `${name} aponta para a Production: E2E de DEV/Preview nunca usam o banco real. Corrija a variável.`,
      );
    }
  }
  const production = env.DATABASE_URL_PROD?.trim();
  if (production && databaseTarget(production) !== 'production') {
    throw new Error('DATABASE_URL_PROD não aponta para o projeto da Production; nenhuma spec roda assim.');
  }
}
