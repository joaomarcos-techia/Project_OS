/**
 * Deployment Protection da Vercel responde 302 para `vercel.com/sso-api` em
 * qualquer request não autenticado — inclusive os do Playwright, que então
 * capturaria a tela de SSO no lugar da aplicação.
 *
 * O bypass de automação troca a sessão SSO por um header. O header acompanha
 * todas as requests do contexto Playwright e também funciona em `fetch` do
 * Node. Não pedimos o cookie de bypass: essa opção responde com redirect para
 * a mesma URL e `fetch` não mantém o cookie, criando um loop antes do probe.
 * Sem `VERCEL_AUTOMATION_BYPASS_SECRET` isto devolve `{}` e localhost continua
 * igual.
 */
import type { BrowserContext } from '@playwright/test';

export function vercelBypassHeaders(): Record<string, string> {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!secret) return {};
  return {
    'x-vercel-protection-bypass': secret,
    // Sem a barra da Vercel (vercel.live) no Preview: ela dispara POST /login/validate, OPTIONS e HEAD em /login a
    // cada carga. Até 30/11 a regra `rate-limit-login` do firewall contava tudo em /login* e negava o 4º login
    // seguido com o 403 genérico da Vercel; desde 30/11 ela conta só POST em /login e /login/mfa (20/min por IP,
    // inalterado). O header continua para o E2E medir só o tráfego do app.
    'x-vercel-skip-toolbar': '1',
  };
}

/** Aplica o bypass só ao Preview; nunca envia esse segredo ao Asaas ou a outro host. */
export async function installVercelBypassForOrigin(
  context: BrowserContext,
  origin: string,
): Promise<void> {
  const headers = vercelBypassHeaders();
  if (Object.keys(headers).length === 0) return;
  await context.route(`${origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), ...headers } }),
  );
}
