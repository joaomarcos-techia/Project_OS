-- Reversão da 0173 (S6-A, requisito 41). Remove só os objetos desta migration.
-- ATENÇÃO: apagar `user_identity_documents` apaga os CPFs cifrados já registrados (teriam de ser coletados de novo).
-- Num release, a reversão preferida é VOLTAR O CÓDIGO e manter o schema (a tabela nova não é lida pelo código
-- antigo). Use este arquivo só com GO específico. `hi_professional_profiles` não perde nenhuma linha: sai só o índice.
DROP TABLE IF EXISTS public.user_identity_documents;
DROP FUNCTION IF EXISTS public.user_identity_documents_guard();
DROP INDEX IF EXISTS public.hi_professional_profiles_council_key_uniq;
DROP FUNCTION IF EXISTS public.hi_council_number_key(text);
DELETE FROM public._schema_version WHERE version = '0173-user-identity-documents';
