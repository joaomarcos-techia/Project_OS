-- 0176 - Sugestões e Feedback com privilégio mínimo (QORO-1202-05-E21-PRIV).
--
-- POR QUÊ. A 0072 dava a `authenticated` SELECT e INSERT nas tabelas inteiras. As políticas
-- limitavam as LINHAS ao próprio autor, mas não as COLUNAS: o autor podia ler `admin_notes`,
-- `note` e `changed_by` da triagem, ver os próprios relatos excluídos e gravar relato ou evento
-- fora do envio (situação, nota, autor da mudança escolhidos pelo cliente).
--
-- O QUE MUDA.
--   1. `authenticated` perde tudo e recebe SELECT só das colunas do resumo. Nenhum INSERT direto.
--   2. A leitura do autor esconde excluídos e, na trilha, eventos sem mudança pública de situação.
--   3. O envio passa por `feedback_submit`, SECURITY DEFINER com dono `feedback_command`
--      (NOLOGIN, NOBYPASSRLS). Autor e clínica vêm da sessão (`app.current_*`, gravados por
--      `withTenant`), nunca do chamador. Mesmo protocolo de `feedbackProtocol`, validação igual ao
--      formulário, trava por autor e clínica, repetição conferida ANTES do limite, relato em
--      `received` e exatamente um evento `created`, na transação de quem chama (auditoria e chave
--      idempotente da aplicação ficam no mesmo commit).
--   4. `feedback_submission_state` responde à repetição (none/same/different/removed) só para o
--      próprio autor, incluindo o marcador de excluído que a leitura pública já não mostra.
--   5. Limite ajustável em `feedback_rate_limit()`: 5 relatos novos por autor e clínica em 10 min
--      (desenvolvimento e homologação). A repetição de uma tentativa já aceita não consome.
--
-- A triagem administrativa usa a conexão administrativa (dono/BYPASSRLS) e não muda.
--
-- DEPENDÊNCIAS. Quem aplica, sem superusuário: CREATEROLE (sem BYPASSRLS nem CREATEDB), dono das
-- tabelas de Feedback e poder de conceder USAGE/CREATE no schema public (dono do banco ou do
-- schema). Nenhum ALTER ROLE. O vínculo com `feedback_command` (SET) e o CREATE no schema para o
-- papel novo existem só durante a troca de dono e saem na mesma transação; a conferência final no
-- catálogo aborta tudo se sobrar CREATE, execução para PUBLIC/anon ou alguém capaz de assumir o
-- papel. Se PUBLIC tiver CREATE no schema public do alvo, a migration aborta de propósito.
-- Vínculos aceitos no fim: nenhum (superusuário aplicando) ou só o ADMIN automático do criador no
-- PostgreSQL 16+, sem SET/INHERIT; com `createrole_self_grant` não vazio, a migration aborta.
-- `feedback_command` já existente é recusado (não é estado suportado; ver o bloco do papel).
-- Pré-voo do Orion antes de DEV: provar que o login do gateway público não assume
-- `feedback_command` e não grava `app.current_*`, e conferir no alvo os pré-requisitos acima.
-- Esta migration não foi aplicada em DEV nem em produção.
--
-- RECUO. Preferido: manter a 0176 e voltar só a aplicação; o envio fica indisponível e a leitura
-- segura continua. Voltar ao estado anterior reabre a exposição e só com decisão explícita, pelo
-- `scripts/security/feedback-0176-rollback.ts`: recebe a impressão digital tirada antes da 0176,
-- desfaz numa transação e só confirma se o estado final for igual a ela (ACL exato restaurado).
-- Nenhum dado é alterado: relatos, eventos e protocolos existentes ficam como estão.

-- ── Papel do comando ────────────────────────────────────────────────────────
-- Sem ALTER ROLE: no PostgreSQL 16/17 ele exige BYPASSRLS (e CREATEDB) de quem aplica mesmo para
-- valores falsos já vigentes. O papel nasce aqui, com os atributos seguros.
-- Papel PREEXISTENTE não é estado suportado: nenhuma migration anterior cria `feedback_command` e
-- esta roda numa transação só (uma falha não deixa o papel). Um papel prévio veio de fora da cadeia,
-- com vínculos, ADMIN de terceiros, grants e objetos que a 0176 não audita; a migration recusa e nada
-- muda. Remover ou investigar esse papel é decisão de quem opera o ambiente, fora desta migration.
DO $$
BEGIN
  IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)
     AND NOT has_schema_privilege(current_user, 'public', 'CREATE WITH GRANT OPTION') THEN
    RAISE EXCEPTION '0176: quem aplica precisa poder conceder USAGE/CREATE no schema public (dono do banco ou do schema).'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'feedback_command') THEN
    RAISE EXCEPTION '0176: o papel feedback_command já existe fora da cadeia de migrations; nada foi alterado.'
      USING ERRCODE = '42501',
            HINT = 'O papel só nasce na 0176. Confira vínculos, ADMIN, grants e objetos dele e decida fora da migration.';
  END IF;
  CREATE ROLE feedback_command NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO feedback_command;
