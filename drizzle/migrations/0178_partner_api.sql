-- 0178 - Leitura do parceiro por login próprio: schemas `partner_api` e `partner_internal` (C9 e C10 da Etapa 0).
--
-- POR QUÊ. O portal do parceiro lia os vínculos e a flag `parceiros` pela conexão administrativa
-- (`dbAdmin`, BYPASSRLS). Um erro no filtro do aplicativo vazava vínculos de outras pessoas, e nada
-- no banco impedia o portal de ler outra tabela. Decisão do proprietário (Mestre, 07/12/2026, I6):
-- UM LOGIN DE BANCO POR CONTA DE PARCEIRO. O banco passa a saber QUEM é o parceiro pela conexão
-- (`session_user`), em vez de confiar em parâmetro ou em GUC que uma sessão injetada forjaria; e um
-- parceiro não alcança a sessão de outro (`pg_cancel_backend`/`pg_terminate_backend` negados).
-- Contrato transportado do protótipo validado (`s01-fronteira.sql`, 47 checagens e 39 mutações),
-- na parte de leitura: papéis, mapa de logins, identidade, provisionamento e desligamento. O portão
-- de corte, o monitor, as escritas e os agregados do protótipo são da T-ORI-03 e NÃO entram aqui.
--
-- PAPÉIS (todos NOLOGIN; os logins dos parceiros nascem em `partner_internal.login_provisiona`):
--   qoro_partner              grupo: USAGE em partner_api e EXECUTE nas funções. Ninguém roda como ele.
--   qoro_partner_definer      dono das funções de `partner_api` (SECURITY DEFINER); lê só o que está abaixo.
--   qoro_partner_guard        dono de `login_encerra`; membro de cada login (INHERIT, sem SET), só para
--                             encerrar as sessões do login no desligamento.
--   qoro_partner_provisioner  dono de `login_provisiona`, `login_desliga` e `login_recolhe`; CREATEROLE, ADMIN só no grupo.
--
-- LOGIN POR PARCEIRO. Nome opaco gerado no banco (`qoro_p_` + 32 hex; `pg_roles` é legível por todos, então o
-- nome não leva o id da conta). LOGIN, NOINHERIT, CONNECTION LIMIT 2, membro do grupo com INHERIT e sem SET, e os
-- limites (statement 5 s, lock 2 s, idle in transaction 15 s, transaction 10 s, search_path vazio) em
-- `ALTER ROLE ... SET`. A senha é derivada no servidor (HMAC do segredo com o nome do papel); só o verificador
-- SCRAM chega aqui, e nenhuma senha entra em migration. Primeira chamada de `login_provisiona` sem verificador:
-- reserva o papel (NOLOGIN, fora do grupo) e devolve o nome. A segunda, com o verificador desse nome, o liga.
--
-- IDENTIDADE. `partner_internal.parceiro_da_sessao()` devolve a conta do login da sessão pelo mapa
-- `partner_internal.partner_logins`, só com o login ativo. Todas as funções de `partner_api` e as políticas do
-- dono usam essa identidade. NÃO há parâmetro de usuário nem `app.partner_user`: sessão de A com o uuid de B
-- não abre nada. O vínculo a consultar continua sendo parâmetro (`p_link`) e é conferido contra a conta do login.
--
-- LEITURAS DO DONO (colunas e linhas mínimas):
--   * `clinic_partner_links`: as colunas de leitura do portal (nunca o hash do convite), só da conta do login;
--   * `platform_settings`: só a linha da flag `parceiros`, lida DENTRO da função (sem cache, sem `dbAdmin`);
--   * `clinics`: só id e nome, e só das clínicas do vínculo da conta do login;
--   * `profiles`: só o `id`, e só da conta do login (a equipe vai ao painel);
--   * `lancamentos` e `payment_transactions`: só id/valores/datas, e só da clínica do vínculo que a função
--     validou, pela mesma chave de sessão `app.current_clinic` das políticas existentes.
-- A conferência `_ctx` recusa em silêncio (42501, mensagem única): vínculo de outra conta, vínculo que não está
-- `ativo`, capacidade ausente, sessão fora de AAL2, limites da sessão fora da faixa e flag desligada.
--
-- NÃO MUDA. As migrations 0176 e 0177. O convite aberto por e-mail (`hasOpenPartnerInvite`) é de quem ainda NÃO
-- tem login e segue pela conexão administrativa, no fluxo de aceite.
-- RECUO. Preferido: manter a 0178 e voltar só a aplicação (o portal fica sem vínculos). Remover os schemas e os
-- papéis é decisão de quem opera o ambiente; `partner_internal.login_desliga` desliga cada login antes.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0178: aplicar exige dono privilegiado.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('qoro_partner', 'qoro_partner_definer', 'qoro_partner_guard',
                                                       'qoro_partner_provisioner', 'qoro_partner_rt')) THEN
    RAISE EXCEPTION '0178: papel de parceiro já existe fora da cadeia de migrations; nada foi alterado.'
      USING ERRCODE = '42501';
  END IF;
  CREATE ROLE qoro_partner_definer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  CREATE ROLE qoro_partner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  CREATE ROLE qoro_partner_guard NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  CREATE ROLE qoro_partner_provisioner NOLOGIN NOSUPERUSER NOCREATEDB CREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;
