/**
 * Feedback do cliente (E2.1): prova do envio, do histórico próprio e do isolamento com o código
 * real sobre o schema real, num PostgreSQL descartável (`withTenant` → `authenticated` + RLS).
 *
 * A sessão é a única parte trocada: o ator entra por `actor`, porque aqui não há requisição.
 * Não toca DEV nem produção. Uso:
 *   NODE_OPTIONS="--import ./scripts/security/server-only-hook.mjs" npx tsx --tsconfig tsconfig.scripts.json scripts/security/feedback-submission-db.ts
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { FeedbackSubmission } from '../../src/contexts/feedback/internal/submission';
import { grantPaidSubscription, startScratchSchema } from './scratch-schema';

const cluster = await startScratchSchema({ port: 55531, maxConnections: 4 });
const { sql } = cluster;
process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';

let passed = 0;
const pass = (message: string) => {
  passed += 1;
  console.log(`PASS: ${message}`);
};

try {
  const { idempotentMutation } = await import('../../src/lib/idempotency/mutation');
  const { IdempotencyConflictError } = await import('../../src/lib/idempotency/errors');
  const {
    FEEDBACK_LIMIT,
    FeedbackRateLimitError,
    assertFeedbackAllowed,
    feedbackIdempotencyKey,
    feedbackProtocol,
    findPreviousSubmission,
  } = await import('../../src/contexts/feedback/internal/submission');
  const {
    OWN_FEEDBACK_PAGE_SIZE,
    createFeedbackSuggestion,
    getOwnFeedbackProgress,
    listOwnFeedbackSuggestions,
  } = await import('../../src/contexts/feedback/internal/suggestions');

  async function clinic(label: string, people: number) {
    const clinicId = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status)
      values (${clinicId}::uuid, ${`fb-${clinicId.slice(0, 8)}`}, ${`Clínica ${label} Fictícia`}, 'active')`;
    const users: string[] = [];
    for (let index = 0; index < people; index += 1) {
      const id = randomUUID();
      await sql`insert into auth.users (id, email) values (${id}::uuid, ${`${id}@example.invalid`})`;
      await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
        values (${id}::uuid, ${clinicId}::uuid, ${`Pessoa Fictícia ${label} ${index}`},
          ${index === 0 ? 'owner' : 'doctor'}, true, now())`;
      users.push(id);
    }
    await grantPaidSubscription(sql, clinicId);
    return { clinicId, users };
  }
  const alfa = await clinic('Alfa', 3);
  const beta = await clinic('Beta', 1);
  const [ana, bia, cris] = alfa.users as [string, string, string];
  const [davi] = beta.users as [string];

  const attempt = (
    clinicId: string,
    userId: string,
    clientKey: string = randomUUID(),
    title = 'Relato fictício',
  ): FeedbackSubmission => ({
    clinicId,
    userId,
    clientKey,
    content: { title, description: 'Descrição fictícia.', category: 'bug', priority: 'high' },
  });
  // Mesma composição da Server Action.
  const send = (submission: FeedbackSubmission) =>
    idempotentMutation(
      {
        actor: { clinicId: submission.clinicId, userId: submission.userId },
        idempotency: { key: feedbackIdempotencyKey(submission), payload: submission.content },
        audit: {
          action: 'feedback.submitted',
          resourceType: 'feedback_suggestion',
          resourceId: null,
          before: null,
          requestContext: { ip: null, userAgent: 'harness', requestId: randomUUID() },
        },
      },
      async (tx) => {
        await assertFeedbackAllowed(tx, submission);
        return createFeedbackSuggestion(tx, {
          id: feedbackProtocol(submission),
          clinicId: submission.clinicId,
          userId: submission.userId,
          ...submission.content,
          browser: null,
          platform: null,
          appVersion: null,
        });
      },
    );
  const count = async (userId: string) =>
    (
      await sql`select count(*)::int n from feedback_suggestions where user_id = ${userId}::uuid`
    )[0]!.n as number;

  // 1. Corrida de duas abas e repetição.
  const key = randomUUID();
  const first = attempt(alfa.clinicId, ana, key);
  const protocol = feedbackProtocol(first);
  assert.deepEqual(await findPreviousSubmission(first), { kind: 'none' });
  const race = await Promise.all([send(first), send(first)]);
  assert.deepEqual(new Set(race.map(({ id }) => id)), new Set([protocol]));
  assert.equal(await count(ana), 1);
  const [trail] = await sql`select
    (select count(*)::int from feedback_history where feedback_id = ${protocol}::uuid) history,
    (select count(*)::int from audit_events where action = 'feedback.submitted'
      and after->>'id' = ${protocol}) audit`;
  assert.deepEqual({ ...trail }, { history: 1, audit: 1 });
  pass('duas abas com a mesma chave: um registro, um histórico, uma auditoria, o mesmo protocolo');

  const changed = attempt(alfa.clinicId, ana, key, 'Outro texto');
  await assert.rejects(send(changed), IdempotencyConflictError);
  assert.deepEqual(await findPreviousSubmission(changed), { kind: 'different', protocol });
  pass('mesma chave com outro texto não grava e aponta o registro já recebido');

  await sql`delete from idempotency_keys`;
  assert.deepEqual(await findPreviousSubmission(first), { kind: 'same', protocol });
  await assert.rejects(send(first));
  assert.equal(await count(ana), 1);
  pass(
    'sem o cache de 24 h, a repetição acha o mesmo protocolo e a chave primária recusa duplicar',
  );

  // 2. Isolamento: mesma chave, outras pessoas.
  const colleague = attempt(alfa.clinicId, bia, key);
  const otherClinic = attempt(beta.clinicId, davi, key);
  assert.deepEqual(await findPreviousSubmission(colleague), { kind: 'none' });
  assert.deepEqual(await findPreviousSubmission(otherClinic), { kind: 'none' });
  const [colleagueSent, otherSent] = [await send(colleague), await send(otherClinic)];
  assert.equal(new Set([protocol, colleagueSent.id, otherSent.id]).size, 3);
  for (const [clinicId, userId, own] of [
    [alfa.clinicId, ana, protocol],
    [alfa.clinicId, bia, colleagueSent.id],
    [beta.clinicId, davi, otherSent.id],
  ] as const) {
    const { items } = await listOwnFeedbackSuggestions(clinicId, userId);
    assert.deepEqual(
      items.map(({ id }) => id),
      [own],
    );
    for (const id of [protocol, colleagueSent.id, otherSent.id]) {
      const progress = await getOwnFeedbackProgress(clinicId, userId, id);
      assert.equal(progress?.suggestion.id ?? null, id === own ? own : null);
    }
  }
  assert.equal(await getOwnFeedbackProgress(beta.clinicId, ana, protocol), null);
  assert.equal(await getOwnFeedbackProgress(alfa.clinicId, ana, "x' or true --"), null);
  pass('colega da mesma clínica e outra clínica não leem nem herdam o envio');

  // 3. Acompanhamento sem dados da triagem.
  await sql`insert into feedback_history
    (clinic_id, feedback_id, action, from_status, to_status, note, changed_by, created_at) values
    (${alfa.clinicId}::uuid, ${protocol}::uuid, 'status_changed', 'received', 'planned', 'NOTA INTERNA', ${davi}::uuid, now() + interval '1 second'),
    (${alfa.clinicId}::uuid, ${protocol}::uuid, 'status_changed', 'planned', 'planned', 'NOTA INTERNA', ${davi}::uuid, now() + interval '2 seconds'),
    (${alfa.clinicId}::uuid, ${protocol}::uuid, 'note_added', null, null, 'NOTA INTERNA', ${davi}::uuid, now() + interval '3 seconds')`;
  await sql`update feedback_suggestions set status = 'planned', admin_notes = 'NOTA INTERNA'
    where id = ${protocol}::uuid`;
  const progress = await getOwnFeedbackProgress(alfa.clinicId, ana, protocol);
  assert.deepEqual(
    progress?.steps.map(({ status }) => status),
    ['received', 'planned'],
  );
  assert.ok(!/NOTA INTERNA/u.test(JSON.stringify(progress)));
  assert.ok(!JSON.stringify(progress).includes(davi));
  pass('o autor vê situação e datas, sem nota interna e sem quem mudou');

  // 4. Limite, também em rajada simultânea.
  const burst = await Promise.allSettled(
    Array.from({ length: FEEDBACK_LIMIT + 2 }, () => send(attempt(alfa.clinicId, cris))),
  );
  const refused = burst.filter((result) => result.status === 'rejected');
  assert.equal(refused.length, 2);
  assert.ok(refused.every(({ reason }) => reason instanceof FeedbackRateLimitError));
  assert.equal(await count(cris), FEEDBACK_LIMIT);
  const [reserved] = await sql`select count(*)::int n from idempotency_keys
    where user_id = ${cris}::uuid`;
  assert.equal(reserved!.n, FEEDBACK_LIMIT);
  await send(attempt(alfa.clinicId, bia));
  await sql`update feedback_suggestions set created_at = now() - interval '11 minutes'
    where user_id = ${cris}::uuid`;
  await send(attempt(alfa.clinicId, cris));
  pass('rajada simultânea respeita o limite, não prende a chave recusada e não afeta colegas');

  // 5. Paginação com envios no mesmo instante, e exclusão.
  await sql`insert into feedback_suggestions
      (clinic_id, user_id, title, description, category, priority, created_at)
    select ${beta.clinicId}::uuid, ${davi}::uuid, 'Relato ' || n, 'Descrição fictícia.', 'other', 'low',
      timestamptz '2026-01-01 12:00:00.123456+00' + (n / 3) * interval '1 microsecond'
    from generate_series(1, ${OWN_FEEDBACK_PAGE_SIZE * 2}::int) n`;
  const seen: string[] = [];
  let cursor: string | null | undefined;
  do {
    const page = await listOwnFeedbackSuggestions(beta.clinicId, davi, cursor ?? undefined);
    seen.push(...page.items.map(({ id }) => id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(seen.length, OWN_FEEDBACK_PAGE_SIZE * 2 + 1);
  assert.equal(new Set(seen).size, seen.length);
  const restarted = await listOwnFeedbackSuggestions(beta.clinicId, davi, "'; drop table x");
  assert.equal(restarted.items[0]!.id, seen[0]);
  for (const at of ['2026-02-31T12:00:00', '2026-13-03T12:00:00', '2026-01-01T25:61:00']) {
    const impossible = `${at}.123456Z`;
    await assert.rejects(sql`select ${impossible}::text::timestamptz`); // Controle: o banco recusa.
    const page = await listOwnFeedbackSuggestions(beta.clinicId, davi, `${impossible}_${seen[0]}`);
    assert.equal(page.items[0]!.id, seen[0]);
  }
  pass('o histórico pagina sem pular nem repetir, e cursor inválido volta ao início');

  // 6. Envio da versão anterior: protocolo do banco e chave sem autor. Mesma composição de 2e95536c.
  const old = attempt(beta.clinicId, davi);
  const legacyKey = `feedback:submit:${old.clientKey.replace(/-/g, '')}`;
  const legacyId = randomUUID();
  await idempotentMutation(
    {
      actor: { clinicId: beta.clinicId, userId: davi },
      idempotency: { key: legacyKey, payload: old.content },
      audit: {
        action: 'feedback.submitted',
        resourceType: 'feedback_suggestion',
        resourceId: null,
        before: null,
        requestContext: { ip: null, userAgent: 'harness', requestId: randomUUID() },
      },
    },
    (tx) =>
      createFeedbackSuggestion(tx, {
        id: legacyId,
        clinicId: beta.clinicId,
        userId: davi,
        ...old.content,
        browser: null,
        platform: null,
        appVersion: null,
      }),
  );
  await sql`update idempotency_keys set created_at = now() - interval '3 days',
    expires_at = now() - interval '2 days' where key = ${legacyKey}`;
  assert.deepEqual(await findPreviousSubmission(old), { kind: 'same', protocol: legacyId });
  pass('envio legado com a entrada vencida, ainda presente, recupera o protocolo antigo');

  // Limite conhecido (D3): a entrada removida era o único vínculo entre a chave e o protocolo.
  await sql`delete from idempotency_keys where key = ${legacyKey}`;
  const hex = old.clientKey.replace(/-/g, '');
  const [traces] = await sql`select
    (select count(*)::int from audit_events a
      where replace(a::text, '-', '') like ${`%${hex}%`}) audit,
    (select count(*)::int from feedback_suggestions f
      where replace(f::text, '-', '') like ${`%${hex}%`}) suggestions,
    (select count(*)::int from feedback_history h
      where replace(h::text, '-', '') like ${`%${hex}%`}) history,
    (select count(*)::int from outbox o
      where replace(o::text, '-', '') like ${`%${hex}%`}) outbox,
    (select count(*)::int from audit_events where after->>'id' = ${legacyId}) control`;
  assert.deepEqual({ ...traces }, { audit: 0, suggestions: 0, history: 0, outbox: 0, control: 1 });
  assert.deepEqual(await findPreviousSubmission(old), { kind: 'none' });
  pass('LIMITE: removida a entrada legada, nenhum dado restante liga a chave ao protocolo');

  await sql`update feedback_suggestions set deleted_at = now() where id = ${protocol}::uuid`;
  assert.equal(await getOwnFeedbackProgress(alfa.clinicId, ana, protocol), null);
  assert.deepEqual((await listOwnFeedbackSuggestions(alfa.clinicId, ana)).items, []);
  assert.deepEqual(await findPreviousSubmission(first), { kind: 'removed' });
  pass('registro excluído some do histórico e não é recriado pela repetição');

  console.log(`\n${passed} provas aprovadas`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await cluster.stop();
}
// Os pools da aplicação ficam abertos; o cluster deles já não existe.
process.exit(process.exitCode ?? 0);