--> statement-breakpoint

-- ── Acesso direto: só o resumo, só leitura ─────────────────────────────────
-- O ponto de partida varia: no Supabase o ACL padrão do schema dá a `authenticated` SELECT, INSERT,
-- UPDATE, DELETE e MAINTAIN, e o provisionamento do `qoro_runtime` (fora das migrations) dá a ele
-- SELECT, INSERT, UPDATE e DELETE. Revogar por nome de papel deixaria sobras. Por isso zera todo
-- beneficiário do ACL das duas tabelas (de tabela e de coluna), menos o dono e o `service_role`.
-- O REVOKE de tabela também retira os privilégios de coluna do mesmo beneficiário. O que quem aplica
-- não conseguir revogar (grant de outro concedente) fica, e a conferência final aborta.
DO $$
DECLARE
  v_table regclass;
  v_grantee text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass] LOOP
    FOR v_grantee IN
      SELECT DISTINCT CASE WHEN g.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END
        FROM (
          SELECT (aclexplode(c.relacl)).grantee FROM pg_class c WHERE c.oid = v_table AND c.relacl IS NOT NULL
          UNION
          SELECT (aclexplode(a.attacl)).grantee FROM pg_attribute a WHERE a.attrelid = v_table AND a.attacl IS NOT NULL
        ) g
        LEFT JOIN pg_roles r ON r.oid = g.grantee
       WHERE g.grantee <> (SELECT c.relowner FROM pg_class c WHERE c.oid = v_table)
         AND g.grantee IS DISTINCT FROM (SELECT oid FROM pg_roles WHERE rolname = 'service_role')
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE %s FROM %s', v_table, v_grantee);
    END LOOP;
  END LOOP;
END $$;
--> statement-breakpoint
GRANT SELECT (id, clinic_id, user_id, title, category, priority, status, created_at, updated_at, deleted_at)
  ON public.feedback_suggestions TO authenticated;
--> statement-breakpoint
GRANT SELECT (id, clinic_id, feedback_id, action, from_status, to_status, created_at)
  ON public.feedback_history TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.feedback_suggestions, public.feedback_history TO feedback_command;
--> statement-breakpoint

DROP POLICY IF EXISTS feedback_suggestions_write ON public.feedback_suggestions;
DROP POLICY IF EXISTS feedback_history_write ON public.feedback_history;
--> statement-breakpoint
DROP POLICY IF EXISTS feedback_suggestions_read ON public.feedback_suggestions;
CREATE POLICY feedback_suggestions_read ON public.feedback_suggestions FOR SELECT TO authenticated
  USING (
    (
      deleted_at IS NULL
      AND (
        (
          clinic_id::text = (select current_setting('app.current_clinic', true))
          AND user_id::text = (select current_setting('app.current_user', true))
        )
        OR (
          clinic_id::text = (select current_clinic_id())
          AND user_id = (select auth.uid())
        )
      )
    )
    OR (select is_super_admin())
  );
--> statement-breakpoint
DROP POLICY IF EXISTS feedback_history_read ON public.feedback_history;
CREATE POLICY feedback_history_read ON public.feedback_history FOR SELECT TO authenticated
  USING (
    (
      action IN ('created', 'status_changed', 'archived')
      AND from_status IS DISTINCT FROM to_status
      AND EXISTS (
        SELECT 1
        FROM public.feedback_suggestions suggestion
        WHERE suggestion.id = feedback_id
          AND suggestion.clinic_id = feedback_history.clinic_id
          AND suggestion.deleted_at IS NULL
          AND (
            (
              suggestion.clinic_id::text = (select current_setting('app.current_clinic', true))
              AND suggestion.user_id::text = (select current_setting('app.current_user', true))
            )
            OR (
              suggestion.clinic_id::text = (select current_clinic_id())
              AND suggestion.user_id = (select auth.uid())
            )
          )
      )
    )
    OR (select is_super_admin())
  );
