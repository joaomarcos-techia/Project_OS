-- Reversão da 0174 (data da resposta ao recurso de glosa). Remove só o gatilho e as funções desta migration.
-- Nenhuma linha de `hi_gloss_appeals` é tocada; a guarda do app (`answerAppealInTx`) continua no código.
DROP TRIGGER IF EXISTS hi_gloss_appeals_answer_date_guard ON public.hi_gloss_appeals;
DROP FUNCTION IF EXISTS public.hi_gloss_appeal_answer_date_guard();
DROP FUNCTION IF EXISTS public.hi_clinic_today(uuid, timestamptz);
DELETE FROM public._schema_version WHERE version = '0174-hi-gloss-appeal-answer-date';
