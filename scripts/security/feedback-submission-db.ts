/**
 * Feedback do cliente (E2.1 + E21-PRIV/0176): prova do envio, do histórico próprio, do isolamento e
 * dos privilégios efetivos com o código real sobre o schema real, num PostgreSQL descartável
 * (`withTenant` → `authenticated` + RLS; comando `feedback_submit` com dono `feedback_command`).
 * Dados fictícios, duas clínicas, papéis conhecidos. Nenhuma exploração: só o contrato normal e
 * tentativas diretas que o contrato precisa recusar.
 *
 * A sessão é a única parte trocada: o ator entra por `actor`, porque aqui não há requisição.
 * Ponto de partida antes da 0176 (`FEEDBACK_0176_PRE`): `atual` (padrão, o ACL que as migrations
 * deixam) ou `supabase` (o de DEV/PROD: `authenticated` arwdm e `qoro_runtime` arwd; conferido contra
 * o pré-voo de PROD). Controle: `FEEDBACK_0176_SQL=<arquivo>` troca a 0176 (a de 67fd1e65) e o harness
 * só aprova se o catálogo reprovar exatamente `runtime_notes` e `runtime_insert`.
 * Não toca DEV nem produção. Uso:
 *   NODE_OPTIONS="--import ./scripts/security/server-only-hook.mjs" npx tsx --tsconfig tsconfig.scripts.json scripts/security/feedback-submission-db.ts
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import type { FeedbackSubmission } from '../../src/contexts/feedback/internal/submission';
import { SUPABASE_BEFORE_0176, SUPABASE_PARITY_GRANTS } from './feedback-0176-state';
import { grantPaidSubscription, readMigrations, startScratchSchema } from './scratch-schema';

const FILE_0176 = '0176_feedback_least_privilege.sql';
const PRE = process.env.FEEDBACK_0176_PRE ?? 'atual';
const override = process.env.FEEDBACK_0176_SQL;
assert.ok(PRE === 'atual' || PRE === 'supabase', `ponto de partida inválido: ${PRE}`);
assert.ok(!override || PRE === 'supabase', 'o controle só vale no ponto de partida do Supabase');
const migrations = await readMigrations();
assert.equal(migrations.at(-1)!.file, FILE_0176, 'a 0176 precisa ser a última migration');
if (override) migrations.at(-1)!.body = await readFile(override, 'utf8');
/** Fim antecipado do controle (não é falha). */
class ControlDone extends Error {}