--> statement-breakpoint
-- O provisionador administra o grupo (dar e tirar a associação dos logins que ele cria), sem herdar nem assumir o grupo.
GRANT qoro_partner TO qoro_partner_provisioner WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
--> statement-breakpoint
CREATE SCHEMA partner_api;
--> statement-breakpoint
-- `partner_internal` já existe (0177, vagas); a 0178 só acrescenta objetos a ele.
REVOKE ALL ON SCHEMA partner_api, partner_internal FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA partner_api TO qoro_partner, qoro_partner_definer;
--> statement-breakpoint
GRANT USAGE ON SCHEMA partner_internal TO qoro_partner_definer, qoro_partner_guard, qoro_partner_provisioner;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO qoro_partner_definer, qoro_partner_provisioner;
--> statement-breakpoint
-- A-01. As políticas existentes chamam estes auxiliares da 0006. O migrador não pode
-- conceder USAGE em auth. Ler os mesmos campos de sessão que auth.jwt() preserva
-- a precedência do singular e o erro para JSON inválido sem dar acesso ao esquema.
-- CREATE OR REPLACE conserva identidade, dono e permissões anteriores, inclusive
-- quando os três auxiliares já usam essa definição.
CREATE OR REPLACE FUNCTION public.current_platform_role() RETURNS text
  LANGUAGE sql STABLE
  SET search_path = public, pg_temp
  RETURN coalesce(coalesce(nullif(pg_catalog.current_setting('request.jwt.claim', true), ''),
                           nullif(pg_catalog.current_setting('request.jwt.claims', true), ''))::pg_catalog.jsonb
                  OPERATOR(pg_catalog.->>) 'app_role', '');
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.is_super_admin() RETURNS boolean
  LANGUAGE sql STABLE
  SET search_path = public, pg_temp
  RETURN public.current_platform_role() = 'super_admin';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.current_clinic_id() RETURNS text
  LANGUAGE sql STABLE
  SET search_path = public, pg_temp
  RETURN coalesce(coalesce(nullif(pg_catalog.current_setting('request.jwt.claim', true), ''),
                           nullif(pg_catalog.current_setting('request.jwt.claims', true), ''))::pg_catalog.jsonb
                  OPERATOR(pg_catalog.->>) 'clinic_id', '');
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.current_clinic_id(), public.current_platform_role(), public.is_super_admin()
  TO qoro_partner_definer;
--> statement-breakpoint

-- ── Mapa login ↔ conta de parceiro ──────────────────────────────────────────
-- Uma linha por conta e um papel por linha: dois parceiros nunca dividem login. 'ativo' ⇔ LOGIN ⇔ membro de
-- qoro_partner com INHERIT; 'desligado' = papel reservado ou desligado, NOLOGIN e fora do grupo. Só o
-- provisionador grava. O dono das funções lê só a linha do login da sessão; o guard lê `role_oid` de todas.
CREATE TABLE partner_internal.partner_logins (
  user_id uuid PRIMARY KEY,
  role_oid oid NOT NULL CONSTRAINT partner_logins_role_oid_key UNIQUE,
  role_name text NOT NULL CONSTRAINT partner_logins_role_name_key UNIQUE
    CONSTRAINT partner_logins_role_name_formato CHECK (role_name ~ '^qoro_p_[0-9a-f]{32}$'),
  estado text NOT NULL CHECK (estado IN ('ativo', 'desligado')),
  criado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  atualizado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  desligado_em timestamptz
);
--> statement-breakpoint
REVOKE ALL ON partner_internal.partner_logins FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT (role_oid) ON partner_internal.partner_logins TO qoro_partner_guard;
--> statement-breakpoint
GRANT SELECT (user_id, role_oid, estado) ON partner_internal.partner_logins TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON partner_internal.partner_logins TO qoro_partner_provisioner;
--> statement-breakpoint
ALTER TABLE partner_internal.partner_logins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY partner_logins_definer ON partner_internal.partner_logins AS PERMISSIVE FOR SELECT TO qoro_partner_definer
  USING (role_oid = (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname = session_user));
--> statement-breakpoint
CREATE POLICY partner_logins_definer_guard ON partner_internal.partner_logins AS RESTRICTIVE FOR ALL TO qoro_partner_definer
  USING (role_oid = (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname = session_user)) WITH CHECK (false);
