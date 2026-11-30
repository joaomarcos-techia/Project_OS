-- 0174 — data da RESPOSTA da operadora ao recurso de glosa: nunca no futuro do calendário da clínica nem antes da
-- apresentação do recurso (resíduo de 30/11: a resposta era a única data administrativa sem guarda de futuro).
--
-- Camadas:
--  - o app confere no calendário da clínica antes de chamar a função (`answerAppealInTx` + `isAfterClinicToday`);
--  - este gatilho é a segunda camada, em QUALQUER caminho que grave `answered_on` (a função `hi_gloss_appeal_answer`
--    da 0152 ou outro): compara com a data civil no fuso de `clinics.timezone` (`hi_clinic_today`), não com
--    `current_date` (UTC no Supabase, que das 21h às 24h em Brasília já é amanhã).
--  - a função da 0152 já recusa resposta anterior à apresentação; o gatilho repete a regra para os outros caminhos.
--
-- Nada é corrigido sozinho: linhas já gravadas não são tocadas (o gatilho só olha `answered_on` novo ou alterado).
-- A recusa acontece no UPDATE final da função, dentro da mesma transação: as glosas decididas antes, o histórico
-- da conta e o acerto da guia são desfeitos juntos (nenhum valor financeiro muda com data inválida).
--
-- Locks: CREATE TRIGGER pega SHARE ROW EXCLUSIVE em `hi_gloss_appeals` (tabela pequena). Reversão:
-- `docs/convenios/migrations/0174_hi_gloss_appeal_answer_date.rollback.sql`.

-- "Hoje" da clínica: a mesma regra de `clinicTodaySql` (src/contexts/health-insurance/internal/clinic-date.ts).
-- Sem a linha da clínica visível, vale o fuso padrão: a falta de leitura nunca libera uma data. `p_at` existe para
-- provar viradas de dia, mês e ano em instantes fixos; os gatilhos usam o padrão (início da transação).
CREATE OR REPLACE FUNCTION public.hi_clinic_today(p_clinic_id uuid, p_at timestamptz DEFAULT now()) RETURNS date
  LANGUAGE sql STABLE PARALLEL SAFE
  SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT (p_at AT TIME ZONE coalesce(c.timezone, 'America/Sao_Paulo'))::date
       FROM public.clinics c WHERE c.id = p_clinic_id),
    (p_at AT TIME ZONE 'America/Sao_Paulo')::date
  )
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.hi_clinic_today(uuid, timestamptz) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.hi_clinic_today(uuid, timestamptz) TO authenticated, service_role;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.hi_gloss_appeal_answer_date_guard() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.answered_on IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.answered_on IS NOT DISTINCT FROM OLD.answered_on) THEN
    RETURN NEW;
  END IF;
  IF NEW.answered_on > public.hi_clinic_today(NEW.clinic_id) THEN
    RAISE EXCEPTION 'A data da resposta da operadora não pode estar no futuro.' USING ERRCODE = '23514';
  END IF;
  IF NEW.filed_on IS NOT NULL AND NEW.answered_on < NEW.filed_on THEN
    RAISE EXCEPTION 'A resposta não pode ser anterior à apresentação.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.hi_gloss_appeal_answer_date_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER hi_gloss_appeals_answer_date_guard
  BEFORE INSERT OR UPDATE OF answered_on ON public.hi_gloss_appeals
  FOR EACH ROW EXECUTE FUNCTION public.hi_gloss_appeal_answer_date_guard();
--> statement-breakpoint

INSERT INTO public._schema_version (version) VALUES ('0174-hi-gloss-appeal-answer-date')
  ON CONFLICT DO NOTHING;