--> statement-breakpoint

-- ── Políticas do comando: só o autor da sessão, só a forma de um envio novo ──
CREATE POLICY feedback_suggestions_command_read ON public.feedback_suggestions FOR SELECT TO feedback_command
  USING (
    clinic_id::text = current_setting('app.current_clinic', true)
    AND user_id::text = current_setting('app.current_user', true)
  );
--> statement-breakpoint
CREATE POLICY feedback_suggestions_command_insert ON public.feedback_suggestions FOR INSERT TO feedback_command
  WITH CHECK (
    clinic_id::text = current_setting('app.current_clinic', true)
    AND user_id::text = current_setting('app.current_user', true)
    AND status = 'received'
    AND admin_notes IS NULL
    AND closed_at IS NULL
    AND deleted_at IS NULL
    AND attachments = '[]'::jsonb
  );
--> statement-breakpoint
CREATE POLICY feedback_history_command_insert ON public.feedback_history FOR INSERT TO feedback_command
  WITH CHECK (
    clinic_id::text = current_setting('app.current_clinic', true)
    AND changed_by::text = current_setting('app.current_user', true)
    AND action = 'created'
    AND from_status IS NULL
    AND to_status = 'received'
    AND note IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.feedback_suggestions suggestion
      WHERE suggestion.id = feedback_id
        AND suggestion.clinic_id = feedback_history.clinic_id
        AND suggestion.user_id::text = current_setting('app.current_user', true)
    )
  );
--> statement-breakpoint

-- ── Limite ajustável ───────────────────────────────────────────────────────
-- Para mudar, substitua esta função numa migration nova e acompanhe FEEDBACK_LIMIT e
-- FEEDBACK_WINDOW_MINUTES em submission.ts (o harness confere que os dois batem).
CREATE OR REPLACE FUNCTION public.feedback_rate_limit()
  RETURNS TABLE (max_new integer, window_minutes integer)
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT 5, 10;
$$;
--> statement-breakpoint

-- ── Protocolo: o mesmo UUIDv8 de feedbackProtocol (submission.ts) ─────────
CREATE OR REPLACE FUNCTION public.feedback_protocol(p_clinic uuid, p_user uuid, p_client_key uuid)
  RETURNS uuid
  LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  h text := encode(
    sha256(convert_to('feedback:' || p_clinic::text || ':' || p_user::text || ':' || lower(p_client_key::text), 'UTF8')),
    'hex'
  );
  v text := to_hex(((('x' || substr(h, 17, 1))::bit(4)::integer) & 3) | 8);
BEGIN
  RETURN (substr(h, 1, 8) || '-' || substr(h, 9, 4) || '-8' || substr(h, 14, 3) || '-'
    || v || substr(h, 18, 3) || '-' || substr(h, 21, 12))::uuid;
END;
$$;
--> statement-breakpoint

-- ── Repetição: o que já existe para este protocolo, só do autor da sessão ──
CREATE OR REPLACE FUNCTION public.feedback_submission_state(
  p_id uuid, p_title text, p_description text, p_category feedback_category, p_priority feedback_priority
) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_clinic text := current_setting('app.current_clinic', true);
  v_user text := current_setting('app.current_user', true);
  v_row record;
BEGIN
  IF v_clinic !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_user !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_clinic IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'Envio de feedback exige a pessoa e a clínica da sessão.' USING ERRCODE = '42501';
  END IF;
  SELECT s.title, s.description, s.category, s.priority, s.deleted_at INTO v_row
    FROM public.feedback_suggestions s
    WHERE s.id = p_id AND s.clinic_id = v_clinic::uuid AND s.user_id = v_user::uuid;
  IF NOT FOUND THEN
    RETURN 'none';
  END IF;
  IF v_row.deleted_at IS NOT NULL THEN
    RETURN 'removed';
  END IF;
  IF v_row.title = p_title AND v_row.description = p_description
     AND v_row.category = p_category AND v_row.priority = p_priority THEN
    RETURN 'same';
  END IF;
  RETURN 'different';
END;
$$;
--> statement-breakpoint

-- ── Envio: único caminho de escrita do autor ───────────────────────────────
CREATE OR REPLACE FUNCTION public.feedback_submit(
  p_client_key uuid,
  p_title text,
  p_description text,
  p_category feedback_category,
  p_priority feedback_priority,
  p_browser text,
  p_platform text,
  p_app_version text
) RETURNS TABLE (outcome text, protocol uuid, retry_after_minutes integer)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_variable
DECLARE
  v_clinic text := current_setting('app.current_clinic', true);
  v_user text := current_setting('app.current_user', true);
  v_protocol uuid;
  v_state text;
  v_max integer;
  v_window integer;
  v_oldest timestamptz;