--> statement-breakpoint
CREATE POLICY partner_logins_guard ON partner_internal.partner_logins AS PERMISSIVE FOR SELECT TO qoro_partner_guard
  USING (true);
--> statement-breakpoint
CREATE POLICY partner_logins_provisioner ON partner_internal.partner_logins AS PERMISSIVE FOR ALL
  TO qoro_partner_provisioner USING (true) WITH CHECK (true);
--> statement-breakpoint

-- ── Leituras do dono das funções e do provisionador ─────────────────────────
GRANT SELECT (id, clinic_id, kind, status, user_id, capabilities, acesso_desde)
  ON public.clinic_partner_links TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT (user_id, status) ON public.clinic_partner_links TO qoro_partner_provisioner;
--> statement-breakpoint
GRANT SELECT (id, nome) ON public.clinics TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT (key, value) ON public.platform_settings TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT (id) ON public.profiles TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT (id, clinic_id, due_date) ON public.lancamentos TO qoro_partner_definer;
--> statement-breakpoint
GRANT SELECT (clinic_id, lancamento_id, amount, occurred_at) ON public.payment_transactions TO qoro_partner_definer;
--> statement-breakpoint

-- ── Identidade pela sessão ──────────────────────────────────────────────────
-- A conta do login da sessão, só com o login ativo. O parceiro não troca `session_user`: não tem SET ROLE em
-- nada, e SET SESSION AUTHORIZATION é só de superusuário. Login fora do mapa ou desligado = NULL (falha fechada).
CREATE FUNCTION partner_internal.parceiro_da_sessao() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN (SELECT CASE WHEN count(*) = 1 THEN (array_agg(m.user_id))[1] END
    FROM partner_internal.partner_logins m
   WHERE m.role_oid = (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname = session_user)
     AND m.estado = 'ativo');
END
$$;
--> statement-breakpoint

-- N-47 (F3): os quatro limites da sessão dentro da faixa do login (zero = sem limite = fora). São
-- parâmetros USERSET: o próprio login consegue mudá-los, e o PostgreSQL não impede isso a um papel comum. Por
-- isso cada chamada confere e falha fechada. Sem transaction_timeout (PostgreSQL < 17) o valor é NULL = fora.
-- C10: lê só os quatro parâmetros (`current_setting`). A visão `pg_settings` monta TODOS os parâmetros do
-- servidor a cada chamada e era o maior custo fixo do portal. plpgsql guarda o plano na conexão.
CREATE FUNCTION partner_internal.limites_ok() RETURNS boolean
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RETURN COALESCE(
        current_setting('statement_timeout', true)::interval BETWEEN interval '1 ms' AND interval '5 s'
    AND current_setting('lock_timeout', true)::interval BETWEEN interval '1 ms' AND interval '2 s'
    AND current_setting('idle_in_transaction_session_timeout', true)::interval BETWEEN interval '1 ms' AND interval '15 s'
    AND current_setting('transaction_timeout', true)::interval BETWEEN interval '1 ms' AND interval '10 s', false);
END
$$;
--> statement-breakpoint

-- Porta de toda função de partner_api: identidade pelo login e limites dentro da faixa, ou 42501 neutro.
CREATE FUNCTION partner_internal.sessao_exige() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user uuid := partner_internal.parceiro_da_sessao();
BEGIN
  IF v_user IS NULL OR NOT partner_internal.limites_ok() THEN
    RAISE EXCEPTION 'acesso negado' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END
$$;
--> statement-breakpoint

-- ── Políticas do dono (todas pela identidade do login) ──────────────────────
-- Vínculos: só os da conta do login.
CREATE POLICY partner_links_partner_read ON public.clinic_partner_links FOR SELECT TO qoro_partner_definer
  USING (user_id = (select partner_internal.parceiro_da_sessao()));
--> statement-breakpoint
CREATE POLICY partner_links_provisioner_read ON public.clinic_partner_links FOR SELECT TO qoro_partner_provisioner
  USING (status IN ('ativo', 'suspenso'));
--> statement-breakpoint
-- Flag: só a linha que o portal precisa.
CREATE POLICY platform_settings_partner_read ON public.platform_settings FOR SELECT TO qoro_partner_definer
  USING (key = 'parceiros');
--> statement-breakpoint
-- Clínica: só as do vínculo da conta do login.
CREATE POLICY clinics_partner_read ON public.clinics FOR SELECT TO qoro_partner_definer
  USING (EXISTS (SELECT 1 FROM public.clinic_partner_links l
                  WHERE l.clinic_id = clinics.id
                    AND l.user_id = (select partner_internal.parceiro_da_sessao())
                    AND l.status IN ('ativo', 'suspenso')));
