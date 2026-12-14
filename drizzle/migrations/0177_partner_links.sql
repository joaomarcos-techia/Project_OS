-- 0177 - Vagas de parceiro: 1 contador e 1 agência por clínica paga (T-ORI-03, E-01 a E-04).
--
-- ORIGEM. Protótipo provado do Orion (ORI-PARCEIROS-VAGAS, scripts/vagas-parceiro.sql, fd33f89c…),
-- ordem complementar do João §2 a §5 e §13. Diferenças para o schema real:
--   * equipe = `profiles`; trilha = `audit_events`; trial restrito = `trial_access_policies`;
--   * gestor só gere com `manage:partners` concedida individualmente por um owner (DJ-18);
--   * o ator tem de ser a pessoa da sessão (`app.current_user`);
--   * capacidades limitadas ao catálogo da categoria (E-02);
--   * o aceite (`parceiro_convite_aceitar`, T-PAR-02) é a única escrita que cria vínculo `ativo`.
--     Só o servidor o executa; o banco confere o e-mail confirmado e barra equipe + parceiro
--     na mesma identidade, nos dois sentidos.
--
-- REGRA. Quantidade: índice único parcial `clinic_partner_links_uma_vaga`. Quem pode ter vaga:
-- `partner_internal.vagas_elegivel`. Prazo do convite: `partner_internal.vagas_prazo_convite`.
-- Escrita só pelas funções `parceiro_*` (dono `qoro_seats_owner`, NOLOGIN, NOBYPASSRLS).
--
-- DONOS. As auxiliares que leem tabelas da clínica ou gravam a trilha (`vagas_exige_gestor`,
-- `vagas_elegivel`, `vagas_inicio_acesso`, `vagas_audita`, `vagas_trava_trial`) ficam com o migrator: as policies antigas
-- dessas tabelas valem para PUBLIC e chamam funções que o papel novo não pode executar.
--
-- RECUO. Preferido: manter a 0177 e voltar só a aplicação; nada fora dela usa estes objetos. Não
-- foi aplicada em DEV nem em produção.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION '0177: a trava do trial exige dono privilegiado.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qoro_seats_owner') THEN
    RAISE EXCEPTION '0177: o papel qoro_seats_owner já existe fora da cadeia de migrations; nada foi alterado.'
      USING ERRCODE = '42501';
  END IF;
  CREATE ROLE qoro_seats_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
END $$;
--> statement-breakpoint
CREATE SCHEMA partner_internal;
--> statement-breakpoint
REVOKE ALL ON SCHEMA partner_internal FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA partner_internal TO qoro_seats_owner;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO qoro_seats_owner;
--> statement-breakpoint

-- ── E-02: catálogo de capacidades por categoria (espelha src/lib/auth/partner-capabilities.ts) ──
CREATE FUNCTION partner_internal.vagas_capacidades(p_kind text) RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind
    WHEN 'contabil' THEN ARRAY['con:painel', 'con:lancamentos', 'con:exportar', 'con:documentos',
                               'con:solicitar', 'con:conferir', 'con:repasses']
    WHEN 'marketing' THEN ARRAY['mkt:painel', 'mkt:campanhas', 'mkt:promocoes', 'mkt:formularios',
                                'mkt:relatorios']
    ELSE ARRAY[]::text[]
  END
$$;
--> statement-breakpoint

-- Padrão do convite: tudo da categoria, menos os repasses (dado de remuneração da equipe).
CREATE FUNCTION partner_internal.vagas_capacidades_padrao(p_kind text) RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT array_remove(partner_internal.vagas_capacidades(p_kind), 'con:repasses')
$$;
--> statement-breakpoint

-- ── E-01: vínculos ──────────────────────────────────────────────────────────
CREATE TABLE public.clinic_partner_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.clinics(id),
  kind text NOT NULL CHECK (kind IN ('contabil', 'marketing')),
  status text NOT NULL CHECK (status IN ('convidado', 'ativo', 'suspenso', 'revogado', 'expirado', 'cancelado')),
  user_id uuid REFERENCES auth.users(id),
  convidado_email text NOT NULL CHECK (length(convidado_email) BETWEEN 3 AND 320),
  convite_token_sha256 bytea NOT NULL UNIQUE CHECK (length(convite_token_sha256) = 32),
  convite_expira_em timestamptz NOT NULL,
  convidado_por uuid NOT NULL,
  substitui_link_id uuid REFERENCES public.clinic_partner_links(id),
  capabilities text[] NOT NULL DEFAULT '{}',
  -- DJ-21: a partir de que data o vínculo enxerga o histórico; 1900-01-01 = todo o histórico.
  acesso_desde date NOT NULL,
  version integer NOT NULL DEFAULT 1,
  aceito_em timestamptz,
  encerrado_em timestamptz,
  encerrado_motivo text CHECK (length(encerrado_motivo) <= 200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT vinculo_usuario_apos_aceite
    CHECK (status IN ('convidado', 'expirado', 'cancelado') OR user_id IS NOT NULL),
  CONSTRAINT vinculo_encerrado_tem_data
    CHECK (status IN ('convidado', 'ativo', 'suspenso') OR encerrado_em IS NOT NULL),
  CONSTRAINT vinculo_capacidades_da_categoria
    CHECK (capabilities <@ partner_internal.vagas_capacidades(kind))
);
--> statement-breakpoint
-- No máximo uma linha que ocupa a vaga por clínica e categoria.
CREATE UNIQUE INDEX clinic_partner_links_uma_vaga ON public.clinic_partner_links (clinic_id, kind)
  WHERE status IN ('convidado', 'ativo', 'suspenso');
