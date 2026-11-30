'use client';

// Limite de erro da entrada (/login e /login/mfa). Quando o envio da Server Action não volta como resposta da
// ação (ex.: a regra `rate-limit-login` do firewall da Vercel negou o POST porque passaram de 20 tentativas por
// minuto a partir da mesma rede), o cliente do Next lança e cai aqui. A tela de login em si nunca é bloqueada
// (a regra só conta POST de credencial e de código), então a pessoa continua na Qoro, com o que fazer.
import { RouteError } from '@/components/shared/route-error';

const LOGIN_ERROR_TITLE = 'Não conseguimos concluir a entrada agora.';
const LOGIN_ERROR_DESCRIPTION =
  'Se várias pessoas da mesma rede estiverem entrando ao mesmo tempo, aguarde um minuto e tente de novo. Se continuar, recarregue a página.';

export default function LoginError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): React.JSX.Element {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas">
      <RouteError
        error={error}
        reset={reset}
        title={LOGIN_ERROR_TITLE}
        description={LOGIN_ERROR_DESCRIPTION}
      />
    </main>
  );
}