--> statement-breakpoint
-- Perfil: só o `id` e só da conta do login. Responde "esta pessoa é da equipe?" sem nome, papel, clínica nem
-- qualquer outra coluna (o portal não lê o perfil, só decide o destino).
CREATE POLICY profiles_partner_read ON public.profiles FOR SELECT TO qoro_partner_definer
  USING (id = (select partner_internal.parceiro_da_sessao()));
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION partner_internal.parceiro_da_sessao(), partner_internal.limites_ok(),
                          partner_internal.sessao_exige() TO qoro_partner_definer;
--> statement-breakpoint

-- ── Interface: partner_api.* (SECURITY DEFINER, search_path fixo, dono qoro_partner_definer) ─────────────
-- Conta do login da sessão. O aplicativo confere que é a conta autenticada antes de usar a conexão.
CREATE FUNCTION partner_api.identidade() RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT partner_internal.sessao_exige()
$$;
--> statement-breakpoint

-- Vínculos do portal: mesma forma e ordem da leitura anterior. Flag desligada = nenhuma linha.
CREATE FUNCTION partner_api.acessos()
  RETURNS TABLE (id text, "clinicName" text, kind text, status text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := partner_internal.sessao_exige();
BEGIN
  IF NOT COALESCE((SELECT s.value = 'true'::jsonb FROM public.platform_settings s WHERE s.key = 'parceiros'), false) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT l.id::text, c.nome, l.kind, l.status
      FROM public.clinic_partner_links l
      JOIN public.clinics c ON c.id = l.clinic_id
     WHERE l.user_id = v_user AND l.status IN ('ativo', 'suspenso')
     ORDER BY c.nome, l.kind;
END
$$;
--> statement-breakpoint

-- Portal: a conta do login tem perfil de equipe? Mesma regra da leitura anterior (qualquer linha em
-- `profiles`, ativa ou não), para a equipe ir ao painel em vez do portal. Não depende da flag.
CREATE FUNCTION partner_api.perfil_de_equipe() RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user uuid := partner_internal.sessao_exige();
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user);
END
$$;
--> statement-breakpoint

-- Conferência comum. Devolve a clínica e o início do histórico, ou recusa com 42501 e mensagem única.
CREATE FUNCTION partner_api._ctx(p_link uuid, p_aal text, p_capability text, OUT o_clinic uuid, OUT o_desde date)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user uuid := partner_internal.sessao_exige();
BEGIN
  SELECT l.clinic_id, l.acesso_desde INTO o_clinic, o_desde
    FROM public.clinic_partner_links l
   WHERE l.id = p_link AND l.user_id = v_user AND l.status = 'ativo'
     AND p_capability = ANY (l.capabilities);
  IF p_aal IS DISTINCT FROM 'aal2' OR o_clinic IS NULL
     OR NOT COALESCE((SELECT s.value = 'true'::jsonb FROM public.platform_settings s
                       WHERE s.key = 'parceiros'), false) THEN
    RAISE EXCEPTION 'acesso negado' USING ERRCODE = '42501';
  END IF;
END
$$;
--> statement-breakpoint

-- Leitura financeira do mês para o contador, com o mesmo trabalho da leitura da equipe: lançamentos
-- com vencimento no período, pagamentos com ocorrência no período, vinculados, clínicas e total.
-- O período é [de, até) em America/Sao_Paulo, limitado ao início do histórico do vínculo (DJ-21).
CREATE FUNCTION partner_api.financeiro_mes(p_link uuid, p_aal text, p_de date, p_ate date)
  RETURNS TABLE (lancamentos integer, pagamentos integer, vinculados integer, clinicas integer, total numeric)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE
  v_clinic uuid;
  v_desde date;
  v_de date;
  v_ini timestamptz;
  v_fim timestamptz;
BEGIN
  SELECT c.o_clinic, c.o_desde INTO v_clinic, v_desde FROM partner_api._ctx(p_link, p_aal, 'con:lancamentos') c;
  v_de := GREATEST(p_de, v_desde);
  v_ini := v_de::timestamp AT TIME ZONE 'America/Sao_Paulo';
  v_fim := p_ate::timestamp AT TIME ZONE 'America/Sao_Paulo';
  PERFORM set_config('app.current_clinic', v_clinic::text, true);
  RETURN QUERY
    SELECT (SELECT count(*)::int FROM public.lancamentos x
             WHERE x.clinic_id = v_clinic AND x.due_date >= v_de AND x.due_date < p_ate),
           count(*)::int, count(DISTINCT t.lancamento_id)::int,
           (count(*) > 0)::int, -- clínicas distintas: o WHERE já fixa uma só, sem ordenar de novo para contar
           COALESCE(sum(t.amount), 0)
      FROM public.payment_transactions t
     WHERE t.clinic_id = v_clinic AND t.occurred_at >= v_ini AND t.occurred_at < v_fim;
  PERFORM set_config('app.current_clinic', '', true);
END
$$;
--> statement-breakpoint