BEGIN
  IF v_clinic !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_user !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR v_clinic IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'Envio de feedback exige a pessoa e a clínica da sessão.' USING ERRCODE = '42501';
  END IF;
  -- Mesmos limites do formulário (SubmitFeedbackSchema), já com os textos aparados.
  IF p_client_key IS NULL OR p_category IS NULL OR p_priority IS NULL
     OR p_title IS NULL OR p_title <> btrim(p_title) OR char_length(p_title) NOT BETWEEN 4 AND 160
     OR p_description IS NULL OR p_description <> btrim(p_description)
     OR char_length(p_description) NOT BETWEEN 10 AND 8000
     OR char_length(p_browser) > 512 OR char_length(p_platform) > 256 OR char_length(p_app_version) > 128 THEN
    RAISE EXCEPTION 'Relato de feedback inválido.' USING ERRCODE = '22023';
  END IF;

  v_protocol := public.feedback_protocol(v_clinic::uuid, v_user::uuid, p_client_key);
  -- Envios simultâneos do mesmo autor e clínica passam um de cada vez (mesma chave da 0072/E2.1).
  PERFORM pg_advisory_xact_lock(hashtextextended('feedback:' || v_clinic || ':' || v_user, 0));

  -- A repetição responde antes do limite: reenviar o que já foi aceito não consome envio novo.
  v_state := public.feedback_submission_state(v_protocol, p_title, p_description, p_category, p_priority);
  IF v_state <> 'none' THEN
    RETURN QUERY SELECT v_state, CASE WHEN v_state = 'removed' THEN NULL ELSE v_protocol END, NULL::integer;
    RETURN;
  END IF;

  SELECT l.max_new, l.window_minutes INTO v_max, v_window FROM public.feedback_rate_limit() l;
  SELECT min(recent.created_at) INTO v_oldest
    FROM (
      SELECT s.created_at
      FROM public.feedback_suggestions s
      WHERE s.clinic_id = v_clinic::uuid
        AND s.user_id = v_user::uuid
        AND s.created_at > now() - make_interval(mins => v_window)
      ORDER BY s.created_at DESC
      LIMIT v_max
    ) recent
    HAVING count(*) >= v_max;
  IF v_oldest IS NOT NULL THEN
    RETURN QUERY SELECT 'rate_limited'::text, NULL::uuid,
      greatest(1, ceil(extract(epoch FROM v_oldest + make_interval(mins => v_window) - now()) / 60)::integer);
    RETURN;
  END IF;

  INSERT INTO public.feedback_suggestions
    (id, clinic_id, user_id, title, description, category, priority, browser, platform, app_version)
  VALUES
    (v_protocol, v_clinic::uuid, v_user::uuid, p_title, p_description, p_category, p_priority,
     p_browser, p_platform, p_app_version);
  INSERT INTO public.feedback_history (clinic_id, feedback_id, action, to_status, changed_by)
  VALUES (v_clinic::uuid, v_protocol, 'created', 'received', v_user::uuid);

  RETURN QUERY SELECT 'created'::text, v_protocol, NULL::integer;
END;
$$;
--> statement-breakpoint