const cluster = await startScratchSchema({
  port: 55531,
  maxConnections: 4,
  migrations,
  ...(PRE === 'supabase' && {
    beforeMigration: {
      file: FILE_0176,
      run: async (db) => {
        await db.unsafe(SUPABASE_PARITY_GRANTS);
        const [start] = await db`select
                (select string_agg(relname || '=' || coalesce(relacl::text, ''), '|' order by relname)
                   from pg_class where oid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) table_acl,
                (select count(*)::int from pg_attribute where attacl is not null
                   and attrelid in ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)) column_acls,
                (select string_agg(policyname || ':' || cmd || ':' || array_to_string(roles, ',') || ':'
                    || md5(coalesce(qual, '') || '/' || coalesce(with_check, '')), '|' order by tablename, policyname)
                   from pg_policies where tablename in ('feedback_suggestions', 'feedback_history')) policies,
                (select row(set_option, inherit_option)::text from pg_auth_members
                  where roleid = 'authenticated'::regrole and member = 'qoro_runtime'::regrole) runtime_link`;
        // Aqui o dono das tabelas é `postgres`, como em PROD: o ACL bate sem normalizar.
        assert.deepEqual(
          { ...start },
          {
            table_acl: SUPABASE_BEFORE_0176.table_acl,
            column_acls: 0,
            policies: SUPABASE_BEFORE_0176.policies,
            runtime_link: '(t,t)',
          },
        );
        console.log('REG paridade: ACL, políticas e vínculo do runtime iguais ao pré-voo de PROD');
      },
    },
  }),
});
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
    FEEDBACK_WINDOW_MINUTES,
    FeedbackPreviousSubmissionError,
    FeedbackRateLimitError,
    feedbackIdempotencyKey,
    feedbackProtocol,
    findPreviousSubmission,
    submitFeedback,
  } = await import('../../src/contexts/feedback/internal/submission');
  const { OWN_FEEDBACK_PAGE_SIZE, getOwnFeedbackProgress, listOwnFeedbackSuggestions } =
    await import('../../src/contexts/feedback/internal/suggestions');
  const { withTenant } = await import('../../src/lib/db/tenant');
  const { dbAdmin } = await import('../../src/lib/db');
  const { sql: dsql } = await import('drizzle-orm');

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
      (tx) => submitFeedback(tx, submission, { browser: null, platform: null, appVersion: null }),
    );
  /** Código SQLSTATE de uma recusa do banco (o driver pode embrulhar o erro). */
  const sqlState = async (run: () => Promise<unknown>): Promise<string> => {
    try {
      await run();
      return 'aceito';
    } catch (error) {
      const own = error as { code?: string; cause?: { code?: string } };
      return own.code ?? own.cause?.code ?? 'sem-codigo';
    }
  };
  /** Consulta direta como o papel público autenticado, com a sessão de `withTenant`. */
  const asAuthor = (clinicId: string, userId: string, query: ReturnType<typeof dsql>) =>
    withTenant(clinicId, (tx) => tx.execute(query), userId);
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
  const replay = await send(first).catch((error: unknown) => error);
  assert.ok(replay instanceof FeedbackPreviousSubmissionError);
  assert.deepEqual(replay.previous, { kind: 'same', protocol });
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

  // 4. Limite, também em rajada simultânea. O banco aplica o mesmo valor que a aplicação anuncia.
  const [limit] = await sql`select max_new, window_minutes from public.feedback_rate_limit()`;
  assert.deepEqual(
    { ...limit },
    { max_new: FEEDBACK_LIMIT, window_minutes: FEEDBACK_WINDOW_MINUTES },
  );
  assert.deepEqual([FEEDBACK_LIMIT, FEEDBACK_WINDOW_MINUTES], [5, 10]);
  const crisAttempts = Array.from({ length: FEEDBACK_LIMIT + 2 }, () =>
    attempt(alfa.clinicId, cris),
  );
  const burst = await Promise.allSettled(crisAttempts.map((one) => send(one)));
  const refused = burst.filter((result) => result.status === 'rejected');
  assert.equal(refused.length, 2);
  assert.ok(refused.every(({ reason }) => reason instanceof FeedbackRateLimitError));
  assert.equal(await count(cris), FEEDBACK_LIMIT);
  const [reserved] = await sql`select count(*)::int n from idempotency_keys
    where user_id = ${cris}::uuid`;
  assert.equal(reserved!.n, FEEDBACK_LIMIT);
  // No limite, repetir um envio aceito devolve o mesmo protocolo e não vira recusa por limite.
  const accepted = crisAttempts.find((_, index) => burst[index]!.status === 'fulfilled')!;
  await sql`delete from idempotency_keys where user_id = ${cris}::uuid`;
  assert.deepEqual(await findPreviousSubmission(accepted), {
    kind: 'same',
    protocol: feedbackProtocol(accepted),
  });
  const atLimit = await send(accepted).catch((error: unknown) => error);
  assert.ok(atLimit instanceof FeedbackPreviousSubmissionError, String(atLimit));
  assert.equal(await count(cris), FEEDBACK_LIMIT);
  await send(attempt(alfa.clinicId, bia));
  await sql`update feedback_suggestions set created_at = now() - interval '11 minutes'
    where user_id = ${cris}::uuid`;
  await send(attempt(alfa.clinicId, cris));
  pass(
    'rajada simultânea respeita 5/10 min, o reenvio idempotente não consome, a janela expira e colegas não são afetados',
  );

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
    // O relato legado já existe (gravado pela versão anterior); aqui só a entrada do cache dele.
    async () => {
      await sql`insert into feedback_suggestions
          (id, clinic_id, user_id, title, description, category, priority)
        values (${legacyId}::uuid, ${beta.clinicId}::uuid, ${davi}::uuid, ${old.content.title},
          ${old.content.description}, ${old.content.category}, ${old.content.priority})`;
      return { id: legacyId, status: 'received' as const };
    },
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

  // 7. Privilégios efetivos: tabela, coluna, função e associação de papéis (catálogo).
  const [grants] = await sql`select
    has_table_privilege('authenticated', 'public.feedback_suggestions', 'INSERT') sug_insert,
    has_table_privilege('authenticated', 'public.feedback_suggestions', 'UPDATE') sug_update,
    has_table_privilege('authenticated', 'public.feedback_suggestions', 'DELETE') sug_delete,
    has_table_privilege('authenticated', 'public.feedback_history', 'INSERT') his_insert,
    has_table_privilege('authenticated', 'public.feedback_history', 'UPDATE') his_update,
    has_column_privilege('authenticated', 'public.feedback_suggestions', 'admin_notes', 'SELECT') admin_notes,
    has_column_privilege('authenticated', 'public.feedback_suggestions', 'description', 'SELECT') description,
    has_column_privilege('authenticated', 'public.feedback_suggestions', 'browser', 'SELECT') browser,
    has_column_privilege('authenticated', 'public.feedback_history', 'note', 'SELECT') note,
    has_column_privilege('authenticated', 'public.feedback_history', 'changed_by', 'SELECT') changed_by,
    has_column_privilege('qoro_runtime', 'public.feedback_suggestions', 'admin_notes', 'SELECT') runtime_notes,
    has_table_privilege('qoro_runtime', 'public.feedback_suggestions', 'INSERT') runtime_insert,
    has_table_privilege('anon', 'public.feedback_suggestions', 'SELECT') anon_select,
    has_column_privilege('anon', 'public.feedback_suggestions', 'title', 'SELECT') anon_title,
    has_column_privilege('authenticated', 'public.feedback_suggestions', 'title', 'SELECT') own_title,
    has_column_privilege('authenticated', 'public.feedback_history', 'to_status', 'SELECT') own_status`;
  const expectedGrants = {
    sug_insert: false,
    sug_update: false,
    sug_delete: false,
    his_insert: false,
    his_update: false,
    admin_notes: false,
    description: false,
    browser: false,
    note: false,
    changed_by: false,
    runtime_notes: false,
    runtime_insert: false,
    anon_select: false,
    anon_title: false,
    own_title: true,
    own_status: true,
  };
  if (override) {
    // Controle: o catálogo da 0176 substituída diverge EXATAMENTE em runtime_notes e runtime_insert.
    console.log(`REG controle: ${JSON.stringify(grants)}`);
    assert.deepEqual(
      { ...grants },
      { ...expectedGrants, runtime_notes: true, runtime_insert: true },
    );
    pass(
      'controle: com a 0176 substituída, o catálogo reprova exatamente runtime_notes e runtime_insert',
    );
    throw new ControlDone();
  }
  assert.deepEqual(
    { ...grants },
    {
      sug_insert: false,
      sug_update: false,
      sug_delete: false,
      his_insert: false,
      his_update: false,
      admin_notes: false,
      description: false,
      browser: false,
      note: false,
      changed_by: false,
      runtime_notes: false,
      runtime_insert: false,
      anon_select: false,
      anon_title: false,
      own_title: true,
      own_status: true,
    },
  );
  const [command] = await sql`select r.rolcanlogin, r.rolbypassrls, r.rolsuper,
      (select count(*)::int from pg_auth_members m where m.roleid = r.oid) members,
      pg_has_role('authenticated', 'feedback_command', 'MEMBER') authenticated_member,
      pg_has_role('anon', 'feedback_command', 'MEMBER') anon_member,
      pg_has_role('qoro_runtime', 'feedback_command', 'MEMBER') runtime_member
    from pg_roles r where r.rolname = 'feedback_command'`;
  assert.deepEqual(
    { ...command },
    {
      rolcanlogin: false,
      rolbypassrls: false,
      rolsuper: false,
      members: 0,
      authenticated_member: false,
      anon_member: false,
      runtime_member: false,
    },
  );
  const functions = await sql`select p.proname, pg_get_userbyid(p.proowner) owner, p.prosecdef,
      p.proconfig, has_function_privilege('anon', p.oid, 'EXECUTE') anon,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') authenticated,
      exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) public_grant
    from pg_proc p where p.proname in ('feedback_submit', 'feedback_submission_state',
      'feedback_protocol', 'feedback_rate_limit') order by p.proname`;
  assert.deepEqual(
    functions.map((f) => [
      f.proname,
      f.owner === 'feedback_command',
      f.prosecdef,
      f.anon,
      f.authenticated,
      f.public_grant,
    ]),
    [
      ['feedback_protocol', false, false, false, false, false],
      ['feedback_rate_limit', false, false, false, false, false],
      ['feedback_submission_state', true, true, false, true, false],
      ['feedback_submit', true, true, false, true, false],
    ],
  );
  assert.ok(
    functions.every((f) => (f.proconfig as string[]).includes('search_path=public, pg_temp')),
  );
  pass(
    'catálogo: autor só lê colunas do resumo, sem INSERT/UPDATE/DELETE; comando sem login, sem bypass e sem membros',
  );

  // 8. Tentativas diretas pelo papel público, na sessão normal: recusadas, sem linha nova.
  const before = await sql`select (select count(*)::int from feedback_suggestions) s,
    (select count(*)::int from feedback_history) h`;
  const direct = {
    adminNotes: await sqlState(() =>
      asAuthor(alfa.clinicId, ana, dsql`select admin_notes from feedback_suggestions`),
    ),
    description: await sqlState(() =>
      asAuthor(alfa.clinicId, ana, dsql`select description from feedback_suggestions`),
    ),
    note: await sqlState(() =>
      asAuthor(alfa.clinicId, ana, dsql`select note from feedback_history`),
    ),
    changedBy: await sqlState(() =>
      asAuthor(alfa.clinicId, ana, dsql`select changed_by from feedback_history`),
    ),
    insertSuggestion: await sqlState(() =>
      asAuthor(
        alfa.clinicId,
        ana,
        dsql`insert into feedback_suggestions (clinic_id, user_id, title, description, category, priority, status)
          values (${alfa.clinicId}::uuid, ${ana}::uuid, 'Direto', 'Inserção direta fictícia.', 'bug', 'low', 'completed')`,
      ),
    ),
    insertHistory: await sqlState(() =>
      asAuthor(
        alfa.clinicId,
        ana,
        dsql`insert into feedback_history (clinic_id, feedback_id, action, to_status, changed_by)
          values (${alfa.clinicId}::uuid, ${colleagueSent.id}::uuid, 'status_changed', 'completed', ${ana}::uuid)`,
      ),
    ),
    update: await sqlState(() =>
      asAuthor(alfa.clinicId, ana, dsql`update feedback_suggestions set status = 'completed'`),
    ),
  };
  assert.deepEqual(direct, {
    adminNotes: '42501',
    description: '42501',
    note: '42501',
    changedBy: '42501',
    insertSuggestion: '42501',
    insertHistory: '42501',
    update: '42501',
  });
  const after = await sql`select (select count(*)::int from feedback_suggestions) s,
    (select count(*)::int from feedback_history) h`;
  assert.deepEqual({ ...after[0] }, { ...before[0] });
  pass(
    'leitura de nota, descrição e ator, e escrita direta nas duas tabelas: recusadas sem criar linha',
  );

  // 9. Leitura direta permitida: só o próprio resumo e as transições públicas.
  const ownRows = await asAuthor(
    alfa.clinicId,
    bia,
    dsql`select id, title, status from feedback_suggestions`,
  );
  assert.ok(ownRows.every((row) => row.id !== protocol));
  assert.ok(ownRows.some((row) => row.id === colleagueSent.id));
  const otherClinicRows = await asAuthor(
    beta.clinicId,
    davi,
    dsql`select id from feedback_suggestions where id = ${colleagueSent.id}::uuid`,
  );
  assert.equal(otherClinicRows.length, 0);
  await dbAdmin.execute(
    dsql`update feedback_suggestions set deleted_at = null where id = ${protocol}::uuid`,
  );
  const publicTrail = await asAuthor(
    alfa.clinicId,
    ana,
    dsql`select action, from_status, to_status from feedback_history
      where feedback_id = ${protocol}::uuid order by created_at`,
  );
  assert.deepEqual(
    publicTrail.map((row) => [row.action, row.from_status, row.to_status]),
    [
      ['created', null, 'received'],
      ['status_changed', 'received', 'planned'],
    ],
  );
  await dbAdmin.execute(
    dsql`update feedback_suggestions set deleted_at = now() where id = ${protocol}::uuid`,
  );
  const deletedDirect = await asAuthor(
    alfa.clinicId,
    ana,
    dsql`select (select count(*)::int from feedback_suggestions where id = ${protocol}::uuid) s,
      (select count(*)::int from feedback_history where feedback_id = ${protocol}::uuid) h`,
  );
  assert.deepEqual({ ...deletedDirect[0] }, { s: 0, h: 0 });
  pass(
    'consulta direta: colega e outra clínica não aparecem; nota sem transição e excluídos ficam ocultos',
  );

  // 10. Triagem administrativa (conexão administrativa, como a fila e a ação): nota e ator preservados.
  const triage = await dbAdmin.execute<{ admin_notes: string; note: string; changed_by: string }>(
    dsql`select s.admin_notes, h.note, h.changed_by::text changed_by
      from feedback_suggestions s join feedback_history h on h.feedback_id = s.id
      where s.id = ${protocol}::uuid and h.action = 'note_added'`,
  );
  assert.deepEqual(
    triage.map((row) => ({ ...row })),
    [{ admin_notes: 'NOTA INTERNA', note: 'NOTA INTERNA', changed_by: davi }],
  );
  await dbAdmin.execute(
    dsql`update feedback_suggestions set status = 'in_development' where id = ${colleagueSent.id}::uuid`,
  );
  pass(
    'a triagem segue lendo nota e autor da transição e mudando situação pela conexão administrativa',
  );

  // 11. O comando só age com a sessão confiável e só com dados válidos.
  const commandArgs = (title: string) =>
    dsql`select * from public.feedback_submit(${randomUUID()}::uuid, ${title}, 'Descrição fictícia.',
      'bug'::feedback_category, 'low'::feedback_priority, null, null, null)`;
  const noSession = await sqlState(() =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx.unsafe(`select * from public.feedback_submit('${randomUUID()}'::uuid, 'Sem sessão',
        'Descrição fictícia.', 'bug', 'low', null, null, null)`);
    }),
  );
  const asAnon = await sqlState(() =>
    sql.begin(async (tx) => {
      await tx`set local role anon`;
      await tx.unsafe(
        `select public.feedback_submission_state(gen_random_uuid(), 'a', 'b', 'bug', 'low')`,
      );
    }),
  );
  const invalid = {
    short: await sqlState(() => asAuthor(beta.clinicId, davi, commandArgs('abc'))),
    untrimmed: await sqlState(() =>
      asAuthor(beta.clinicId, davi, commandArgs(' Título com espaço ')),
    ),
  };
  assert.deepEqual(
    { noSession, asAnon, ...invalid },
    {
      noSession: '42501',
      asAnon: '42501',
      short: '22023',
      untrimmed: '22023',
    },
  );
  pass(
    'sem a sessão de withTenant o comando recusa; anon não executa; dado fora do formulário é recusado',
  );

  // 12. Mesmo protocolo no banco e na aplicação, inclusive com a chave em maiúsculas.
  for (const one of [first, colleague, otherClinic]) {
    const upper = { ...one, clientKey: one.clientKey.toUpperCase() };
    const [row] =
      await sql`select public.feedback_protocol(${one.clinicId}::uuid, ${one.userId}::uuid,
      ${upper.clientKey}::uuid)::text p`;
    assert.equal(row!.p, feedbackProtocol(upper));
  }
  pass('feedback_protocol no banco coincide com feedbackProtocol');

  // 13. Falha entre o relato e o evento desfaz os dois, a auditoria e a chave idempotente.
  await sql.unsafe(`create function pg_temp_fail_history() returns trigger language plpgsql as $f$
    begin raise exception 'falha simulada'; end $f$`);
  await sql.unsafe(`create trigger feedback_history_fail before insert on public.feedback_history
    for each row execute function pg_temp_fail_history()`);
  const doomed = attempt(beta.clinicId, davi);
  const failed = await sqlState(() => send(doomed));
  await sql.unsafe(`drop trigger feedback_history_fail on public.feedback_history;
    drop function pg_temp_fail_history()`);
  const [leftovers] = await sql`select
    (select count(*)::int from feedback_suggestions where id = ${feedbackProtocol(doomed)}::uuid) s,
    (select count(*)::int from audit_events where after->>'id' = ${feedbackProtocol(doomed)}) audit,
    (select count(*)::int from idempotency_keys where key = ${feedbackIdempotencyKey(doomed)}) idem`;
  assert.notEqual(failed, 'aceito');
  assert.deepEqual({ ...leftovers }, { s: 0, audit: 0, idem: 0 });
  assert.deepEqual(await findPreviousSubmission(doomed), { kind: 'none' });
  pass(
    'falha simulada no evento desfaz relato, auditoria e chave: a repetição volta a ser envio novo',
  );

  console.log(`\n${passed} provas aprovadas`);
} catch (error) {
  if (error instanceof ControlDone) {
    console.log(`
${passed} provas aprovadas (controle)`);
  } else {
    console.error(error);
    process.exitCode = 1;
  }
} finally {
  await cluster.stop();
}
// Os pools da aplicação ficam abertos; o cluster deles já não existe.
process.exit(process.exitCode ?? 0);