-- ── Logins dos parceiros ────────────────────────────────────────────────────
-- Encerramento das sessões de um login do mapa (dono: guard, membro de cada login; EXECUTE só do
-- provisionador, de dentro de login_desliga). Login fora do mapa = nega.
CREATE FUNCTION partner_internal.login_encerra(p_role oid) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_pid integer;
  v_n integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM partner_internal.partner_logins m WHERE m.role_oid = p_role) THEN
    RAISE EXCEPTION 'login fora do mapa' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.pg_stat_clear_snapshot();
  FOR v_pid IN SELECT a.pid FROM pg_catalog.pg_stat_activity a
                WHERE a.usesysid = p_role AND a.pid <> pg_catalog.pg_backend_pid() LOOP
    IF pg_catalog.pg_terminate_backend(v_pid) THEN
      v_n := v_n + 1;
    END IF;
  END LOOP;
  RETURN v_n;
END $$;
--> statement-breakpoint

-- Provisionamento (dono: provisionador; EXECUTE só do papel do servidor que roda a saga do vínculo). Entrada
-- validada (uuid e verificador SCRAM por expressão regular; a senha em texto nunca passa pelo SQL), nome gerado
-- aqui, format('%I')/format('%L'), só conta com vínculo ativo ou suspenso, idempotente; devolve o nome do papel.
-- Verificador (I1): sal (10 a 66 bytes) e as duas chaves (32 bytes) em base64 canônico. Um texto que o PostgreSQL
-- não reconhece como verificador seria tratado como senha em texto, e o próprio texto passaria a autenticar.
-- Vínculo (D3): a linha do mapa é travada antes de conferir o vínculo. Primeiro provisionamento simultâneo (D4):
-- quem perde a corrida pela chave da conta tem o bloco desfeito (sem papel órfão) e devolve o nome que a outra
-- chamada gravou. Sem verificador: reserva (cria o papel NOLOGIN, fora do grupo, mapa 'desligado') ou só devolve o
-- nome. Com verificador: exige o papel reservado e reaplica a forma inteira (LOGIN, NOINHERIT, CONNECTION LIMIT 2,
-- senha, grupo com INHERIT e sem SET, guard, limites; tira padrões a mais, inclusive por base). Atributos que só um
-- superusuário daria (SUPERUSER, CREATEDB, REPLICATION, BYPASSRLS) o provisionador não tira: nega.
CREATE FUNCTION partner_internal.login_provisiona(p_user uuid, p_verificador text) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_nome text;
  v_oid oid;
  v_db name;
  v_no_mapa boolean;
  v_restricao text;