-- ── Execução: fixada ANTES da troca de dono, enquanto quem aplica ainda é o dono ──
-- A troca de dono reescreve as entradas do dono antigo para o novo e preserva as demais.
REVOKE ALL ON FUNCTION public.feedback_rate_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feedback_protocol(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feedback_submission_state(uuid, text, text, feedback_category, feedback_priority)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.feedback_submit(uuid, text, text, feedback_category, feedback_priority, text, text, text)
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.feedback_rate_limit() TO feedback_command, service_role;
GRANT EXECUTE ON FUNCTION public.feedback_protocol(uuid, uuid, uuid) TO feedback_command, service_role;
GRANT EXECUTE ON FUNCTION public.feedback_submission_state(uuid, text, text, feedback_category, feedback_priority)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.feedback_submit(uuid, text, text, feedback_category, feedback_priority, text, text, text)
  TO authenticated;
--> statement-breakpoint

-- ── Donos ──────────────────────────────────────────────────────────────────
-- Sem superusuário, o PostgreSQL exige que quem transfere possa assumir o novo dono (SET) e que o
-- novo dono tenha CREATE no schema. As duas autoridades são temporárias: concedidas aqui, retiradas
-- logo depois, na mesma transação. O vínculo administrativo automático que o PostgreSQL 16/17 dá ao
-- criador do papel (ADMIN, sem SET e sem INHERIT, concedido pelo superusuário de bootstrap) não pode
-- ser retirado por quem aplica e é aceito pela conferência final.
DO $$
DECLARE
  v_super boolean := (SELECT rolsuper FROM pg_roles WHERE rolname = current_user);
  v_temp_create boolean := false;
BEGIN
  IF NOT v_super THEN
    IF NOT has_schema_privilege('feedback_command', 'public', 'CREATE') THEN
      GRANT CREATE ON SCHEMA public TO feedback_command;
      v_temp_create := true;
    END IF;
    IF current_setting('server_version_num')::integer >= 160000 THEN
      EXECUTE format('GRANT feedback_command TO %I WITH INHERIT FALSE, SET TRUE', current_user);
    ELSE
      EXECUTE format('GRANT feedback_command TO %I', current_user);
    END IF;
  END IF;
  ALTER FUNCTION public.feedback_submission_state(uuid, text, text, feedback_category, feedback_priority)
    OWNER TO feedback_command;
  ALTER FUNCTION public.feedback_submit(uuid, text, text, feedback_category, feedback_priority, text, text, text)
    OWNER TO feedback_command;
  IF NOT v_super THEN
    EXECUTE format('REVOKE feedback_command FROM %I', current_user);
    IF v_temp_create THEN
      REVOKE CREATE ON SCHEMA public FROM feedback_command;
    END IF;
  END IF;
END $$;
--> statement-breakpoint

-- ── Conferência final no catálogo: qualquer desvio aborta a migration inteira ──
DO $$
DECLARE
  v_state regprocedure := 'public.feedback_submission_state(uuid, text, text, feedback_category, feedback_priority)';
  v_submit regprocedure := 'public.feedback_submit(uuid, text, text, feedback_category, feedback_priority, text, text, text)';
  v_protocol regprocedure := 'public.feedback_protocol(uuid, uuid, uuid)';
  v_limit regprocedure := 'public.feedback_rate_limit()';
  v_bad text;
  v_expected integer;
  v_total integer;
  v_ok integer;
BEGIN
  IF (SELECT count(*) FROM pg_proc WHERE oid IN (v_state, v_submit)
        AND proowner = 'feedback_command'::regrole AND prosecdef) <> 2 THEN
    RAISE EXCEPTION '0176: comando sem o dono feedback_command ou sem SECURITY DEFINER.' USING ERRCODE = '42501';
  END IF;
  IF has_schema_privilege('feedback_command', 'public', 'CREATE')
     OR NOT has_schema_privilege('feedback_command', 'public', 'USAGE') THEN
    RAISE EXCEPTION '0176: feedback_command precisa de USAGE e não pode ter CREATE no schema public.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_auth_members WHERE member = 'feedback_command'::regrole) THEN
    RAISE EXCEPTION '0176: feedback_command não pode ser membro de outro papel.' USING ERRCODE = '42501';
  END IF;
  -- Vínculos com o papel do comando: exatamente o contrato, por beneficiário, concedente e opções.
  --   superusuário aplicando (ou PostgreSQL 15): nenhum vínculo;
  --   sem superusuário no PostgreSQL 16+: só o ADMIN automático do criador, concedido pelo
  --   superusuário de bootstrap (oid 10), sem SET e sem INHERIT. O SET temporário da troca já saiu.
  v_expected := CASE
    WHEN (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)
         OR current_setting('server_version_num')::integer < 160000 THEN 0
    ELSE 1 END;
  SELECT count(*), string_agg(format('%s por %s (admin=%s)', member::regrole, grantor::regrole, admin_option), ', ')
    INTO v_total, v_bad
    FROM pg_auth_members WHERE roleid = 'feedback_command'::regrole;
  v_ok := 0;
  IF v_expected = 1 THEN
    EXECUTE 'SELECT count(*) FROM pg_auth_members
      WHERE roleid = ''feedback_command''::regrole AND member = $1::regrole AND grantor = 10
        AND admin_option AND NOT set_option AND NOT inherit_option'
      INTO v_ok USING current_user::text;
  END IF;
  IF v_total <> v_expected OR v_ok <> v_expected THEN
    RAISE EXCEPTION '0176: vínculos de feedback_command fora do contrato (esperado %): %', v_expected, coalesce(v_bad, 'nenhum')
      USING ERRCODE = '42501';
  END IF;
  -- Nenhuma execução para PUBLIC nem anon; authenticated só no envio e na repetição.
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
             WHERE p.oid IN (v_state, v_submit, v_protocol, v_limit) AND a.grantee = 0) THEN
    RAISE EXCEPTION '0176: PUBLIC ainda executa uma função de Feedback.' USING ERRCODE = '42501';
  END IF;
  IF has_function_privilege('anon', v_state, 'EXECUTE') OR has_function_privilege('anon', v_submit, 'EXECUTE')
     OR has_function_privilege('anon', v_protocol, 'EXECUTE') OR has_function_privilege('anon', v_limit, 'EXECUTE')
     OR has_function_privilege('authenticated', v_protocol, 'EXECUTE')
     OR has_function_privilege('authenticated', v_limit, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_state, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', v_submit, 'EXECUTE')
     OR NOT has_function_privilege('feedback_command', v_protocol, 'EXECUTE')
     OR NOT has_function_privilege('feedback_command', v_limit, 'EXECUTE') THEN
    RAISE EXCEPTION '0176: execução das funções de Feedback fora do contrato.' USING ERRCODE = '42501';
  END IF;
  -- Tabelas: só o dono, o service_role e o comando; o comando só SELECT e INSERT, sem repassar.
  SELECT string_agg(format('%s:%s:%s', c.relname,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type),
           ', ' ORDER BY c.relname, a.grantee, a.privilege_type)
    INTO v_bad
    FROM pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
   WHERE c.oid IN ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)
     AND a.grantee <> c.relowner
     AND a.grantee IS DISTINCT FROM (SELECT oid FROM pg_roles WHERE rolname = 'service_role')
     AND NOT (a.grantee = 'feedback_command'::regrole AND a.privilege_type IN ('SELECT', 'INSERT')
              AND NOT a.is_grantable);
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION '0176: grant de tabela fora do contrato nas tabelas de Feedback: %', v_bad USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM pg_class c, aclexplode(c.relacl) a
       WHERE c.oid IN ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)
         AND a.grantee = 'feedback_command'::regrole AND a.privilege_type IN ('SELECT', 'INSERT')) <> 4 THEN
    RAISE EXCEPTION '0176: feedback_command sem SELECT e INSERT nas duas tabelas.' USING ERRCODE = '42501';
  END IF;
  -- Colunas: só SELECT de authenticated, sem repassar, e exatamente nas colunas do resumo.
  SELECT string_agg(format('%s.%s:%s:%s', c.relname, at.attname,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END, a.privilege_type),
           ', ' ORDER BY c.relname, at.attnum, a.grantee, a.privilege_type)
    INTO v_bad
    FROM pg_class c
    JOIN pg_attribute at ON at.attrelid = c.oid AND at.attacl IS NOT NULL
    CROSS JOIN LATERAL aclexplode(at.attacl) a
   WHERE c.oid IN ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)
     AND NOT (a.grantee = 'authenticated'::regrole AND a.privilege_type = 'SELECT' AND NOT a.is_grantable
              AND c.relname || '.' || at.attname = ANY (ARRAY[
                'feedback_suggestions.id', 'feedback_suggestions.clinic_id', 'feedback_suggestions.user_id',
                'feedback_suggestions.title', 'feedback_suggestions.category', 'feedback_suggestions.priority',
                'feedback_suggestions.status', 'feedback_suggestions.created_at', 'feedback_suggestions.updated_at',
                'feedback_suggestions.deleted_at', 'feedback_history.id', 'feedback_history.clinic_id',
                'feedback_history.feedback_id', 'feedback_history.action', 'feedback_history.from_status',
                'feedback_history.to_status', 'feedback_history.created_at']));
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION '0176: grant de coluna fora do resumo do authenticated: %', v_bad USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM pg_attribute at, aclexplode(at.attacl) a
       WHERE at.attrelid IN ('public.feedback_suggestions'::regclass, 'public.feedback_history'::regclass)
         AND at.attacl IS NOT NULL AND a.grantee = 'authenticated'::regrole AND a.privilege_type = 'SELECT') <> 17 THEN
    RAISE EXCEPTION '0176: resumo do authenticated incompleto (esperadas 17 colunas).' USING ERRCODE = '42501';
  END IF;
END $$;
--> statement-breakpoint

INSERT INTO public._schema_version (version) VALUES ('0176-feedback-least-privilege')
ON CONFLICT (version) DO NOTHING;
