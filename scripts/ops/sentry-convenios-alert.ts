/**
 * P12.6 — alerta do Sentry para Convênios e a prova de que ele dispara, num comando só. NÃO roda sem a credencial: o
 * token (escopos mínimos `alerts:write`, `project:read`, `org:read`) entra só pela variável `SENTRY_ALERTS_TOKEN` do
 * processo (segredo; nunca em commit, comentário ou log). O DSN NÃO é token administrativo e nunca é usado como um: ele
 * só envia o evento sintético (`SENTRY_TEST_DSN`, um DSN completo do projeto).
 *
 *   SENTRY_ALERTS_TOKEN=... SENTRY_TEST_DSN=... npx tsx scripts/ops/sentry-convenios-alert.ts
 *
 * API: o Sentry aposentou a API de regras por projeto (`/projects/{org}/{project}/rules/` responde 404 desde 2026);
 * alertas agora são *workflows* da organização ligados a *detectors* (Monitors & Alerts). O script:
 * 1. confere o projeto e acha o detector "Issue Stream" dele;
 * 2. cria (ou reaproveita, pelo NOME exato; nunca altera outro alerta) o workflow "Convênios — falha da manutenção
 *    TISS": gatilho primeira ocorrência, filtro de tag `flow` começando por `cron.insurance-maintenance`, ação e-mail
 *    para o dono do token;
 * 3. envia UM evento sintético com mensagem única, ambiente `p12-6-teste` e a tag
 *    `flow=cron.insurance-maintenance.synthetic` (sem dado de paciente, de clínica ou de produção);
 * 4. espera até 3 min o workflow registrar o disparo (`lastTriggered`).
 * A entrega do e-mail é conferida pelo destinatário (fora do alcance desta ferramenta). HTTP 401/403 = para, sem
 * tentar outro caminho. Escreve a evidência (ids, horários, resultado; nenhum segredo) em `SENTRY_EVIDENCE_OUT`, se
 * informado.
 */
import { writeFileSync } from 'node:fs';

const ORG = process.env.SENTRY_ORG_SLUG ?? 'qoro-1v';
const PROJECT = process.env.SENTRY_PROJECT_SLUG ?? 'qoro';
const API = 'https://sentry.io/api/0';
const WORKFLOW_NAME = 'Convênios — falha da manutenção TISS';
const TAG_PREFIX = 'cron.insurance-maintenance';

