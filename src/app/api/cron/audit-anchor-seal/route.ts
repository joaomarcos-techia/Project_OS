/**
 * S5 — cron DIÁRIO do selo das trilhas de auditoria (`runDailySeal`): refaz os últimos dias selados (divergência =
 * alerta), encadeia os dias novos, sela com carimbo RFC 3161 de terceiro conferido em JS, guarda no bucket privado
 * `audit-seals` e envia a segunda cópia por e-mail (`AUDIT_SEAL_COPY_TO`, fora da administração da plataforma).
 *
 * Banco: SÓ LEITURA (`BEGIN READ ONLY` por consulta; nada de `SET` de sessão no pooler). Desligado por padrão
 * (`AUDIT_ANCHOR_SEAL_ENABLED`): ligar só depois de criar o bucket privado e configurar a cópia.
 */
import { recordHeartbeat } from '@/lib/cron-heartbeat';
import { dbAdmin } from '@/lib/db';
import type { AnchorQuery } from '@/lib/db/audit-anchor';
import { dailySealCopyText, runDailySeal, type DailySealFile } from '@/lib/db/audit-anchor-daily';
import { requestVerifiedTimeStamp } from '@/lib/db/audit-anchor-tsp';
import { sendTransactionalEmail } from '@/lib/email/resend';
import { env } from '@/lib/env';
import { withCron } from '@/lib/http/cron';
import { logger } from '@/lib/observability/logger';
import { metrics } from '@/lib/observability/metrics';
import { supabaseAuditSealStore } from '@/lib/storage/audit-seals';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const JOB = 'audit-anchor-seal';
const DEFAULT_TSA = ['http://timestamp.digicert.com', 'http://timestamp.sectigo.com'];

const readOnlyQuery: AnchorQuery = async (text, params) =>
  (await dbAdmin.$client.begin('read only', (tx) =>
    tx.unsafe(text, params as never[]),
  )) as unknown as ReadonlyArray<Record<string, unknown>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

async function emailCopy(file: DailySealFile): Promise<void> {
  const to = env.AUDIT_SEAL_COPY_TO?.trim();
  if (!to || !EMAIL.test(to)) throw new Error('segunda cópia sem destino válido configurado');
  const text = dailySealCopyText(file);
  await sendTransactionalEmail({
    to,
    subject: `Qoro — selo diário da trilha de auditoria (${file.day})`,
    text,
    html: `<pre style="white-space:pre-wrap;font-family:monospace">${text
      .replace(/&/gu, '&amp;')
      .replace(/</gu, '&lt;')
      .replace(/>/gu, '&gt;')}</pre>`,
    idempotencyKey: `audit-seal:${file.day}`,
  });
}

export const GET = withCron(
  { job: JOB, route: JOB, errorEvent: 'cron.audit_anchor_seal.error' },
  async () => {
    if (!env.AUDIT_ANCHOR_SEAL_ENABLED) {
      await recordHeartbeat(JOB, 'skipped', { reason: 'disabled' });
      return Response.json({ ok: true, status: 'disabled' });
    }
    // Na Production, a flag sozinha não liga: falta o GO do release TISS (dado real só depois do rollout aprovado).
    if (env.VERCEL_ENV === 'production' && !env.AUDIT_ANCHOR_SEAL_PRODUCTION_GO) {
      await recordHeartbeat(JOB, 'skipped', { reason: 'awaiting_production_go' });
      return Response.json({ ok: true, status: 'awaiting_production_go' });
    }
    const tsaUrls = (env.AUDIT_ANCHOR_TSA_URLS ?? DEFAULT_TSA.join(','))
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    const outcome = await runDailySeal({
      query: readOnlyQuery,
      ...supabaseAuditSealStore(),
      copy: emailCopy,
      timestamp: (url, digest) => requestVerifiedTimeStamp(url, digest),
      tsaUrls,
      now: new Date(),
    });

    if (outcome.divergences.length > 0) {
      // Alteração retroativa num dia já selado: é o sinal que o S5 existe para dar.
      metrics.emit('audit.anchor.divergence', {
        count: outcome.divergences.length,
        days: outcome.divergences.map((d) => `${d.trail}:${d.day}`).join(','),
      });
      logger.error('audit.anchor.divergence', {
        divergences: outcome.divergences.map((d) => ({
          trail: d.trail,
          day: d.day,
          storedCount: d.storedCount,
          currentCount: d.currentCount,
        })),
      });
    }
    if (outcome.status === 'failed') {
      metrics.emit('audit.anchor.seal_failed', {
        reason: outcome.reason,
        tsaFailures: outcome.tsaFailures.length,
      });
      await recordHeartbeat(JOB, 'error', {
        reason: outcome.reason,
        divergences: outcome.divergences.length,
      });
      return Response.json(
        { ok: false, status: outcome.status, reason: outcome.reason },
        { status: 500 },
      );
    }
    if (outcome.status === 'sealed' && (outcome.copyFailed || outcome.tsaFailures.length > 0)) {
      metrics.emit('audit.anchor.seal_degraded', {
        copyFailed: outcome.copyFailed,
        tsaFailures: outcome.tsaFailures.length,
      });
    }
    const healthy = outcome.divergences.length === 0;
    await recordHeartbeat(JOB, healthy ? 'success' : 'error', {
      status: outcome.status,
      day: outcome.day,
      divergences: outcome.divergences.length,
      ...(outcome.status === 'sealed'
        ? { tokens: outcome.tokens, copyFailed: outcome.copyFailed, days: outcome.days }
        : {}),
    });
    return Response.json(
      {
        ok: healthy,
        status: outcome.status,
        day: outcome.day,
        divergences: outcome.divergences.length,
      },
      { status: healthy ? 200 : 500 },
    );
  },
);