--> statement-breakpoint
CREATE INDEX clinic_partner_links_user ON public.clinic_partner_links (user_id, id);
--> statement-breakpoint
CREATE INDEX clinic_partner_links_clinic ON public.clinic_partner_links (clinic_id, kind, created_at);
--> statement-breakpoint
CREATE TABLE partner_internal.seat_ops (
  clinic_id uuid NOT NULL,
  chave uuid NOT NULL,
  op text NOT NULL,
  pedido_sha256 bytea NOT NULL,
  resultado uuid,
  criado_em timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (clinic_id, chave)
);
--> statement-breakpoint

-- V9. Uma pendência por conta entre a revogação local e a confirmação no Auth.
-- Motivo, operador e resultado permanecem na trilha administrativa.
CREATE TABLE partner_internal.partner_block_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX partner_block_one_pending ON partner_internal.partner_block_requests (partner_id)
  WHERE completed_at IS NULL;
--> statement-breakpoint
REVOKE ALL ON partner_internal.partner_block_requests FROM PUBLIC, anon, authenticated, service_role, qoro_runtime;
ALTER TABLE partner_internal.partner_block_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT (partner_id) ON partner_internal.partner_block_requests TO qoro_seats_owner;
CREATE POLICY partner_block_pending ON partner_internal.partner_block_requests FOR SELECT TO qoro_seats_owner
  USING (completed_at IS NULL);
--> statement-breakpoint

-- ── Regras canônicas ────────────────────────────────────────────────────────
CREATE FUNCTION partner_internal.vagas_prazo_convite() RETURNS interval
  LANGUAGE sql IMMUTABLE AS $$ SELECT interval '7 days' $$;
--> statement-breakpoint
-- Pago e sem trial. past_due na carência conta como pago (D-V1, a confirmar pelo João).
CREATE FUNCTION partner_internal.vagas_elegivel(p_clinic uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clinics c JOIN public.subscriptions s ON s.clinic_id = c.id
     WHERE c.id = p_clinic AND c.deleted_at IS NULL AND c.status = 'active'
       AND (   (s.billing_status = 'active' AND (s.current_period_end IS NULL OR s.current_period_end > now()))
            OR (s.billing_status = 'past_due' AND s.grace_period_until > now()))
       AND NOT EXISTS (SELECT 1 FROM public.trial_access_policies t
                        WHERE t.clinic_id = c.id AND t.released_at IS NULL))
$$;
--> statement-breakpoint

-- DJ-21: as três escolhas do convite. A data sai do banco, no fuso da clínica.
CREATE FUNCTION partner_internal.vagas_inicio_acesso(p_clinic uuid, p_historico text) RETURNS date
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_mes date;
BEGIN
  SELECT date_trunc('month', now() AT TIME ZONE c.timezone)::date INTO v_mes
    FROM public.clinics c WHERE c.id = p_clinic;
  IF v_mes IS NULL OR p_historico IS NULL OR p_historico NOT IN ('mes_atual', 'doze_meses', 'tudo') THEN
    RAISE EXCEPTION 'vaga: período de acesso inválido' USING ERRCODE = '22023';
  END IF;
  RETURN CASE p_historico WHEN 'mes_atual' THEN v_mes
                          WHEN 'doze_meses' THEN (v_mes - interval '12 months')::date
                          ELSE DATE '1900-01-01' END;
END $$;
--> statement-breakpoint

-- ── Guarda de estados (vale para qualquer escritor) ─────────────────────────
CREATE FUNCTION partner_internal.vagas_guarda() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_ator uuid := nullif(current_setting('partner_internal.ator', true), '')::uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'vaga: histórico não se apaga' USING ERRCODE = 'QS004';
  END IF;
  IF v_ator IS NULL THEN
    RAISE EXCEPTION 'vaga: escrita fora das funções de vaga' USING ERRCODE = 'QS003';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'convidado' OR NEW.user_id IS NOT NULL OR NEW.aceito_em IS NOT NULL THEN
      RAISE EXCEPTION 'vaga: vínculo nasce como convite' USING ERRCODE = 'QS004';
    END IF;
  ELSE
    IF NEW.clinic_id IS DISTINCT FROM OLD.clinic_id OR NEW.kind IS DISTINCT FROM OLD.kind
       -- O token só troca no reenvio de um convite ainda aberto.
       OR (NEW.convite_token_sha256 IS DISTINCT FROM OLD.convite_token_sha256
           AND NOT (OLD.status = 'convidado' AND NEW.status = 'convidado'))
       OR NEW.convidado_por IS DISTINCT FROM OLD.convidado_por
       OR NEW.substitui_link_id IS DISTINCT FROM OLD.substitui_link_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.acesso_desde IS DISTINCT FROM OLD.acesso_desde
       OR (OLD.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM OLD.user_id)
       OR (OLD.user_id IS NULL AND NEW.user_id IS NOT NULL
           AND NOT (OLD.status = 'convidado' AND NEW.status = 'ativo')) THEN
      RAISE EXCEPTION 'vaga: campo imutável' USING ERRCODE = 'QS004';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
         (OLD.status = 'convidado' AND NEW.status IN ('ativo', 'cancelado', 'expirado'))
      OR (OLD.status = 'ativo'     AND NEW.status IN ('suspenso', 'revogado'))
      OR (OLD.status = 'suspenso'  AND NEW.status IN ('ativo', 'revogado'))) THEN
      RAISE EXCEPTION 'vaga: transição % → % proibida', OLD.status, NEW.status USING ERRCODE = 'QS004';
    END IF;
    NEW.version := OLD.version + 1;
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER clinic_partner_links_guarda BEFORE INSERT OR UPDATE OR DELETE ON public.clinic_partner_links
  FOR EACH ROW EXECUTE FUNCTION partner_internal.vagas_guarda();