BEGIN
  IF p_user IS NULL OR (p_verificador IS NOT NULL AND p_verificador !~
      ('^SCRAM-SHA-256\$[1-9][0-9]{3,6}:(?:[A-Za-z0-9+/]{4}){3,21}'
       '(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=|[A-Za-z0-9+/][AQgw]==)'
       '\$[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=:[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$')) THEN
    RAISE EXCEPTION 'provisionamento: entrada inválida' USING ERRCODE = '22023';
  END IF;
  SELECT m.role_name, m.role_oid INTO v_nome, v_oid FROM partner_internal.partner_logins m
   WHERE m.user_id = p_user FOR UPDATE;
  v_no_mapa := NOT FOUND;
  IF NOT EXISTS (SELECT 1 FROM public.clinic_partner_links l
                  WHERE l.user_id = p_user AND l.status IN ('ativo', 'suspenso')) THEN
    RAISE EXCEPTION 'provisionamento: conta sem vínculo ativo' USING ERRCODE = '42501';
  END IF;
  IF v_no_mapa THEN
    IF p_verificador IS NOT NULL THEN
      RAISE EXCEPTION 'provisionamento: reserve o papel antes (chamada sem verificador)' USING ERRCODE = '55000';
    END IF;
    v_nome := 'qoro_p_' || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
    BEGIN
      EXECUTE pg_catalog.format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION '
                                'NOBYPASSRLS CONNECTION LIMIT 2', v_nome);
      SELECT r.oid INTO v_oid FROM pg_catalog.pg_roles r WHERE r.rolname = v_nome;
      INSERT INTO partner_internal.partner_logins (user_id, role_oid, role_name, estado)
      VALUES (p_user, v_oid, v_nome, 'desligado');
      RETURN v_nome;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_restricao = CONSTRAINT_NAME;
      IF v_restricao IS DISTINCT FROM 'partner_logins_pkey' THEN
        RAISE;
      END IF;
    END;
    SELECT m.role_name, m.role_oid INTO v_nome, v_oid FROM partner_internal.partner_logins m
     WHERE m.user_id = p_user FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'provisionamento: reserva simultânea, repita' USING ERRCODE = '40001';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.oid = v_oid AND r.rolname = v_nome) THEN
    RAISE EXCEPTION 'provisionamento: mapa divergente do catálogo' USING ERRCODE = '55000';
  END IF;
  IF p_verificador IS NULL THEN
    RETURN v_nome;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE r.oid = v_oid
              AND (r.rolsuper OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)) THEN
    RAISE EXCEPTION 'provisionamento: papel com atributo fora do desenho' USING ERRCODE = '42501';
  END IF;
  EXECUTE pg_catalog.format('ALTER ROLE %I LOGIN NOINHERIT NOCREATEROLE CONNECTION LIMIT 2 PASSWORD %L',
                            v_nome, p_verificador);
  EXECUTE pg_catalog.format('GRANT qoro_partner TO %I WITH INHERIT TRUE, SET FALSE', v_nome);
  EXECUTE pg_catalog.format('GRANT %I TO qoro_partner_guard WITH INHERIT TRUE, SET FALSE', v_nome);
  FOR v_db IN SELECT d.datname FROM pg_catalog.pg_db_role_setting s JOIN pg_catalog.pg_database d ON d.oid = s.setdatabase
               WHERE s.setrole = v_oid LOOP
    EXECUTE pg_catalog.format('ALTER ROLE %I IN DATABASE %I RESET ALL', v_nome, v_db);
  END LOOP;
  EXECUTE pg_catalog.format('ALTER ROLE %I RESET ALL', v_nome);
  EXECUTE pg_catalog.format('ALTER ROLE %I SET statement_timeout = %L', v_nome, '5s');
  EXECUTE pg_catalog.format('ALTER ROLE %I SET lock_timeout = %L', v_nome, '2s');
  EXECUTE pg_catalog.format('ALTER ROLE %I SET idle_in_transaction_session_timeout = %L', v_nome, '15s');
  EXECUTE pg_catalog.format('ALTER ROLE %I SET transaction_timeout = %L', v_nome, '10s');
  EXECUTE pg_catalog.format('ALTER ROLE %I SET search_path = %L', v_nome, '');
  UPDATE partner_internal.partner_logins
     SET estado = 'ativo', atualizado_em = pg_catalog.clock_timestamp(), desligado_em = NULL
   WHERE user_id = p_user;
  RETURN v_nome;
END $$;
--> statement-breakpoint

-- Desligamento (dono: provisionador; EXECUTE só da saga): NOLOGIN e sem senha, fora do grupo, mapa 'desligado' e
-- sessões encerradas pelo guard, nesta ordem e na mesma transação. Sem a senha a recusa é 28P01, com a qual o
-- pooler desfaz o pool na primeira tentativa; só NOLOGIN devolve 28000 e ele reconecta sem parar. Chamado quando a conta fica sem vínculo ativo ou
-- suspenso. Idempotente: conta fora do mapa ou já desligada = 0 sessões. Uma reconexão entre o encerramento e o
-- COMMIT sobrevive, mas depois do COMMIT não alcança partner_api (fora do grupo e fora do mapa ativo); chamar de
-- novo a encerra.
CREATE FUNCTION partner_internal.login_desliga(p_user uuid) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_nome text;
  v_oid oid;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'desligamento: entrada inválida' USING ERRCODE = '22023';
  END IF;
  SELECT m.role_name, m.role_oid INTO v_nome, v_oid FROM partner_internal.partner_logins m
   WHERE m.user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  EXECUTE pg_catalog.format('ALTER ROLE %I NOLOGIN PASSWORD NULL', v_nome);
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members am
              WHERE am.member = v_oid AND am.roleid = 'qoro_partner'::regrole) THEN
    EXECUTE pg_catalog.format('REVOKE qoro_partner FROM %I', v_nome);
  END IF;
  UPDATE partner_internal.partner_logins
     SET estado = 'desligado', desligado_em = coalesce(desligado_em, pg_catalog.clock_timestamp()),
         atualizado_em = pg_catalog.clock_timestamp()
   WHERE user_id = p_user;
  RETURN partner_internal.login_encerra(v_oid);
END $$;
--> statement-breakpoint

-- Recolhimento (dono: provisionador; EXECUTE só da saga): desliga todo login ativo cuja conta ficou sem vínculo
-- ativo ou suspenso. Roda depois de revogar ou substituir e no cron diário, que repete o que tiver falhado. A linha
-- do mapa é travada ANTES da conferência, a mesma trava do provisionamento: um aceite em curso não perde o login
-- que acabou de ganhar. Também encerra a sessão que sobrou de um login já desligado (reconexão antes do COMMIT):
-- quem chama repete depois de confirmado. Devolve quantos logins desligou.
CREATE FUNCTION partner_internal.login_recolhe() RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_user uuid;
  v_estado text;
  v_total integer := 0;
