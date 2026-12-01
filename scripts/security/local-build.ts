/** Build real em cópia sem arquivos .env e sem credenciais herdadas. */
import { spawn } from 'node:child_process';
import { cp, mkdir, symlink, lstat, writeFile, unlink, rm } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const target = path.join(root, 'dist/security-local/app');
const output = path.join(root, 'dist/security-local');
const CI_BUILD_HEAP_MB = 4096;
await mkdir(target, { recursive: true });
// Apaga a saída anterior ANTES de copiar. Sem isto, um build interrompido no
// meio (queda de energia, Ctrl+C) deixa `.next` truncado, o build seguinte o
// considera atualizado pelo cache do webpack e as verificações passam a rodar
// contra um artefato que não corresponde ao source. Observado em 2026-09-11:
// `.next/server/` ficou com 2 manifestos e `/api/health` respondeu 500 em vez
// de 401 — um "achado" que era corrupção de fixture, não do produto.
await rm(path.join(target, '.next'), { recursive: true, force: true });
const copied = [
  'src',
  'scripts/security',
  // Dependencies of the operator regression tests copied with src/security.
  // Explicit files only: never copy the whole scripts directory or .env files.
  'scripts/abacatepay-preflight-transport.ts',
  'scripts/abacatepay-preflight-catalog.sql',
  'scripts/abacatepay-release-validation.ts',
  'scripts/abacatepay-release-apply.ts',
  'scripts/abacatepay-pix-prod-apply.ts',
  'scripts/gate-b-containment.ts',
  'scripts/abacatepay-checkout-session.ts',
  'scripts/recovery-scheduled-backup.ts',
  'scripts/recovery-backup-alert.ts',
  // Núcleo da carga TUSS (só módulos do Node): o harness de desempenho da P14.4, em
  // scripts/security, o importa, e a checagem de tipos do build o precisa na cópia.
  'scripts/tiss/terminology/load-core.ts',
  // Next 16 type-checks imports in src tests copied into this isolated build.
  'scripts/delete-test-clinics-prod.ts',
  'scripts/check-migration-safety.ts',
  'scripts/prod-encrypted-backup.ts',
  'scripts/restore-test-result.ts',
  'scripts/load-test-guards.ts',
  'scripts/_local-bin.ts',
  'scripts/_env.ts',
  'scripts/reset-prod-data.ts',
  // Alvo declarado do db:migrate:prod (src/lib/operations/prod-migration-target.test.ts o importa).
  'scripts/prod-migration-target.ts',
  // Regras puras do monitor do piloto TISS (P15.8/P15.9): o teste em src/lib/operations as importa. O executor
  // (scripts/ops/tiss-pilot-monitor.ts, com o driver do banco) NÃO entra na cópia.
  'scripts/ops/tiss-pilot-monitor-rules.ts',
  // Migrador com limites de sessão (o ensaio scripts/security/migrate-session-limits-db.ts e o teste de
  // src/lib/operations o importam).
  'scripts/migrate-session-limits.ts',
  'scripts/abacatepay-live-catalog.ts',
  'scripts/release-archive.ts',
  'scripts/abacatepay-renewal-observation.ts',
  'scripts/abacatepay-sandbox-journal.ts',
  'scripts/abacatepay-vercel-env-audit.ts',
  'scripts/gate-b-composed-build.ts',
  'scripts/gate-b-synthetic-ci.ts',
  'scripts/gate-b-isolated-restore.ts',
  'scripts/run-signup-confirmation-e2e.ts',
  'e2e/preview-dev-runtime.ts',
  'e2e/vercel-bypass.ts',
  // Trava do destino de banco dos E2E (src/lib/operations/e2e-database-target.test.ts a importa).
  'e2e/database-target.ts',
  'package.json',
  'tsconfig.json',
  'next.config.ts',
  'postcss.config.mjs',
  'sentry.server.config.ts',
  'sentry.edge.config.ts',
];
for (const entry of copied) {
  // APAGA antes de copiar. `cp` MESCLA: um arquivo removido do `src` continuava
  // vivo na cópia para sempre, e o build isolado passava a compilar um source
  // que não existe mais. Observado em 2026-09-13: três `configuracoes/*/page.tsx`
  // excluídos meses antes quebraram o build com "has no exported member", num
  // repositório em que `pnpm typecheck` estava verde. É o MESMO risco que o
  // comentário do `.next` acima descreve — verificação contra artefato que não
  // corresponde ao source —, só que pela via do código-fonte.
  //
  // Em CI não acontecia (checkout limpo), o que torna o caso pior: só quebra na
  // máquina de quem desenvolve, e parece problema do código.
  await rm(path.join(target, entry), { recursive: true, force: true });
  await cp(path.join(root, entry), path.join(target, entry), { recursive: true });
}
// Presentation-only fixture, generated ONLY in the isolated copy. The public
// signup prefix retains its real middleware; HTTP doubles do not prove Auth/DB.
const planUiFixture = path.join(target, 'src/app/(app)/cadastro/qoro-billing-harness/page.tsx');
await mkdir(path.dirname(planUiFixture), { recursive: true });
await writeFile(
  planUiFixture,
  `import { PublicPage, SignupStage, PublicHeading } from '@/components/shared/signup-frame';
import { PlanSelectionForm } from '../plano/plan-selection-form';
import { DeferredSubscription } from '@/app/(app)/(shell)/configuracoes/assinatura/deferred-subscription';
import { PlanChangeForm } from '@/app/(app)/(shell)/configuracoes/assinatura/plan-change-form';
export default async function Harness({searchParams}:{searchParams:Promise<{billingState?:string}>}) {
  const {billingState}=await searchParams;
  if(billingState==='asaas-paid')return <PublicPage><PlanChangeForm
    current={{planId:'plan_synthetic',planName:'Clínica legada sintética',planCode:'clinica',priceAmount:'397.00',billingCycle:'monthly',billingStatus:'active',periodEnd:'2027-01-15T00:00:00Z',trialEndsAt:null}}
    plans={[]} activeUsers={1} activeDoctors={1} activeStaff={0} pending={null}
  /></PublicPage>;
  if(billingState?.startsWith('abacate-'))return <PublicPage><DeferredSubscription
    planName="Clínica sintética" amountMinor={39700} trialEndsAt="2026-11-08T12:00:00Z"
    trialActive={false} paid billingStatus="active" paidPeriodActive
    managementAvailable={billingState!=='abacate-unavailable'}
    contractId="11111111-1111-4111-8111-111111111111" accessUntil="2027-01-15T00:00:00Z"
    cancellationState={billingState==='abacate-cancelled'?'confirmed':'none'}
  /></PublicPage>;
  if(billingState==='processing'||billingState==='paused')return <PublicPage><DeferredSubscription
    planName="Clínica sintética" amountMinor={39700} trialEndsAt="2026-11-08T12:00:00Z"
    trialActive={false} paid={false} billingStatus="trial" paidPeriodActive={false}
    activationPending={billingState==='processing'} checkoutAvailable={billingState!=='paused'}
  /></PublicPage>;
  return <PublicPage><SignupStage step={3} trialFirst>
    <PublicHeading title="Escolha seu plano" lead="Harness sintético de apresentação" />
    <PlanSelectionForm />
  </SignupStage></PublicPage>;
}`,
);
// Copia o config de lint; os plugins são resolvidos pelo pacote eslint-config-next.
const lintConfig = path.join(target, 'eslint.config.mjs');
try {
  await unlink(lintConfig);
} catch (error) {
  if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
}
await cp(path.join(root, 'eslint.config.mjs'), lintConfig);
const modules = path.join(target, 'node_modules');
try {
  await lstat(modules);
} catch (error) {
  if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
  await symlink(
    path.join(root, 'node_modules'),
    modules,
    process.platform === 'win32' ? 'junction' : 'dir',
  );
}