--> statement-breakpoint

-- Auditoria na mesma transação, em todo INSERT e toda troca de estado. Sem e-mail no evento.
CREATE FUNCTION partner_internal.vagas_audita() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_action text;
  v_actor text := 'staff';
  v_user uuid := nullif(current_setting('partner_internal.ator', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'partner.invite.created';
  ELSIF NEW.status = OLD.status THEN
    IF NEW.convite_token_sha256 IS NOT DISTINCT FROM OLD.convite_token_sha256 THEN RETURN NULL; END IF;
    v_action := 'partner.invite.resent';
  ELSIF NEW.status = 'expirado' THEN
    v_action := 'partner.invite.expired';
    v_actor := 'system';
    v_user := NULL;
  ELSIF NEW.status = 'cancelado' THEN
    v_action := 'partner.invite.revoked';
  ELSIF NEW.status = 'ativo' AND OLD.status = 'convidado' THEN
    v_action := 'partner.link.activated';
    v_actor := 'partner';
  ELSIF NEW.status = 'ativo' AND OLD.status = 'suspenso' THEN
    v_action := 'partner.link.resumed';
  ELSIF NEW.status = 'suspenso' THEN
    v_action := 'partner.link.suspended';
  ELSIF NEW.status = 'revogado' THEN
    v_action := 'partner.link.revoked';
    IF NEW.encerrado_motivo = 'conta_bloqueada' AND current_setting('partner_internal.origem', true) = 'suporte' THEN
      v_actor := 'platform_admin';
      -- O UPDATE do suporte encerra todos os papéis de uma vez. O AFTER vê o lote inteiro.
      IF EXISTS (SELECT 1 FROM public.clinic_partner_links l
                  WHERE l.clinic_id = NEW.clinic_id AND l.user_id = NEW.user_id AND l.id < NEW.id
                    AND l.encerrado_em = NEW.encerrado_em AND l.encerrado_motivo = 'conta_bloqueada') THEN
        RETURN NULL;
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'vaga: transição sem evento de auditoria' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.audit_events (clinic_id, user_id, action, resource_type, resource_id, request_id, correlation_id, before, after)
  VALUES (
    NEW.clinic_id, v_user, v_action, 'clinic_partner_link', NEW.id::text,
    nullif(current_setting('partner_internal.pedido', true), ''),
    nullif(current_setting('partner_internal.pedido', true), '')::uuid,
    CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('status', OLD.status) END,
    jsonb_build_object('ator', v_actor, 'origem', nullif(current_setting('partner_internal.origem', true), ''),
                       'kind', NEW.kind, 'status', NEW.status, 'motivo', NEW.encerrado_motivo,
                       'substitui', NEW.substitui_link_id, 'acesso_desde', NEW.acesso_desde,
                       'version', NEW.version));
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER clinic_partner_links_audita AFTER INSERT OR UPDATE ON public.clinic_partner_links
  FOR EACH ROW EXECUTE FUNCTION partner_internal.vagas_audita();
--> statement-breakpoint

-- ── E-04: trava do trial, também para quem escrever por fora das funções ────
-- Só barra ENTRAR em estado que ocupa a vaga; cancelar, expirar, suspender e revogar sempre passam.
CREATE FUNCTION partner_internal.vagas_trava_trial() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.status NOT IN ('convidado', 'ativo') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  END IF;
  PERFORM 1 FROM public.trial_access_policies
    WHERE clinic_id = NEW.clinic_id AND released_at IS NULL FOR UPDATE;
  IF FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '23514', CONSTRAINT = 'qoro_trial_limit_partner_invites',
      MESSAGE = 'Evaluation feature requires verified subscription payment';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trial_partner_invites BEFORE INSERT OR UPDATE ON public.clinic_partner_links
  FOR EACH ROW EXECUTE FUNCTION partner_internal.vagas_trava_trial();
--> statement-breakpoint

-- ── Auxiliares internas ─────────────────────────────────────────────────────
-- Owner gere; gestor só com delegação individual de `manage:partners` feita por um owner (DJ-18).
CREATE FUNCTION partner_internal.vagas_exige_gestor(p_clinic uuid, p_ator uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_clinic IS NULL OR p_ator IS NULL
     OR current_setting('app.current_clinic', true) IS DISTINCT FROM p_clinic::text
     OR current_setting('app.current_user', true) IS DISTINCT FROM p_ator::text
     OR NOT EXISTS (
       SELECT 1 FROM public.profiles m
        WHERE m.id = p_ator AND m.clinic_id = p_clinic AND m.ativo AND m.deleted_at IS NULL
          AND (m.role = 'owner' OR (m.role = 'gestor' AND EXISTS (
            SELECT 1 FROM public.user_permission_overrides o
              JOIN public.profiles g ON g.id = o.granted_by AND g.clinic_id = o.clinic_id AND g.role = 'owner'
             WHERE o.user_id = m.id AND o.clinic_id = p_clinic
               AND o.permission_code = 'manage:partners' AND o.granted)))) THEN
    RAISE EXCEPTION 'vaga: sem permissão' USING ERRCODE = 'QS003';
  END IF;
  PERFORM set_config('partner_internal.ator', p_ator::text, true);
END $$;
--> statement-breakpoint
CREATE FUNCTION partner_internal.vagas_idem(p_clinic uuid, p_chave uuid, p_op text, p_pedido text)
  RETURNS TABLE (repetida boolean, resultado uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE v_hash bytea := sha256(convert_to(p_op || '|' || p_pedido, 'UTF8')); v_row partner_internal.seat_ops;
BEGIN
  IF p_chave IS NULL THEN
    RAISE EXCEPTION 'vaga: chave de idempotência obrigatória' USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('partner_internal.pedido', p_chave::text, true);
  PERFORM set_config('partner_internal.origem', p_op, true);
  INSERT INTO partner_internal.seat_ops (clinic_id, chave, op, pedido_sha256)
  VALUES (p_clinic, p_chave, p_op, v_hash) ON CONFLICT DO NOTHING;
  IF FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid; RETURN;
  END IF;
  SELECT * INTO v_row FROM partner_internal.seat_ops s WHERE s.clinic_id = p_clinic AND s.chave = p_chave;
  IF v_row.op <> p_op OR v_row.pedido_sha256 <> v_hash THEN
    RAISE EXCEPTION 'vaga: chave de idempotência reutilizada em outro pedido' USING ERRCODE = 'QS006';
  END IF;
  RETURN QUERY SELECT true, v_row.resultado;
END $$;
--> statement-breakpoint
CREATE FUNCTION partner_internal.vagas_idem_fecha(p_clinic uuid, p_chave uuid, p_resultado uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE partner_internal.seat_ops SET resultado = p_resultado WHERE clinic_id = p_clinic AND chave = p_chave
$$;
--> statement-breakpoint
-- Expiração preguiçosa: o convite vencido deixa de ocupar a vaga antes de qualquer nova reserva.
CREATE FUNCTION partner_internal.vagas_expira(p_clinic uuid, p_kind text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE public.clinic_partner_links SET status = 'expirado', encerrado_em = now(), encerrado_motivo = 'prazo'
   WHERE clinic_id = p_clinic AND kind = p_kind AND status = 'convidado' AND convite_expira_em <= now()
$$;
--> statement-breakpoint
CREATE FUNCTION partner_internal.vagas_insere_convite(p_clinic uuid, p_kind text, p_email text,
                                                      p_token_sha256 bytea, p_ator uuid, p_substitui uuid,
                                                      p_desde date)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_id uuid; v_constraint text;
BEGIN
  PERFORM partner_internal.vagas_expira(p_clinic, p_kind);
  BEGIN
    INSERT INTO public.clinic_partner_links (clinic_id, kind, status, convidado_email, convite_token_sha256,
                                             convite_expira_em, convidado_por, substitui_link_id, capabilities,
                                             acesso_desde)
    VALUES (p_clinic, p_kind, 'convidado', lower(btrim(p_email)), p_token_sha256,
            now() + partner_internal.vagas_prazo_convite(), p_ator, p_substitui,
            partner_internal.vagas_capacidades_padrao(p_kind), p_desde)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'clinic_partner_links_uma_vaga' THEN
      RAISE EXCEPTION 'vaga: % já ocupada nesta clínica', p_kind USING ERRCODE = 'QS001';
    END IF;
    RAISE EXCEPTION 'vaga: token de convite repetido' USING ERRCODE = 'QS005';
  END;
  RETURN v_id;
END $$;
--> statement-breakpoint

-- ── API do gestor ───────────────────────────────────────────────────────────
CREATE FUNCTION public.parceiro_convite_criar(p_clinic uuid, p_kind text, p_email text, p_token_sha256 bytea,
                                              p_ator uuid, p_chave uuid, p_historico text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_rep boolean; v_res uuid; v_id uuid;
BEGIN
  PERFORM partner_internal.vagas_exige_gestor(p_clinic, p_ator);
  SELECT i.repetida, i.resultado INTO v_rep, v_res
    FROM partner_internal.vagas_idem(p_clinic, p_chave, 'convite_criar',
                                     concat_ws('|', p_kind, lower(btrim(p_email)), encode(p_token_sha256, 'hex'),
                                               p_historico)) i;
  IF v_rep THEN RETURN v_res; END IF;
  IF NOT partner_internal.vagas_elegivel(p_clinic) THEN
    RAISE EXCEPTION 'vaga: clínica sem plano pago elegível' USING ERRCODE = 'QS002';
  END IF;
  v_id := partner_internal.vagas_insere_convite(p_clinic, p_kind, p_email, p_token_sha256, p_ator, NULL,
                                                partner_internal.vagas_inicio_acesso(p_clinic, p_historico));
  PERFORM partner_internal.vagas_idem_fecha(p_clinic, p_chave, v_id);
  RETURN v_id;
END $$;
--> statement-breakpoint
-- Cancelar convite, suspender, reativar, revogar. Retirar acesso nunca depende de assinatura.
CREATE FUNCTION public.parceiro_vaga_mudar(p_clinic uuid, p_link uuid, p_acao text, p_motivo text,
                                           p_ator uuid, p_chave uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_rep boolean; v_res uuid; v_status text; v_expira timestamptz; v_para text; v_fim boolean;
BEGIN
  PERFORM partner_internal.vagas_exige_gestor(p_clinic, p_ator);
  SELECT i.repetida, i.resultado INTO v_rep, v_res
    FROM partner_internal.vagas_idem(p_clinic, p_chave, 'mudar', concat_ws('|', p_link, p_acao, p_motivo)) i;
  IF v_rep THEN RETURN v_res; END IF;
  v_para := CASE p_acao WHEN 'cancelar' THEN 'cancelado' WHEN 'suspender' THEN 'suspenso'
                        WHEN 'reativar' THEN 'ativo' WHEN 'revogar' THEN 'revogado' END;
  IF v_para IS NULL THEN
    RAISE EXCEPTION 'vaga: ação desconhecida' USING ERRCODE = '22023';
  END IF;
  SELECT l.status, l.convite_expira_em INTO v_status, v_expira FROM public.clinic_partner_links l
   WHERE l.id = p_link AND l.clinic_id = p_clinic FOR UPDATE;
  -- Cada ação tem uma única origem: `reativar` não é o aceite, e repetir sobre o estado final é recusado.
  IF v_status IS NULL OR NOT (
       (p_acao = 'cancelar' AND v_status = 'convidado')
    OR (p_acao = 'suspender' AND v_status = 'ativo')
    OR (p_acao = 'reativar' AND v_status = 'suspenso')
    OR (p_acao = 'revogar' AND v_status IN ('ativo', 'suspenso'))) THEN
    RAISE EXCEPTION 'vaga: ação não vale para este vínculo' USING ERRCODE = 'QS004';
  END IF;
  IF p_acao = 'cancelar' AND v_expira <= now() THEN
    v_para := 'expirado';   -- vencido antes do cancelamento: registra o que de fato aconteceu
  END IF;
  IF p_acao = 'reativar' AND NOT partner_internal.vagas_elegivel(p_clinic) THEN
    RAISE EXCEPTION 'vaga: clínica sem plano pago elegível' USING ERRCODE = 'QS002';
  END IF;
  v_fim := v_para IN ('cancelado', 'revogado', 'expirado');
  UPDATE public.clinic_partner_links
     SET status = v_para,
         encerrado_em = CASE WHEN v_fim THEN now() END,
         encerrado_motivo = CASE WHEN v_fim THEN coalesce(p_motivo, p_acao) END
   WHERE id = p_link;
  PERFORM partner_internal.vagas_idem_fecha(p_clinic, p_chave, p_link);
  RETURN p_link;
END $$;
--> statement-breakpoint
-- Substituição: revoga o atual e reserva a vaga para o novo convite, na mesma transação.
-- `p_versao` é a versão que o gestor viu na confirmação: se o vínculo mudou depois, nada acontece.
CREATE FUNCTION public.parceiro_vaga_substituir(p_clinic uuid, p_link uuid, p_email text, p_token_sha256 bytea,
                                                p_ator uuid, p_chave uuid, p_historico text,
                                                p_versao integer) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_rep boolean; v_res uuid; v_kind text; v_status text; v_versao integer; v_id uuid;
BEGIN
  PERFORM partner_internal.vagas_exige_gestor(p_clinic, p_ator);
  SELECT i.repetida, i.resultado INTO v_rep, v_res
    FROM partner_internal.vagas_idem(p_clinic, p_chave, 'substituir',
                                     concat_ws('|', p_link, lower(btrim(p_email)), encode(p_token_sha256, 'hex'),
                                               p_historico, p_versao)) i;
  IF v_rep THEN RETURN v_res; END IF;
  IF NOT partner_internal.vagas_elegivel(p_clinic) THEN
    RAISE EXCEPTION 'vaga: clínica sem plano pago elegível' USING ERRCODE = 'QS002';
  END IF;
  SELECT l.kind, l.status, l.version INTO v_kind, v_status, v_versao FROM public.clinic_partner_links l
   WHERE l.id = p_link AND l.clinic_id = p_clinic FOR UPDATE;
  IF v_status IS NULL OR v_status NOT IN ('ativo', 'suspenso') THEN
    RAISE EXCEPTION 'vaga: só substitui vínculo ativo ou suspenso' USING ERRCODE = 'QS004';
  END IF;
  IF p_versao IS DISTINCT FROM v_versao THEN
    RAISE EXCEPTION 'vaga: o vínculo mudou desde a confirmação' USING ERRCODE = 'QS008';
  END IF;
  UPDATE public.clinic_partner_links
     SET status = 'revogado', encerrado_em = now(), encerrado_motivo = 'substituicao'
   WHERE id = p_link;
  v_id := partner_internal.vagas_insere_convite(p_clinic, v_kind, p_email, p_token_sha256, p_ator, p_link,
                                                partner_internal.vagas_inicio_acesso(p_clinic, p_historico));
  PERFORM partner_internal.vagas_idem_fecha(p_clinic, p_chave, v_id);
  RETURN v_id;
END $$;
--> statement-breakpoint
-- Reenvio (V2): link novo para o mesmo convite. O anterior morre aqui; o prazo não muda.
CREATE FUNCTION public.parceiro_convite_reenviar(p_clinic uuid, p_link uuid, p_token_sha256 bytea,
                                                 p_ator uuid, p_chave uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_rep boolean; v_res uuid; v_status text; v_expira timestamptz;
BEGIN
  PERFORM partner_internal.vagas_exige_gestor(p_clinic, p_ator);
  SELECT i.repetida, i.resultado INTO v_rep, v_res
    FROM partner_internal.vagas_idem(p_clinic, p_chave, 'reenviar',
                                     concat_ws('|', p_link, encode(p_token_sha256, 'hex'))) i;
  IF v_rep THEN RETURN v_res; END IF;
  IF NOT partner_internal.vagas_elegivel(p_clinic) THEN
    RAISE EXCEPTION 'vaga: clínica sem plano pago elegível' USING ERRCODE = 'QS002';
  END IF;
  SELECT l.status, l.convite_expira_em INTO v_status, v_expira FROM public.clinic_partner_links l
   WHERE l.id = p_link AND l.clinic_id = p_clinic FOR UPDATE;
  IF v_status IS NULL OR v_status <> 'convidado' OR v_expira <= now() THEN
    RAISE EXCEPTION 'vaga: só reenvia convite aberto' USING ERRCODE = 'QS004';
  END IF;
  BEGIN
    UPDATE public.clinic_partner_links SET convite_token_sha256 = p_token_sha256 WHERE id = p_link;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'vaga: token de convite repetido' USING ERRCODE = 'QS005';
  END;
  PERFORM partner_internal.vagas_idem_fecha(p_clinic, p_chave, p_link);
  RETURN p_link;
END $$;
--> statement-breakpoint
-- ── Aceite (T-PAR-02) ───────────────────────────────────────────────────────
-- DJ-06 nos dois sentidos: o aceite e a criação de profile disputam o mesmo cadeado por identidade.
CREATE FUNCTION partner_internal.vagas_checa_identidade(p_user uuid, p_email text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('qoro.identidade:' || p_user::text, 0));
  IF EXISTS (SELECT 1 FROM partner_internal.partner_block_requests WHERE partner_id = p_user) THEN
    RAISE EXCEPTION 'vaga: convite inválido' USING ERRCODE = 'QS005';
  END IF;
  -- Só o endereço convidado, já confirmado no Auth, aceita. A recusa é a mesma do token errado.
  IF NOT EXISTS (SELECT 1 FROM auth.users u
                  WHERE u.id = p_user AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = p_email) THEN
    RAISE EXCEPTION 'vaga: convite inválido' USING ERRCODE = 'QS005';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles m WHERE m.id = p_user) THEN
    RAISE EXCEPTION 'vaga: identidade de equipe não pode ser parceira (DJ-06)' USING ERRCODE = 'QS007';
  END IF;
END $$;
--> statement-breakpoint
CREATE FUNCTION partner_internal.vagas_barra_equipe() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('qoro.identidade:' || NEW.id::text, 0));
  IF EXISTS (SELECT 1 FROM partner_internal.partner_block_requests WHERE partner_id = NEW.id)
     OR EXISTS (SELECT 1 FROM public.clinic_partner_links l
                 WHERE l.user_id = NEW.id AND l.status IN ('ativo', 'suspenso')) THEN
    RAISE EXCEPTION 'vaga: identidade parceira não pode entrar na equipe (DJ-06)' USING ERRCODE = 'QS007';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER profiles_barra_parceiro BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION partner_internal.vagas_barra_equipe();
--> statement-breakpoint
-- Chamada só pelo servidor, com o usuário da própria sessão. MFA (DJ-13) é exigido no app.
CREATE FUNCTION public.parceiro_convite_aceitar(p_token_sha256 bytea, p_user uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_l public.clinic_partner_links;
BEGIN
  SELECT * INTO v_l FROM public.clinic_partner_links l WHERE l.convite_token_sha256 = p_token_sha256 FOR UPDATE;
  IF v_l.id IS NULL OR p_user IS NULL THEN
    RAISE EXCEPTION 'vaga: convite inválido' USING ERRCODE = 'QS005';
  END IF;
  PERFORM partner_internal.vagas_checa_identidade(p_user, v_l.convidado_email);
  IF v_l.status = 'ativo' AND v_l.user_id = p_user THEN
    RETURN v_l.id;                                   -- repetição do mesmo aceite
  END IF;
  IF v_l.status <> 'convidado' THEN
    RAISE EXCEPTION 'vaga: convite inválido' USING ERRCODE = 'QS005';
  END IF;
  PERFORM set_config('partner_internal.ator', p_user::text, true);
  PERFORM set_config('partner_internal.pedido', v_l.id::text, true);
  PERFORM set_config('partner_internal.origem', 'aceitar', true);
  IF v_l.convite_expira_em <= now() THEN
    UPDATE public.clinic_partner_links SET status = 'expirado', encerrado_em = now(), encerrado_motivo = 'prazo'
     WHERE id = v_l.id;
    RETURN NULL;                                     -- o app mostra "convite vencido"
  END IF;
  IF NOT partner_internal.vagas_elegivel(v_l.clinic_id) THEN
    RAISE EXCEPTION 'vaga: clínica sem plano pago elegível' USING ERRCODE = 'QS002';
  END IF;
  UPDATE public.clinic_partner_links SET status = 'ativo', user_id = p_user, aceito_em = now() WHERE id = v_l.id;
  RETURN v_l.id;
END $$;
--> statement-breakpoint
-- Leitura para a tela: sempre 2 linhas. Convite cancelado volta a "disponivel".
CREATE FUNCTION public.parceiro_vagas(p_clinic uuid)
  RETURNS TABLE (kind text, estado text, link_id uuid, convidado_email text, convite_expira_em timestamptz,
                 elegivel boolean, acesso_desde date, versao integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT k.kind,
         CASE WHEN u.id IS NULL OR u.status = 'cancelado' THEN 'disponivel'
              WHEN u.status = 'convidado' AND u.convite_expira_em <= now() THEN 'convite_expirado'
              WHEN u.status = 'convidado' THEN 'convite_pendente'
              WHEN u.status = 'expirado' THEN 'convite_expirado'
              ELSE u.status END,
         u.id, u.convidado_email, u.convite_expira_em, partner_internal.vagas_elegivel(p_clinic),
         u.acesso_desde, u.version
    FROM (VALUES ('contabil'), ('marketing')) k(kind)
    LEFT JOIN LATERAL (SELECT l.* FROM public.clinic_partner_links l
                        WHERE l.clinic_id = p_clinic AND l.kind = k.kind
                        ORDER BY (l.status IN ('convidado', 'ativo', 'suspenso')) DESC, l.created_at DESC
                        LIMIT 1) u ON true
   WHERE current_setting('app.current_clinic', true) = p_clinic::text
$$;
--> statement-breakpoint

-- ── Privilégio mínimo e RLS ─────────────────────────────────────────────────
ALTER TABLE public.clinic_partner_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_partner_links FORCE ROW LEVEL SECURITY;
ALTER TABLE partner_internal.seat_ops ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_internal.seat_ops FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Zera o que o ACL padrão do ambiente deu (anon, authenticated, service_role, qoro_runtime...).
DO $$
DECLARE v_grantee text;
BEGIN
  FOR v_grantee IN
    SELECT DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END
      FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) a
      LEFT JOIN pg_roles r ON r.oid = a.grantee
     WHERE c.oid = 'public.clinic_partner_links'::regclass AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.clinic_partner_links FROM %s', v_grantee);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY partner_links_owner_all ON public.clinic_partner_links TO qoro_seats_owner
  USING (true) WITH CHECK (true);
CREATE POLICY partner_ops_owner_all ON partner_internal.seat_ops TO qoro_seats_owner
  USING (true) WITH CHECK (true);
-- DT-25: a clínica lê só pelo GUC do servidor, sem ramo de JWT nem super_admin.
CREATE POLICY partner_links_tenant_read ON public.clinic_partner_links FOR SELECT TO authenticated
  USING (clinic_id::text = (select current_setting('app.current_clinic', true)));
--> statement-breakpoint
GRANT SELECT (id, clinic_id, kind, status, convidado_email, convite_expira_em, aceito_em, encerrado_em,
              encerrado_motivo, substitui_link_id, capabilities, created_at, acesso_desde)
  ON public.clinic_partner_links TO authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE (status, user_id, aceito_em, encerrado_em, encerrado_motivo, version, updated_at,
                              convite_token_sha256)
  ON public.clinic_partner_links TO qoro_seats_owner;
GRANT SELECT, INSERT, UPDATE (resultado) ON partner_internal.seat_ops TO qoro_seats_owner;
--> statement-breakpoint

-- ── E-03: permissões ────────────────────────────────────────────────────────
INSERT INTO public.permissions (code, description) VALUES
  ('manage:partners', 'Convidar, suspender e revogar contador e agência'),
  ('approve:marketing', 'Aprovar campanhas e promoções da agência'),
  ('manage:surveys', 'Criar e editar formulários de pós-consulta'),
  ('send:surveys', 'Enviar formulários de pós-consulta'),
  ('view:survey_responses', 'Ver respostas dos formulários')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
-- `manage:partners` não vai ao gestor: só por delegação individual (DJ-18).
INSERT INTO public.role_permissions (role, permission_code) VALUES
  ('owner', 'manage:partners'),
  ('owner', 'approve:marketing'), ('gestor', 'approve:marketing'),
  ('owner', 'manage:surveys'), ('gestor', 'manage:surveys'),
  ('owner', 'send:surveys'), ('gestor', 'send:surveys'), ('attendant', 'send:surveys'),
  ('owner', 'view:survey_responses'), ('gestor', 'view:survey_responses')
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- ── Execução, fixada antes da troca de dono ─────────────────────────────────
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA partner_internal FROM PUBLIC;
REVOKE ALL ON FUNCTION public.parceiro_convite_criar(uuid, text, text, bytea, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.parceiro_vaga_mudar(uuid, uuid, text, text, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.parceiro_vaga_substituir(uuid, uuid, text, bytea, uuid, uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.parceiro_vagas(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.parceiro_convite_reenviar(uuid, uuid, bytea, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.parceiro_convite_aceitar(bytea, uuid) FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.parceiro_convite_criar(uuid, text, text, bytea, uuid, uuid, text),
                          public.parceiro_vaga_mudar(uuid, uuid, text, text, uuid, uuid),
                          public.parceiro_vaga_substituir(uuid, uuid, text, bytea, uuid, uuid, text, integer),
                          public.parceiro_vagas(uuid),
                          public.parceiro_convite_reenviar(uuid, uuid, bytea, uuid, uuid) TO authenticated;
--> statement-breakpoint
-- O CHECK da categoria e as auxiliares rodam como o dono das funções.
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA partner_internal TO qoro_seats_owner;
--> statement-breakpoint

-- ── Donos (mesma troca temporária de autoridade da 0176) ────────────────────
DO $$
DECLARE
  v_super boolean := (SELECT rolsuper FROM pg_roles WHERE rolname = current_user);
  v_servidor text := current_user;
  f record;
BEGIN
  IF NOT v_super THEN
    EXECUTE format('GRANT qoro_seats_owner TO %I WITH INHERIT FALSE, SET TRUE', current_user);
    GRANT CREATE ON SCHEMA public, partner_internal TO qoro_seats_owner;
  END IF;
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname = 'partner_internal' AND p.proname NOT IN
                    ('vagas_exige_gestor', 'vagas_elegivel', 'vagas_audita', 'vagas_trava_trial',
                     'vagas_checa_identidade', 'vagas_inicio_acesso'))
               OR (n.nspname = 'public' AND p.proname LIKE 'parceiro\_%') LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO qoro_seats_owner', f.sig);
  END LOOP;
  -- O aceite roda na conexão de servidor (a mesma que migra), nunca pela Data API.
  IF NOT v_super THEN
    SET LOCAL ROLE qoro_seats_owner;
  END IF;
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.parceiro_convite_aceitar(bytea, uuid) TO %I', v_servidor);
  IF NOT v_super THEN
    EXECUTE format('SET LOCAL ROLE %I', v_servidor);
    REVOKE CREATE ON SCHEMA public, partner_internal FROM qoro_seats_owner;
    EXECUTE format('REVOKE qoro_seats_owner FROM %I', current_user);
  END IF;
END $$;
--> statement-breakpoint

-- ── Conferência final no catálogo ───────────────────────────────────────────
DO $$
BEGIN
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname LIKE 'parceiro\_%'
         AND p.prosecdef AND p.proowner = 'qoro_seats_owner'::regrole) <> 6 THEN
    RAISE EXCEPTION '0177: funções de vaga sem o dono qoro_seats_owner.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace,
                  aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE (n.nspname = 'partner_internal' OR (n.nspname = 'public' AND p.proname LIKE 'parceiro\_%'))
                AND a.grantee = 0) THEN
    RAISE EXCEPTION '0177: PUBLIC ainda executa uma função de vaga.' USING ERRCODE = '42501';
  END IF;
  IF has_table_privilege('authenticated', 'public.clinic_partner_links', 'INSERT, UPDATE, DELETE')
     -- Nenhum privilégio de tabela inteira: a leitura da clínica é só por coluna (acima).
     OR EXISTS (SELECT 1 FROM pg_class c, aclexplode(c.relacl) a
                 WHERE c.oid = 'public.clinic_partner_links'::regclass
                   AND a.grantee IN (0, 'authenticated'::regrole))
     OR has_table_privilege('anon', 'public.clinic_partner_links', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_column_privilege('authenticated', 'public.clinic_partner_links', 'convite_token_sha256', 'SELECT')
     OR has_schema_privilege('qoro_seats_owner', 'public', 'CREATE')
     OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member = 'qoro_seats_owner'::regrole) THEN
    RAISE EXCEPTION '0177: privilégio de vaga fora do contrato.' USING ERRCODE = '42501';
  END IF;
END $$;
--> statement-breakpoint

INSERT INTO public._schema_version (version) VALUES ('0177-partner-links')
ON CONFLICT (version) DO NOTHING;