BEGIN
  PERFORM pg_catalog.pg_stat_clear_snapshot();
  FOR v_user IN
    SELECT m.user_id FROM partner_internal.partner_logins m
     WHERE (m.estado = 'ativo'
            OR EXISTS (SELECT 1 FROM pg_catalog.pg_stat_activity a WHERE a.usesysid = m.role_oid))
       AND NOT EXISTS (SELECT 1 FROM public.clinic_partner_links l
                        WHERE l.user_id = m.user_id AND l.status IN ('ativo', 'suspenso'))
     ORDER BY m.user_id
  LOOP
    SELECT m.estado INTO v_estado FROM partner_internal.partner_logins m WHERE m.user_id = v_user FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM public.clinic_partner_links l
                    WHERE l.user_id = v_user AND l.status IN ('ativo', 'suspenso')) THEN
      PERFORM partner_internal.login_desliga(v_user);
      v_total := v_total + (v_estado = 'ativo')::integer;
    END IF;
  END LOOP;
  RETURN v_total;
END $$;
--> statement-breakpoint

-- ── Execução ────────────────────────────────────────────────────────────────
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA partner_api FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
-- Só as funções desta migration: as da 0177 em partner_internal têm outro dono (qoro_seats_owner) e já foram fechadas lá.
REVOKE ALL ON FUNCTION partner_internal.parceiro_da_sessao(), partner_internal.limites_ok(),
                       partner_internal.sessao_exige(), partner_internal.login_encerra(oid),
                       partner_internal.login_provisiona(uuid, text), partner_internal.login_desliga(uuid),
                       partner_internal.login_recolhe()
  FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION partner_api.identidade(), partner_api.acessos(), partner_api.perfil_de_equipe(),
                          partner_api.financeiro_mes(uuid, text, date, date) TO qoro_partner;
--> statement-breakpoint
-- `_ctx` é só das outras funções, que rodam como o dono.
GRANT EXECUTE ON FUNCTION partner_api._ctx(uuid, text, text) TO qoro_partner_definer;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION partner_internal.login_encerra(oid) TO qoro_partner_provisioner;
--> statement-breakpoint

-- ── Troca de dono ───────────────────────────────────────────────────────────
-- Interface para o definidor, encerramento para o guard, provisionamento para o provisionador. Sem superusuário,
-- quem transfere precisa poder assumir o novo dono (SET) e o novo dono precisa de CREATE no schema: as
-- autoridades são temporárias e saem na mesma transação (padrão da 0176/0177).
-- EXECUTE do provisionamento: o papel do servidor que roda a saga do vínculo. As sagas rodam pelo dbAdmin, que
-- conecta pelo DATABASE_URL como o papel que aplica esta migration: daí current_user.
DO $$
DECLARE
  f regprocedure;
  v_saga constant name := current_user;
BEGIN
  GRANT CREATE ON SCHEMA partner_api TO qoro_partner_definer;
  GRANT CREATE ON SCHEMA partner_internal TO qoro_partner_guard, qoro_partner_provisioner;
  EXECUTE format('GRANT qoro_partner_definer TO %I WITH INHERIT FALSE, SET TRUE', v_saga);
  EXECUTE format('GRANT qoro_partner_guard TO %I WITH INHERIT FALSE, SET TRUE', v_saga);
  EXECUTE format('GRANT qoro_partner_provisioner TO %I WITH INHERIT FALSE, SET TRUE', v_saga);
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'partner_api'::regnamespace LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO qoro_partner_definer', f);
  END LOOP;
  EXECUTE 'ALTER FUNCTION partner_internal.login_encerra(oid) OWNER TO qoro_partner_guard';
  FOREACH f IN ARRAY ARRAY['partner_internal.login_provisiona(uuid, text)',
                           'partner_internal.login_desliga(uuid)',
                           'partner_internal.login_recolhe()']::regprocedure[] LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO qoro_partner_provisioner', f);
  END LOOP;
  EXECUTE 'SET ROLE qoro_partner_provisioner';
  EXECUTE format('GRANT EXECUTE ON FUNCTION partner_internal.login_provisiona(uuid, text), '
                 'partner_internal.login_desliga(uuid), partner_internal.login_recolhe() TO %I', v_saga);
  EXECUTE 'RESET ROLE';
  EXECUTE format('REVOKE qoro_partner_definer FROM %I', v_saga);
  EXECUTE format('REVOKE qoro_partner_guard FROM %I', v_saga);
  EXECUTE format('REVOKE qoro_partner_provisioner FROM %I', v_saga);
  REVOKE CREATE ON SCHEMA partner_api FROM qoro_partner_definer;
  REVOKE CREATE ON SCHEMA partner_internal FROM qoro_partner_guard, qoro_partner_provisioner;
END $$;
--> statement-breakpoint

