-- T-ORI-15. A função de gatilho da 0055 só deve servir à alteração de plano.
-- Reaplicar em um ambiente já corrigido mantém os demais privilégios.
REVOKE EXECUTE ON FUNCTION public.bump_plan_claims_version() FROM PUBLIC;
