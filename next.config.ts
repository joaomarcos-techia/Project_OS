import { withSentryConfig } from '@sentry/nextjs';
// Side-effect import: validates env vars at the very start of any build/dev.
// If env is invalid, build fails with a clear Zod message before Next does anything.
import './src/lib/env';

import type { NextConfig } from 'next';

import { buildContentSecurityPolicy } from './src/lib/http/content-security-policy';
import { AUTH_CONFIRM_CONTENT_SECURITY_POLICY } from './src/lib/http/auth-confirm-security';
import { SIGNUP_RECOVERY_CONTENT_SECURITY_POLICY } from './src/lib/http/signup-recovery-bridge';
import { CLINIC_LOGO_ACTION_BODY_SIZE_LIMIT } from './src/lib/storage/clinic-logo-policy';

/** Arquivos do validador XSD TISS lidos do disco em tempo de execução (P9.2). */
export const TISS_XSD_TRACE_FILES = [
  './node_modules/xmllint-wasm/package.json',
  './node_modules/xmllint-wasm/xmllint-node.js',
  './node_modules/xmllint-wasm/xmllint.wasm',
  './src/contexts/health-insurance/tiss/schemas/4.03.00/*',
];
/** Rotas (e páginas com server actions) que validam XML TISS. */
// As telas de Convênios moraram em /financeiro/convenios e passaram para /convenios: as AÇÕES que
// validam XML (exportar lote, XML do recurso, documento da solicitação) rodam na função da página
// em /convenios/**, que também precisa do motor. Sem ele, o validador fica indisponível nela.
export const TISS_XSD_ROUTES = [
  '/api/health/tiss-xsd',
  '/financeiro/convenios/**',
  '/convenios/**',
];

/** Política base, exportada para o teste de não-regressão do Embedded Signup. */
export const CONTENT_SECURITY_POLICY = buildContentSecurityPolicy(
  undefined,
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
);

export const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.NODE_ENV === 'development' && process.env.E2E_SIGNUP_WRITE === '1'
    ? {
        // O fluxo real compila páginas e handlers suficientes para ultrapassar
        // os 60 s/5 entries padrão do dev server em máquinas frias. Manter as
        // entradas somente no runner destrutivo evita recompilações que gastam
        // o timeout do cenário; Preview e desenvolvimento normal não mudam.
        onDemandEntries: { maxInactiveAge: 15 * 60 * 1000, pagesBufferLength: 64 },
      }
    : {}),
  experimental: {
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    // O upload de logo aceita 4 MB. A margem cobre o envelope multipart sem
    // ultrapassar o teto de 4,5 MB das Vercel Functions.
    serverActions: { bodySizeLimit: CLINIC_LOGO_ACTION_BODY_SIZE_LIMIT },
  },
  // Evita que o dev server bloqueie recursos Next quando a suíte E2E usa
  // 127.0.0.1 em vez de localhost. Esta opção só é aplicada em desenvolvimento.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // Promoted from `experimental.typedRoutes` in Next 15.5 (no longer experimental).
  typedRoutes: true,
  // p-limit (usado pelo outbox worker) declara o subpath import Node `#async_hooks`
  // no seu package.json `imports`, que o webpack do Next NÃO resolve
  // ("Can't resolve '#async_hooks'") — quebrava `next build` e a rota
  // /api/cron/outbox em dev. Externalizar faz o Next usar require nativo do Node,
  // que resolve o subpath. Não altera lógica de C4 — só estratégia de bundling.
  // @react-pdf/renderer (C7) usa o reconciler React + yoga-layout (WASM) — pesado
  // e incompatível com bundling do Next. Externalizar mantém o render server-side
  // (Node runtime) sem inflar o bundle nem quebrar o build.
  // xmllint-wasm (P9.2, D7): o validador XSD TISS sobe um worker_thread a partir do
  // arquivo do pacote e lê o `.wasm` ao lado dele; empacotado pelo webpack, perderia os dois.
  serverExternalPackages: ['p-limit', '@react-pdf/renderer', 'xmllint-wasm'],
  // O motor XSD é carregado por caminho em tempo de execução (não por import estático),
  // então o rastreamento de arquivos da Vercel não o enxergaria sozinho: o worker, o
  // `.wasm` e os XSD oficiais (com o MANIFEST de SHA-256) entram explicitamente em cada
  // rota que valida XML TISS. Sem eles, o validador fica indisponível e a exportação é
  // RECUSADA (fail closed); a rota /api/health/tiss-xsd prova a presença no build.
  outputFileTracingIncludes: Object.fromEntries(
    TISS_XSD_ROUTES.map((route) => [route, TISS_XSD_TRACE_FILES]),
  ),
  // ADR-031 (redução de telas): rotas de form/nível de navegação aposentadas —
  // criação/assinatura viraram Drawer/Dialog com query param deep-linkable.
  // Redirects centralizados aqui para links salvos não quebrarem.
  async redirects() {
    return [
      { source: '/pacientes/novo', destination: '/pacientes?novo=1', permanent: false },
      {
        source: '/pacientes/:id/prontuarios',
        destination: '/pacientes/:id?tab=prontuarios',
        permanent: false,
      },
      {
        source: '/pacientes/:id/prontuarios/:pid/assinar',
        destination: '/pacientes/:id/prontuarios/:pid?assinar=1',
        permanent: false,
      },
      {
        source: '/financeiro/lancamentos/novo',
        destination: '/financeiro?novo=1',
        permanent: false,
      },
    ];
  },
  // Keeps the accented address visible while the page lives in an ASCII folder. afterFiles
  // rewrite: applied after the middleware (session already decided), without running it again.
  async rewrites() {
    return [{ source: '/documenta%C3%A7%C3%A3o/:path*', destination: '/documentacao/:path*' }];
  },
  // C16 (FASE 10) — security headers.
  //
  // 2026-09-10 (auditoria, item 10): a CSP saiu de Report-Only e passa a
  // BLOQUEAR. Report-Only não impedia exfiltração — `connect-src https: wss:`
  // deixava qualquer script mandar prontuário para qualquer host TLS, e o
  // navegador só reclamava no console. A política agora nomeia as origens
  // (Supabase, SDK do Facebook) e não tem mais `'unsafe-eval'`; o racional e o
  // que ficou de fora estão em src/lib/http/content-security-policy.ts.
  async headers() {
    // `vercel.live` é liberado somente em Preview para o Vercel Toolbar. Em
    // Production a origem continua ausente.
    const csp = buildContentSecurityPolicy(
      process.env.VERCEL_ENV,
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      process.env.NODE_ENV,
    );
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
      {
        // A ponte recebe bearer no fragmento e o move para POST. O catch-all
        // acima não pode substituir sua CSP por `unsafe-inline` nem reativar
        // Referer; esta entrada posterior é a política efetivamente servida.
        source: '/auth/confirm',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Content-Security-Policy', value: AUTH_CONFIRM_CONTENT_SECURITY_POLICY },
          { key: 'Cache-Control', value: 'no-store, private, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      {
        // O convite de parceiro também recebe o token no fragmento.
        source: '/parceiro/convite',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store, private, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      {
        // A retomada também recebe segredo no fragmento. A regra específica
        // posterior preserva os hashes exatos da ponte e impede Referer.
        source: '/cadastro/retomar',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Content-Security-Policy', value: SIGNUP_RECOVERY_CONTENT_SECURITY_POLICY },
          { key: 'Cache-Control', value: 'no-store, private, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: 'qoro-1v',

  project: 'qoro',

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: '/monitoring',

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  },
});