-- ── Conferência final no catálogo ───────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc p
       WHERE p.pronamespace = 'partner_api'::regnamespace AND p.prosecdef
         AND p.proowner = 'qoro_partner_definer'::regrole) <> 5
     OR (SELECT count(*) FROM pg_proc p
          WHERE p.pronamespace = 'partner_api'::regnamespace) <> 5
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = 'partner_internal.login_encerra(oid)'::regprocedure
                       AND p.prosecdef AND p.proowner = 'qoro_partner_guard'::regrole)
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = 'partner_internal.login_provisiona(uuid, text)'::regprocedure
                       AND p.prosecdef AND p.proowner = 'qoro_partner_provisioner'::regrole)
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = 'partner_internal.login_desliga(uuid)'::regprocedure
                       AND p.prosecdef AND p.proowner = 'qoro_partner_provisioner'::regrole)
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = 'partner_internal.login_recolhe()'::regprocedure
                       AND p.prosecdef AND p.proowner = 'qoro_partner_provisioner'::regrole) THEN
    RAISE EXCEPTION '0178: funções de partner_api/partner_internal sem o dono do contrato.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE (p.pronamespace = 'partner_api'::regnamespace
                     OR p.oid IN ('partner_internal.parceiro_da_sessao()'::regprocedure,
                                  'partner_internal.limites_ok()'::regprocedure,
                                  'partner_internal.sessao_exige()'::regprocedure,
                                  'partner_internal.login_encerra(oid)'::regprocedure,
                                  'partner_internal.login_provisiona(uuid, text)'::regprocedure,
                                  'partner_internal.login_desliga(uuid)'::regprocedure,
                                  'partner_internal.login_recolhe()'::regprocedure))
                AND (a.grantee = 0 OR a.grantee IN ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))) THEN
    RAISE EXCEPTION '0178: PUBLIC, anon, authenticated ou service_role executa função de parceiro.' USING ERRCODE = '42501';
  END IF;
  -- Nenhum papel do contrato faz login por conta própria nem nasce com associação além da prevista.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('qoro_partner', 'qoro_partner_definer', 'qoro_partner_guard',
                                                       'qoro_partner_provisioner') AND rolcanlogin)
     OR (SELECT count(*) FROM pg_auth_members WHERE roleid = 'qoro_partner'::regrole
            AND member = 'qoro_partner_provisioner'::regrole) <> 1
     -- além do provisionador só o ADMIN OPTION que o PostgreSQL dá a quem cria o papel (sem SET nem herança).
     OR EXISTS (SELECT 1 FROM pg_auth_members WHERE roleid = 'qoro_partner'::regrole
                   AND member <> 'qoro_partner_provisioner'::regrole AND (set_option OR inherit_option))
     OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member IN ('qoro_partner'::regrole, 'qoro_partner_definer'::regrole,
                                                               'qoro_partner_guard'::regrole)) THEN
    RAISE EXCEPTION '0178: papel de parceiro com login ou associação fora do contrato.' USING ERRCODE = '42501';
  END IF;
  -- O grupo dos parceiros não lê nada fora das funções, e o dono só lê o que o contrato nomeia.
  IF has_schema_privilege('qoro_partner', 'public', 'CREATE')
     OR has_schema_privilege('qoro_partner', 'partner_api', 'CREATE')
     OR has_schema_privilege('qoro_partner', 'partner_internal', 'USAGE')
     OR has_schema_privilege('qoro_partner_definer', 'partner_api', 'CREATE')
     OR has_table_privilege('qoro_partner', 'public.clinic_partner_links', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'public.clinics', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'public.platform_settings', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'public.payment_transactions', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'public.lancamentos', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'public.profiles', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner', 'partner_internal.partner_logins', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_column_privilege('qoro_partner_definer', 'public.profiles', 'role', 'SELECT')
     OR has_column_privilege('qoro_partner_definer', 'public.profiles', 'nome', 'SELECT')
     OR has_table_privilege('qoro_partner_definer', 'public.profiles', 'INSERT,UPDATE,DELETE')
     OR has_column_privilege('qoro_partner', 'public.clinic_partner_links', 'convite_token_sha256', 'SELECT')
     OR has_column_privilege('qoro_partner_definer', 'public.clinic_partner_links', 'convite_token_sha256', 'SELECT')
     OR has_column_privilege('qoro_partner_definer', 'public.clinic_partner_links', 'convidado_email', 'SELECT')
     OR has_table_privilege('qoro_partner_definer', 'public.clinic_partner_links', 'INSERT,UPDATE,DELETE')
     OR has_table_privilege('qoro_partner_provisioner', 'public.clinic_partner_links', 'INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION '0178: privilégio do portal fora do contrato.' USING ERRCODE = '42501';
  END IF;
END $$;
--> statement-breakpoint

INSERT INTO public._schema_version (version) VALUES ('0178-partner-api')
ON CONFLICT (version) DO NOTHING;