// Allowlist do ambiente do SO. Nenhum segredo do shell ou .env.local entra no build.
const childEnv: NodeJS.ProcessEnv = { NODE_ENV: 'production' };
for (const key of [
  'PATH',
  'Path',
  'SystemRoot',
  'WINDIR',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'COMSPEC',
  'PATHEXT',
]) {
  if (process.env[key]) childEnv[key] = process.env[key];
}
Object.assign(childEnv, {
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: 'postgres://security:security@127.0.0.1:55439/security?sslmode=require',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55440',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_security',
  NEXT_PUBLIC_SENTRY_DSN: 'http://public@127.0.0.1:55441/1',
  CRON_SECRET: 'local-security-cron-fixture-not-a-real-secret',
  META_APP_SECRET: 'local-security-meta-fixture',
  META_WEBHOOK_VERIFY_TOKEN: 'local-security-meta-verify-fixture',
  ASAAS_WEBHOOK_TOKEN: 'local-security-asaas-fixture',
  SUPABASE_SECRET_KEY: 'security_bundle_canary_supabase_secret',
  GEMINI_API_KEY: 'security_bundle_canary_gemini_secret',
  ASAAS_API_KEY: 'security_bundle_canary_asaas_secret',
  ABACATEPAY_API_KEY: 'security_bundle_canary_abacatepay_secret',
  CRYPTO_SECRET_BACKEND: 'env',
  APP_BASE_URL: 'http://localhost:3217',
  // Public dummy pair, exclusively in this isolated build with synthetic backends.
  // https://developers.cloudflare.com/turnstile/troubleshooting/testing/
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
});
// Somente fixtures públicas/sintéticas; útil para reproduzir next start sem dotenv.
await writeFile(path.join(output, 'runtime-env.json'), JSON.stringify(childEnv, null, 2));
const log: string[] = [];
// O build frio do Next 15.5.28 excede o heap padrão (~2 GB) do Node no runner
// GitHub Actions. Aumenta apenas o heap deste processo filho; o teste, o lint
// e a allowlist de variáveis do build permanecem inalterados.
const buildNodeArgs = process.env.CI === 'true' ? [`--max-old-space-size=${CI_BUILD_HEAP_MB}`] : [];
const proc = spawn(
  process.execPath,
  [...buildNodeArgs, path.join(root, 'node_modules/next/dist/bin/next'), 'build', '--webpack'],
  {
    cwd: target,
    env: childEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
proc.stdout.on('data', (chunk: Buffer) => {
  const text = chunk.toString();
  log.push(text);
  process.stdout.write(text);
});
proc.stderr.on('data', (chunk: Buffer) => {
  const text = chunk.toString();
  log.push(text);
  process.stderr.write(text);
});
proc.on('error', (error) => {
  throw error;
});
const code = await new Promise<number>((resolve) =>
  proc.on('close', (value) => resolve(value ?? 1)),
);
await writeFile(path.join(output, 'build.log'), log.join(''));
// Next 15 pode encerrar com zero mesmo se o carregamento do ESLint falhar.
// Não tratar esse diagnóstico como build inteiramente validado.
const exitCode = code === 0 && /ESLint:/.test(log.join('')) ? 1 : code;
await writeFile(
  path.join(output, 'build-result.json'),
  JSON.stringify({ exitCode, completedAt: new Date().toISOString() }, null, 2),
);
process.exitCode = exitCode;