const token = process.env.SENTRY_ALERTS_TOKEN;
const dsn = process.env.SENTRY_TEST_DSN;
if (!token || !dsn || !/^https:\/\/[0-9a-f]+@[^/]+\/\d+$/u.test(dsn)) {
  console.error(
    'faltam SENTRY_ALERTS_TOKEN (token restrito: alerts:write, project:read, org:read) e SENTRY_TEST_DSN (DSN completo do projeto); nada foi feito',
  );
  process.exit(2);
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `o Sentry recusou a credencial (HTTP ${res.status}) em ${path}; confira os escopos. Nada foi contornado.`,
    );
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Sentry ${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${detail}`);
  }
  return (await res.json()) as T;
}

type Me = { user?: { id: string }; auth?: { scopes?: string[] } };
type Project = { id: string; slug: string };
type Detector = { id: string; type: string; projectId: string | null; name: string };
type Workflow = {
  id: string;
  name: string;
  lastTriggered?: string | null;
  detectorIds?: string[];
  enabled?: boolean;
};

const me = await api<Me>('/');
const scopes = me.auth?.scopes ?? [];
for (const s of ['alerts:write', 'project:read']) {
  if (!scopes.includes(s)) throw new Error(`o token não tem o escopo ${s}; nada foi feito`);
}
const recipientUserId = me.user?.id;
if (!recipientUserId)
  throw new Error('o token não é de um usuário (sem destinatário de e-mail); nada foi feito');

const project = await api<Project>(`/projects/${ORG}/${PROJECT}/`);
const dsnProjectId = new URL(dsn).pathname.replace(/^\//u, '');
if (dsnProjectId !== project.id) throw new Error('o DSN é de outro projeto; nada foi feito');

const detectors = await api<Detector[]>(`/organizations/${ORG}/detectors/`);
const issueStream = detectors.find((d) => d.type === 'issue_stream' && d.projectId === project.id);
if (!issueStream)
  throw new Error('detector "Issue Stream" do projeto não encontrado; nada foi feito');

const existing = (await api<Workflow[]>(`/organizations/${ORG}/workflows/`)).find(
  (w) => w.name === WORKFLOW_NAME,
);
let workflow: Workflow;
if (existing) {
  workflow = existing;
  console.log(`alerta já existia: ${workflow.id}`);
} else {
  workflow = await api<Workflow>(`/organizations/${ORG}/workflows/`, {
    method: 'POST',
    body: JSON.stringify({
      name: WORKFLOW_NAME,
      enabled: true,
      environment: null,
      config: { frequency: 5 },
      detectorIds: [Number(issueStream.id)],
      triggers: {
        logicType: 'any-short',
        conditions: [{ type: 'first_seen_event', comparison: true, conditionResult: true }],
      },
      actionFilters: [
        {
          logicType: 'all',
          conditions: [
            {
              type: 'tagged_event',
              comparison: { key: 'flow', match: 'sw', value: TAG_PREFIX },
              conditionResult: true,
            },
          ],
          actions: [
            {
              type: 'email',
              integrationId: null,
              data: {},
              config: {
                targetType: 'user',
                targetIdentifier: recipientUserId,
                targetDisplay: null,
              },
            },
          ],
        },
      ],
    }),
  });
  console.log(`alerta criado: ${workflow.id}`);
}
const before = workflow.lastTriggered ?? null;

// Evento sintético pelo envelope do DSN (sem SDK; mensagem única = issue nova = a condição de primeira ocorrência).
const u = new URL(dsn);
const eventId = crypto.randomUUID().replace(/-/gu, '');
const sentAt = new Date().toISOString();
const syntheticEvent = {
  event_id: eventId,
  timestamp: sentAt,
  platform: 'node',
  level: 'error',
  environment: 'p12-6-teste',
  message: `P12.6 teste sintético do alerta de Convênios ${eventId}`,
  tags: { flow: `${TAG_PREFIX}.synthetic` },
};
const envelope = [
  JSON.stringify({ event_id: eventId, sent_at: sentAt }),
  JSON.stringify({ type: 'event' }),
  JSON.stringify(syntheticEvent),
].join('\n');
const sent = await fetch(`${u.protocol}//${u.host}/api/${dsnProjectId}/envelope/`, {
  method: 'POST',
  headers: {
    'content-type': 'application/x-sentry-envelope',
    'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${u.username}, sentry_client=qoro-p12-6/1.0`,
  },
  body: envelope,
});
if (!sent.ok) throw new Error(`o envio do evento sintético falhou (HTTP ${sent.status})`);
console.log(`evento sintético enviado: ${eventId}`);

const evidence = {
  org: ORG,
  project: { slug: project.slug, id: project.id },
  workflow: {
    id: workflow.id,
    name: WORKFLOW_NAME,
    created: !existing,
    detectorId: issueStream.id,
  },
  recipient: { type: 'user', sentryUserId: recipientUserId },
  event: {
    id: eventId,
    sentAt,
    environment: syntheticEvent.environment,
    tag: syntheticEvent.tags.flow,
  },
  lastTriggeredBefore: before,
  lastTriggered: null as string | null,
  result: 'NOT_TRIGGERED' as 'TRIGGERED' | 'NOT_TRIGGERED',
};
for (let i = 0; i < 18; i++) {
  await new Promise((r) => setTimeout(r, 10_000));
  const current = await api<Workflow>(`/organizations/${ORG}/workflows/${workflow.id}/`);
  if (current.lastTriggered && current.lastTriggered !== before) {
    evidence.lastTriggered = current.lastTriggered;
    evidence.result = 'TRIGGERED';
    break;
  }
}
if (process.env.SENTRY_EVIDENCE_OUT)
  writeFileSync(process.env.SENTRY_EVIDENCE_OUT, `${JSON.stringify(evidence, null, 2)}\n`);
if (evidence.result === 'TRIGGERED') {
  console.log(
    `PASS (disparo): o alerta disparou em ${evidence.lastTriggered}; falta o destinatário confirmar o e-mail`,
  );
  process.exit(0);
}
console.error('o alerta NÃO registrou disparo em 3 min: P12.6 continua pendente');
process.exit(1);
