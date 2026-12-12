// ESLint flat config (ESLint 9).
// Composes:
//   - Next.js Core Web Vitals and TypeScript flat configs
//   - eslint-plugin-boundaries (cross-context isolation — see docs/CONVENTIONS.md)
//   - eslint-config-prettier (turn off formatting rules — Prettier owns those)
//
// Anti-acoplamento contract enforced here:
//   context  -> only lib
//   lib      -> only lib
//   app      -> anything
//   component-> lib + component
//
// Override pontual permitido com:
//   // eslint-disable-next-line boundaries/element-types -- razão obrigatória
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import boundaries from 'eslint-plugin-boundaries';
import prettierConfig from 'eslint-config-prettier';

const config = [
  {
    ignores: [
      '.claude/worktrees/**',
      '.next/**',
      'node_modules/**',
      'dist/**',
      'build/**',
      'coverage/**',
      // Artefatos gerados pelo Playwright são necessários como evidência de E2E,
      // mas contêm bundles de terceiros minificados — não são código da aplicação.
      '.playwright/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },

  ...nextVitals,
  ...nextTs,

  // Preserve the React Hooks lint policy enforced before the Next 16 trial.
  // The new preset enables React Compiler rules across unchanged application code;
  // adopting those rules requires a separate, broader refactor.
  {
    rules: {
      // Existing flows deliberately force a full navigation after auth/payment.
      // This Next 16 rule was not part of the prior lint baseline.
      '@next/next/no-location-assign-relative-destination': 'off',
      'react-hooks/static-components': 'off',
      'react-hooks/use-memo': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/incompatible-library': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/globals': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/error-boundaries': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/set-state-in-render': 'off',
      'react-hooks/unsupported-syntax': 'off',
      'react-hooks/config': 'off',
      'react-hooks/gating': 'off',
    },
  },

  {
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'context', pattern: 'src/contexts/*', mode: 'folder' },
        { type: 'lib', pattern: 'src/lib/*', mode: 'folder' },
        { type: 'app', pattern: 'src/app/**', mode: 'file' },
        { type: 'component', pattern: 'src/components/*', mode: 'folder' },
      ],
      'boundaries/include': ['src/**/*.{ts,tsx}'],
    },
    rules: {
      'boundaries/element-types': [
        'error',
        {
          default: 'disallow',
          rules: [
            { from: 'context', allow: ['lib'] },
            { from: 'lib', allow: ['lib'] },
            { from: 'app', allow: ['context', 'lib', 'component', 'app'] },
            { from: 'component', allow: ['lib', 'component'] },
          ],
        },
      ],
      'boundaries/no-unknown': 'off',
      'boundaries/no-unknown-files': 'off',
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // Tests and config scripts can use console freely.
  {
    files: [
      '**/*.test.ts',
      '**/*.test.tsx',
      'scripts/**',
      'vitest.config.ts',
      'next.config.ts',
      'eslint.config.mjs',
    ],
    rules: {
      'no-console': 'off',
    },
  },

  // crypto.randomUUID só existe em CONTEXTO SEGURO (https/localhost) — em
  // client components quebra ao acessar via http://IP (dev na rede, mobile).
  // Use uuidv4() de @/lib/ui/uuid (fallback getRandomValues). Server code
  // (actions/route handlers, Node) pode continuar usando crypto.randomUUID.
  {
    files: ['src/components/**/*.{ts,tsx}', 'src/app/**/*.tsx'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'crypto',
          property: 'randomUUID',
          message:
            'crypto.randomUUID quebra em contexto não-seguro (http://IP). Use uuidv4() de "@/lib/ui/uuid".',
        },
      ],
    },
  },

  // C1 db guard #1: `postgres` driver may ONLY be imported by:
  //   - src/lib/db/index.ts (canonical pool factory for the app)
  //   - scripts/db-migrate-prod.ts, scripts/delete-test-clinics-prod.ts,
  //     scripts/reset-prod-data.ts and the P8 disposable load runners
  //     (each needs a dedicated one-shot connection against DATABASE_URL_PROD;
  //     src/lib/db is bound to env.DATABASE_URL at boot and can't target a
  //     different URL).
  // Anywhere else duplicates the pool -> connection leak + config drift.
  // Mirror this allowlist in scripts/arch-db-check.ts.
  {
    files: ['src/**/*.{ts,tsx}', 'scripts/**/*.ts'],
    ignores: [
      'src/lib/db/index.ts',
      'scripts/db-migrate-prod.ts',
      'scripts/delete-test-clinics-prod.ts',
      // P8: conexões one-shot exclusivamente contra PostgreSQL loopback criado
      // pelo próprio harness. Guardas recusam Preview/prod/DEV compartilhado.
      'scripts/load-test.ts',
      'scripts/load-test-seed-runner.ts',
      // Bootstrap do cluster temporário: loopback fixo e data_directory verificado.
      'scripts/security/tenant-isolation.ts',
      // Guarded DEV release operator; explicit fixed ref and frozen manifest.
      'scripts/security/abacatepay-dev-release.ts',
      // One-shot Pix migrator: exact DEV ref, pinned journal/hash and session lock.
      'scripts/abacatepay-pix-dev-apply.ts',
      'scripts/security/signup-regression.ts',
      // Mesmo bootstrap, para o harness de provisionamento O-6: cluster efêmero
      // sob o TEMP do SO, loopback fixo, migrations reais aplicadas em ordem.
      'scripts/security/scratch-schema.ts',
      // Loopback-only Auth/browser fixtures, using the isolated CLI project on
      // 55442. Dedicated pool closes on cleanup; no remote database accepted.
      'scripts/security/signup-local-backend.ts',
      'scripts/security/signup-local.integration.ts',
      'scripts/security/signup-browser.integration.ts',
      // Guarded Preview/DEV operator; synthetic resend.dev recipients only.
      'scripts/run-signup-recovery-dev.ts',
      // Guarded DEV operator (ADR-072, P1.3): carga one-shot da terminologia TUSS nas
      // tabelas globais tiss_*; exige --expected-ref do projeto e recusa prod. Conexão
      // própria porque o pooler do DEV leva ~10–16 s para conectar e o pool do app
      // desiste em 10 s.
      'scripts/tiss/terminology/load.ts',
      // Guarded DEV migrator (docs/convenios/aplicacao-0153.md): migrador do Drizzle numa
      // conexão única com lock_timeout/statement_timeout de sessão; recusa o pooler 6543.
      'scripts/db-migrate-dev-limited.ts',
      // Migrador guardado compartilhado (DEV e Production): só o tipo `Sql` do driver; a conexão é do chamador,
      // os limites são de sessão, conferidos e desfeitos com RESET.
      'scripts/migrate-session-limits.ts',
      // Reset operacional de pré-go-live: conexão one-shot explícita em
      // DATABASE_URL_PROD, backup obrigatório e confirmação fail-closed.
      'scripts/reset-prod-data.ts',
      // S5 (ancoragem das trilhas): operador SÓ LEITURA, transação READ ONLY sem SET de
      // sessão (serve pelo pooler 6543), URL própria em ANCHOR_DATABASE_URL (não herda o app).
      'scripts/security/audit-anchor.ts',
      // S5: prova operacional do selo diário NO DEV (recusa a Production; banco só leitura conferido).
      'scripts/ops/audit-seal-dev-proof.ts',
      // P15.8/P15.9: monitor do piloto TISS, operador SÓ LEITURA (cada bloco em transação READ ONLY, sem SET de
      // sessão; --expected-ref conferido contra a URL). Mesma entrada no scripts/arch-db-check.ts.
      'scripts/ops/tiss-pilot-monitor.ts',
      // Hotfix 0176: recuo guardado (transação com limites, --expected-ref, ensaio por padrão, conferência final
      // contra a impressão de antes) e o módulo de impressão digital, só leitura. Mesma entrada no arch-db-check.
      'scripts/security/feedback-0176-rollback.ts',
      'scripts/security/feedback-0176-state.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'postgres',
              message:
                'Direct postgres driver imports are forbidden outside src/lib/db/index.ts. Use { db, dbAdmin } from "@/lib/db" instead.',
            },
            {
              // C3 D33: o helper foi renomeado para distinguir cache (JWT) de fresh (DB).
              // Importar `requirePermission` é falsa garantia — escolha explícita entre
              // `requireCachedPermission` ou `requireFreshPermission`. Ver ADR-008.
              name: '@/lib/auth/tenant-context',
              importNames: ['requirePermission'],
              message:
                'requirePermission was renamed (D33). Use requireCachedPermission (JWT cache) or requireFreshPermission (DB-revalidated, mandatory for CRITICAL_ACTIONS). See ADR-008.',
            },
            {
              // C4 ADR-011: o placeholder de C3 foi REMOVIDO. Use:
              //   - idempotentMutation  (default para Server Actions mutativas)
              //   - auditedMutation     (raro: mutação sem idempotency)
              //   - superAdminAction    (ações cross-tenant do super_admin)
              name: '@/lib/auth/tenant-context',
              importNames: ['auditableAction'],
              message:
                'auditableAction was removed in C4. Use idempotentMutation (@/lib/idempotency/mutation), auditedMutation (@/lib/audit/mutation) or superAdminAction (@/lib/audit/super-admin). See ADR-011.',
            },
          ],
        },
      ],
    },
  },

  // C1 db guard #2: `dbAdmin` is admin-only (will bypass RLS in C2+).
  // Allowed: src/app/(admin)/, src/app/api/admin/, scripts/, src/lib/db/.
  // Forbidden: user-facing contexts, app routes, components, AND user-facing
  // API routes (everything under src/app/api/ that is NOT api/admin/).
  //
  // Coverage discovery (C1 audit): the original glob `src/app/(app)/**` did
  // NOT match route handlers under `src/app/api/...`. That meant a future
  // `src/app/api/patients/route.ts` could import dbAdmin and bypass RLS
  // silently. Added `src/app/api/**` to the block list, with
  // `src/app/api/admin/**` in ignores for the legitimate admin path.
  //
  // IMPORTANT: in ESLint flat config, later rule configs REPLACE earlier
  // ones for the same rule name. Since this block targets a subset of
  // guard #1's glob, we MUST repeat the `postgres` restriction here.
  {
    files: [
      'src/contexts/**/*.{ts,tsx}',
      'src/app/(app)/**/*.{ts,tsx}',
      'src/app/api/**/*.{ts,tsx}',
      'src/components/**/*.{ts,tsx}',
    ],
    ignores: [
      'src/app/api/admin/**/*.{ts,tsx}',
      // C4: cron worker route precisa de dbAdmin para passar pelas 3 TXs
      // do worker (TX1 reserve, TX3 finalize) sem RLS. TX2 (handler) usa
      // withTenant (RLS aplica). Inline allowlist documentada em ADR-011.
      'src/app/api/cron/**/*.{ts,tsx}',
      // C4: healthcheck precisa de dbAdmin para queries agregadas cross-tenant
      // (counts por tenant inteiro). Endpoint exige Bearer CRON_SECRET — não há
      // RLS bypass exposed externamente.
      'src/app/api/health/**/*.{ts,tsx}',
      // C13/ADR-025: webhook Asaas resolve a clínica cross-tenant por
      // asaas_payment_id (server-to-server, validado por token) e processa a
      // transição. Mesma justificativa dos crons. Só esta rota de webhook.
      'src/app/api/webhooks/asaas/**/*.{ts,tsx}',
      // ADR-069: private gateway tables have FORCE RLS/no tenant policies.
      // Exact paths only: authenticated secret+HMAC receiver, leased readback
      // processor, server-authorized tenant checkout, and pre-tenant saga.
      'src/app/api/webhooks/abacatepay/route.ts',
      'src/contexts/billing/internal/abacatepay-processing.ts',
      'src/contexts/billing/internal/deferred-checkout.ts',
      'src/contexts/onboarding/internal/signup-free-trial.ts',
      // ADR-069 C3: exact pre-tenant invitation/identity seams, locked and pinned.
      'src/contexts/onboarding/internal/signup-pilot-repository.ts',
      'src/contexts/onboarding/internal/signup-pilot.ts',
      // C14: read-models de "candidatos" (Scheduling/Financial são donos da regra
      // de "quem recebe") + repository da fila proativa fazem scan cross-tenant
      // read-only (sem PII, bound por LIMIT); writes per-clínica seguem em
      // withTenant. Mesma justificativa dos crons C9/C13 — também na allowlist do
      // arch:db-check. Só estes 3 arquivos.
      'src/contexts/scheduling/reminder-candidates.ts',
      'src/contexts/financial/dunning-candidates.ts',
      // Convênios P7.4: scan "convênio sem guia" (só ids + estado do evento, LIMIT);
      // processamento por atendimento em withTenant. Também no arch:db-check.
      'src/contexts/health-insurance/billing-gap-candidates.ts',
      'src/contexts/ai-agent/proactive-jobs/infra/repository.ts',
      // ADR-049 1.3b: mesma forma, para o sinal. `deposit-candidates` é o
      // read-model do Scheduling ("quem ainda pode ser cobrado"); `deposit-scan`
      // lê as clínicas que ligaram a política — tabela do próprio Payments, sem
      // clinic_id de request. Ambos read-only, bound por LIMIT; a cobrança em si
      // volta para withTenant. Também na allowlist do arch:db-check.
      'src/contexts/scheduling/deposit-candidates.ts',
      'src/contexts/payments/internal/deposit-scan.ts',
      // ADR-049 1.3: varredura de holds vencidos. Read-only cross-tenant, bound
      // por LIMIT; o CANCELAMENTO de cada agendamento volta para withTenant e passa
      // pela máquina de estados congelada (applyTransition).
      'src/contexts/scheduling/internal/deposit-hold.ts',
      // WAIT-001: mesma forma — o SCAN de ofertas de lista de espera vencidas é
      // cross-tenant e devolve só ids; a liberação/repasse de cada uma roda em
      // withTenant, sob RLS. O privilégio descobre o trabalho, não o executa.
      'src/contexts/scheduling/waitlist-expiry.ts',
      // F1 onboarding: clinic_invites é global-protected (entidade PRÉ-clínica, sem
      // clinic_id de tenant). Resolução de token (/join público), transições guardadas
      // por version e a saga de provisionamento rodam via dbAdmin/BYPASSRLS. Mesma
      // justificativa dos read-models acima — também na allowlist do arch:db-check.
      'src/contexts/onboarding/internal/invites.ts',
      'src/contexts/onboarding/internal/saga.ts',
      // ADR-060 (O-2a): signup_sessions é global pré-tenant, como clinic_invites —
      // nasce ANTES de existir clínica, então não há GUC de tenant para withTenant
      // setar. A tabela tem RLS ENABLE+FORCE SEM NENHUMA POLICY, grant só a
      // service_role e REVOKE explícito de anon/authenticated (migration 0096).
      'src/contexts/onboarding/internal/signup-session.ts',
      // Code verification and delivery ledger are GLOBAL PROTECTED pre-tenant
      // (0134), with FORCE RLS/no policies. Exact cookie/epoch CAS and signed
      // provider events guard these paths; they cannot grant a tenant/profile.
      'src/contexts/onboarding/internal/signup-email-code-repository.ts',
      'src/contexts/onboarding/internal/signup-email-delivery.ts',
      // Auth proof after the database code reservation; no direct SQL import.
      'src/contexts/onboarding/internal/signup-email-code.ts',
      // Single-use recovery grants: exact verified identity, per-user credential
      // writer exclusion and no billing/provisioning. Same GLOBAL PROTECTED boundary.
      'src/contexts/onboarding/internal/signup-recovery.ts',
      // Operator-only restoration of an approved pre-tenant snapshot; no public route.
      'src/contexts/onboarding/internal/signup-draft-snapshot.ts',
      // ADR-060 §1.c.1: as quatro perguntas escrevem na MESMA tabela global
      // pré-tenant. Mesma justificativa do irmão acima — `withTenant` não tem
      // GUC de tenant para setar numa linha que nasce antes de existir clínica.
      'src/contexts/onboarding/internal/signup-answers.ts',
      // ADR-062 O-3b.3: ownership do mesmo signup_sessions global prÃ©-tenant.
      // O draft verificado ainda nÃ£o tem clinic_id; RLS FORCE sem policy e grant
      // exclusivo a service_role mantÃªm a fronteira atÃ© o provisionamento.
      'src/contexts/onboarding/internal/signup-draft.ts',
      // O-5 (0103): intenção de assinatura no MESMO signup_sessions pré-tenant.
      // O draft verificado ainda não tem clinic_id; a reserva precisa acontecer
      // antes de existir tenant, então não há GUC para withTenant setar. RLS FORCE
      // sem policy e grant exclusivo a service_role seguem sendo a fronteira.
      'src/contexts/onboarding/internal/signup-billing.ts',
      // O-6: provisionamento a partir do cadastro pré-tenant. Lê/apaga
      // signup_sessions e cria o tenant na MESMA tx — irmão da saga de convite.
      'src/contexts/onboarding/internal/signup-provision.ts',
      // Reabrir a clínica depois de reativar a assinatura. `clinics` só tem UPDATE
      // para super_admin: dentro de withTenant o UPDATE casa ZERO linhas (medido
      // em 28/09) e a clínica pagava continuando bloqueada. Comando estreito: só
      // `cancelled` → `active`, e só com billing ativo e reativação como último
      // evento do histórico. Mesmo padrão de session-epoch.ts.
      'src/contexts/billing/internal/clinic-status.ts',
      // O-3b (22/09/2026): o e-mail de confirmação passou a ser NOSSO. Emitir o
      // token de confirmação é `auth.admin.generateLink`, que só existe na Admin
      // API — a chave anônima não a alcança, e não há caminho de menor
      // privilégio para isso. Exceção MAIS ESTREITA que as vizinhas: este módulo
      // não abre banco nenhum (nada de dbAdmin), só fala com o GoTrue e com o
      // Resend. Por isso ele não entra na allowlist do arch:db-check.
      'src/contexts/onboarding/internal/signup-confirmation-email.ts',
      // Esqueci a senha (29/09/2026): o token de recovery vem de
      // `auth.admin.generateLink`, que só existe na Admin API. Mesma exceção
      // estreita do e-mail de cadastro: só GoTrue e Resend, nenhum banco.
      'src/contexts/identity/internal/password-reset-email.ts',
      // Aviso de encerramento da conta de pagamento (07/10/2026): o e-mail do dono
      // vive no Auth (D7) e só a Admin API o lê. Exceção estreita: somente
      // `getUserById` dos donos que a RLS devolveu; nenhuma escrita, nenhum banco.
      'src/contexts/identity/internal/owner-contacts.ts',
      // Cadastro self-service: estes pontos executam transicoes Auth que
      // nao existem no client comum. Todos derivam user/ref do banco ou de um
      // grant assinado e usam CAS antes de instalar a senha.
      'src/contexts/onboarding/internal/signup-auth-admin.ts',
      'src/app/api/signup/sessions/continue/route.ts',
      // Destinatário autenticado pelo OTP: identidade autoritativa, ownership
      // do draft e CAS compartilhado precedem a única instalação da senha.
      'src/app/api/signup/password/route.ts',
      'src/app/(app)/reset-password/actions.ts',
      // Fase 2 (ADR-032): convite de funcionário cria auth user (inviteUserByEmail via
      // createAdminClient) + insere profile via dbAdmin — profiles não tem INSERT p/
      // authenticated (D31). Mesma justificativa da saga de onboarding.
      'src/contexts/identity/internal/members.ts',
      // I-2 (ADR-039): ciclo de vida de membro aceito (desativar/reativar/trocar role/
      // override). Escrita ADMINISTRATIVA em profiles/overrides — a autorização já
      // aconteceu no gate; profiles/overrides não têm UPDATE p/ authenticated (D31 /
      // I-13). Escopo defensivo por clinic_id (V1.2). Irmão de members.ts.
      'src/contexts/identity/internal/lifecycle.ts',
      // T-ORI-03: uma leitura só (o e-mail convidado já é de alguém da equipe, em qualquer clínica?).
      // A pergunta atravessa clínicas; nenhuma escrita por dbAdmin.
      'src/contexts/identity/internal/partner-seats.ts',
      // T-PAR-02: o aceite é pré-tenant (quem abre o link não é de clínica nenhuma). Admin API só
      // para criar a conta sem senha, gerar o código e marcar o parceiro; dbAdmin lê pelo hash do
      // token ou pelo próprio user_id e grava só por `parceiro_convite_aceitar`.
      'src/contexts/identity/internal/partner-accept.ts',
      // N-16: o cron `invites-cleanup` remove a conta que o convite criou e ninguém usou. A varredura
      // atravessa clínicas e usa a Admin API; só apaga com a marca de origem e audita na mesma tx.
      'src/contexts/identity/internal/partner-reconcile.ts',
      // Credencial profissional: profiles não tem UPDATE para authenticated (D31).
      // A action já provou o ator; o comando fixa id+clinic_id, as colunas permitidas
      // e a auditoria na mesma tx. Irmão do lifecycle e do perfil da clínica.
      'src/contexts/identity/internal/professional-credential.ts',
      // R45 (convênios): a exportação em segundo plano age em nome de quem pediu; a
      // permissão efetiva dessa pessoa (effective_permissions_v lê role_permissions, que
      // authenticated não vê) é conferida aqui, só leitura, escopo fixo usuário+clínica.
      'src/contexts/health-insurance/internal/delegation-permission.ts',
      // S6-A (requisito 41 da ANS, 0173): `user_identity_documents` é só do service_role
      // (RLS forçada sem política). Comando estreito: a action confere a permissão antes;
      // tudo preso a clinicId + memberId, com a trilha na mesma transação. Mesma entrada
      // da allowlist do arch:db-check.
      'src/contexts/health-insurance/internal/user-document-service.ts',
      // I-11a (0042): auditoria de login roda por service_role (dbAdmin), não mais por
      // anon via PostgREST. record_login_attempt é SECURITY DEFINER (D9); dbAdmin tem
      // EXECUTE. Ponto ÚNICO e privilegiado — best-effort, nunca bloqueia o login.
      'src/lib/auth/login-audit.ts',
      // Perfil da clínica (tenant-facing): clinics UPDATE é super_admin via RLS
      // (0001/S5) → a escrita do tenant roteia por dbAdmin+audit aqui, com
      // colunas fixas e WHERE id=clinicId (do request). Irmão do connection-store.
      'src/contexts/tenancy/internal/profile-core.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'postgres',
              message:
                'Direct postgres driver imports are forbidden outside src/lib/db/index.ts. Use { db, dbAdmin } from "@/lib/db" instead.',
            },
            {
              // F-01: `db` (runtime pool) bypassa RLS quando usado SEM withTenant
              // (o role de conexão tem BYPASSRLS; FORCE não cobre BYPASSRLS).
              // Contexts/app NUNCA importam o valor `db` — usam withTenant
              // (@/lib/db/tenant). `dbAdmin`/`dbWorker` são admin/worker only.
              // (`type Tx`/`type Db` são nomes diferentes e seguem permitidos.)
              name: '@/lib/db',
              importNames: ['db', 'dbAdmin', 'dbWorker'],
              message:
                'db/dbAdmin/dbWorker bypassam RLS fora de withTenant. Em contexts/app use withTenant (@/lib/db/tenant). dbAdmin/dbWorker só em scripts/, api/admin/, api/cron/, api/health/, (admin)/. Ver ADR-007 (F-01).',
            },
            {
              // C3: createAdminClient usa SUPABASE_SECRET_KEY e bypassa RLS via service_role.
              // Mesma allowlist que dbAdmin (scripts/, api/admin/, (admin)/) — sem server-only
              // no módulo porque scripts CLI precisam importar fora do Next bundler.
              name: '@/lib/auth/supabase-admin',
              importNames: ['createAdminClient'],
              message:
                'createAdminClient bypasses RLS (service_role). Only use inside scripts/, src/app/api/admin/, or src/app/(admin)/. See ADR-008.',
            },
            {
              // C3 D33 (repetida aqui por causa do "later configs REPLACE" do flat config).
              name: '@/lib/auth/tenant-context',
              importNames: ['requirePermission'],
              message:
                'requirePermission was renamed (D33). Use requireCachedPermission (JWT cache) or requireFreshPermission (DB-revalidated, mandatory for CRITICAL_ACTIONS). See ADR-008.',
            },
            {
              // C4 ADR-011 (repetida aqui por causa do "later configs REPLACE").
              name: '@/lib/auth/tenant-context',
              importNames: ['auditableAction'],
              message:
                'auditableAction was removed in C4. Use idempotentMutation (@/lib/idempotency/mutation), auditedMutation (@/lib/audit/mutation) or superAdminAction (@/lib/audit/super-admin). See ADR-011.',
            },
          ],
        },
      ],
    },
  },

  // C4 guard: events.ts pertence ao CATÁLOGO (registerEventSchema). Importar
  // do handler REGISTRY confunde producer/consumer split (ADR-011 §6). Handlers
  // vivem em <context>/internal/handlers/* e SÓ o boot file do cron os importa.
  // HIGH-10: events.ts NÃO pode usar z.date()/z.bigint()/z.nan() — payloads
  // precisam ser JSON-safe (Date/BigInt/NaN não sobrevivem JSON.stringify).
  // Use `z.string().datetime()` para timestamps, `z.string()` para BigInt.
  {
    files: ['src/contexts/*/events.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/lib/outbox/registry',
              message:
                'events.ts pertence ao catalog (registerEventSchema), não ao handler registry. Handlers vivem em <context>/internal/handlers/*. ADR-011 §6.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name='z'][callee.property.name='date']",
          message:
            'z.date() em events.ts gera Date no payload — quebra JSON-safety (assertJsonSafe rejeita) e hash-stability. Use z.string().datetime() (ISO string). ADR-011 §27.',
        },
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name='z'][callee.property.name='bigint']",
          message:
            'z.bigint() em events.ts gera BigInt no payload — quebra JSON-safety. Use z.string() representando o número. ADR-011 §27.',
        },
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.name='z'][callee.property.name='nan']",
          message: 'z.nan() em events.ts é nonsense — NaN não sobrevive JSON. ADR-011 §27.',
        },
        {
          selector: "NewExpression[callee.name='Date']",
          message:
            'new Date() em events.ts? Schema deve descrever wire format (string), não runtime type. Use z.string().datetime(). ADR-011 §27.',
        },
      ],
    },
  },

  // CRITICAL-03 / C4 guard: handlers (src/contexts/*/internal/handlers/**) NÃO
  // podem importar `db` ou `dbAdmin` diretamente — o `tx` recebido em
  // HandlerCtx já é o caminho RLS-correto (withTenant authenticated). Importar
  // db direto bypassa RLS e quebra atomicidade com worker TXs.
  {
    files: ['src/contexts/*/internal/handlers/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/lib/db',
              importNames: ['db', 'dbAdmin', 'dbWorker'],
              message:
                'Handlers DEVEM usar ctx.tx recebido em HandlerCtx — esse já é o tx do worker (withTenant authenticated, RLS aplica). Importar db/dbAdmin/dbWorker bypassa boundary tenant + quebra at-least-once dedup. ADR-011 §26.',
            },
          ],
        },
      ],
    },
  },

  // C3 auth guard: forbid `supabase.auth.getSession()` everywhere in src/.
  // `getSession()` trusts the cookie WITHOUT verifying signature server-side
  // (unsafe against tampering). Force `getUser()` (or our wrapper
  // `getCurrentUser()` / `requireUser()`), which round-trips to Supabase Auth
  // and validates the JWT signature. See ADR-008 + plano C3 v6.
  //
  // Uses no-restricted-syntax (different rule than no-restricted-imports),
  // so this block does NOT clobber the earlier no-restricted-imports configs.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.property.name='getSession'][callee.object.type='MemberExpression'][callee.object.property.name='auth']",
          message:
            'supabase.auth.getSession() trusts the cookie without validating signature. Use getUser() (or our wrapper getCurrentUser/requireUser) instead. See ADR-008.',
        },
        // C4 ADR-011: there is no event bus. The ONLY emitter is publishEvent
        // from @/lib/outbox/publish. Catching the *names* prevents drift via
        // copy-paste from external examples.
        {
          selector: "Identifier[name='emitEvent']",
          message:
            'There is no emitEvent. Use publishEvent(tx, ...) from @/lib/outbox/publish — the only cross-context emitter. See ADR-011.',
        },
        {
          selector: "MemberExpression[object.name='eventBus']",
          message:
            'There is no eventBus. Use publishEvent(tx, ...) from @/lib/outbox/publish — the only cross-context emitter. See ADR-011.',
        },
        {
          selector: "Identifier[name='auditableAction']",
          message:
            'auditableAction was removed in C4. Use idempotentMutation (@/lib/idempotency/mutation), auditedMutation (@/lib/audit/mutation) or superAdminAction (@/lib/audit/super-admin). See ADR-011.',
        },
      ],
    },
  },

  prettierConfig,
];

export default config;
