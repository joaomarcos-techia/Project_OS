-- 0173 — S6-A: documento de identificação do usuário (requisito 41 do Componente de Segurança e Privacidade da
-- ANS, 202511). Diretriz do fundador de 30/11/2026: unicidade NO ÂMBITO DE CADA CLÍNICA; o mesmo profissional
-- em clínicas distintas tem um usuário em cada (exceção controlada, pergunta 4 da consulta à ANS).
--
-- Duas partes, ambas aditivas (nenhuma linha existente é alterada ou apagada):
--
--  1. Profissional de saúde: o documento é o registro no conselho que já existe no perfil TISS
--     (`hi_professional_profiles`: conselho, número, UF). Passa a ser ÚNICO POR CLÍNICA, contando também os
--     usuários inativos (o requisito fala em "dois usuários no sistema", sem distinguir ativos): o mesmo registro
--     não identifica dois usuários da mesma clínica. Quem voltou é REATIVADO, nunca recadastrado. O número é
--     comparado normalizado (só letras e dígitos, maiúsculas, sem zeros à esquerda) por uma função IMMUTABLE,
--     a mesma que o app usa na mensagem de conflito; o valor gravado não muda (vai assim no XML).
--     Antes do índice, um bloco confere duplicidades existentes e ABORTA a migration inteira se houver, sem
--     corrigir nada sozinho (a contagem não leva número nem nome).
--
--  2. Demais usuários (sem conselho) das clínicas no alcance TISS e o suporte da plataforma: CPF em
--     `user_identity_documents`, CIFRADO por clínica (AES-256-GCM, chave HKDF por clínica, `encryptForTenant`) e
--     com HMAC de busca por clínica (`hashForLookup('user-document:cpf:<clínica>:<cpf>')`): o mesmo CPF em duas
--     clínicas gera hashes diferentes, então o banco não associa identidades entre clínicas. Só os 2 dígitos
--     verificadores ficam em claro, para a máscara `***.***.***-12`.
--     Acesso: só `service_role` (o pool administrativo do servidor, comando estreito e auditado). RLS forçada SEM
--     política: nenhum papel de aplicação lê ou escreve. O CHECK de tamanho recusa CPF em claro na coluna cifrada.
--     Linha de plataforma (`clinic_id` NULL) só para o perfil sem clínica (super admin), conferido por gatilho.
--
-- Locks: CREATE UNIQUE INDEX pega SHARE em `hi_professional_profiles` (tabela pequena; Production sem perfil TISS
-- ligado). A tabela nova nasce vazia. Com o migrador limitado (lock 3 s), uma espera maior desiste sem aplicar.
-- Reversão: `docs/convenios/migrations/0173_user_identity_documents.rollback.sql` (só objetos desta migration).

CREATE OR REPLACE FUNCTION public.hi_council_number_key(p_number text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  SET search_path = pg_catalog
AS $$
  SELECT coalesce(nullif(ltrim(upper(regexp_replace(coalesce(p_number, ''), '[^0-9A-Za-z]', '', 'g')), '0'), ''), '0')
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.hi_council_number_key(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.hi_council_number_key(text) TO authenticated, service_role;
--> statement-breakpoint

DO $$
DECLARE
  v_groups integer;
BEGIN
  SELECT count(*) INTO v_groups FROM (
    SELECT 1
      FROM public.hi_professional_profiles
     GROUP BY clinic_id, council, council_uf, public.hi_council_number_key(council_number)
    HAVING count(*) > 1
  ) d;
  IF v_groups > 0 THEN
    RAISE EXCEPTION 'S6-A: % registro(s) de conselho repetido(s) na mesma clínica. Nada foi aplicado; consolide os usuários antes (docs/convenios/s6a-documento-usuario.md).', v_groups
      USING ERRCODE = '23505';
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX hi_professional_profiles_council_key_uniq
  ON public.hi_professional_profiles (clinic_id, council, council_uf, public.hi_council_number_key(council_number));
--> statement-breakpoint

CREATE TABLE public.user_identity_documents (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  clinic_id uuid REFERENCES public.clinics(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'cpf',
  lookup_hash text NOT NULL,
  ciphertext text NOT NULL,
  suffix text NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_identity_documents_kind_chk CHECK (kind = 'cpf'),
  CONSTRAINT user_identity_documents_hash_chk CHECK (lookup_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT user_identity_documents_suffix_chk CHECK (suffix ~ '^[0-9]{2}$'),
  -- base64(versão + nonce 12 + 11 bytes + tag 16) = 56 caracteres: um CPF em claro (11 ou 14) nunca cabe aqui.
  CONSTRAINT user_identity_documents_ciphertext_chk CHECK (
    char_length(ciphertext) BETWEEN 56 AND 200 AND ciphertext ~ '^[A-Za-z0-9+/]+={0,2}$'
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX user_identity_documents_scope_hash_uniq ON public.user_identity_documents (
  (coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid)), kind, lookup_hash
);
--> statement-breakpoint
CREATE INDEX user_identity_documents_clinic_idx ON public.user_identity_documents (clinic_id);
--> statement-breakpoint

-- O documento é do próprio usuário, na clínica dele (ou na plataforma, para o perfil sem clínica); não muda de
-- dono, de clínica nem de autor de criação.
CREATE OR REPLACE FUNCTION public.user_identity_documents_guard() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public, pg_temp
AS $$
DECLARE
  v_clinic uuid;
  v_found boolean := false;
BEGIN
  SELECT p.clinic_id, true INTO v_clinic, v_found FROM public.profiles p WHERE p.id = NEW.profile_id;
  IF NOT coalesce(v_found, false) THEN
    RAISE EXCEPTION 'Usuário inexistente.' USING ERRCODE = '23503';
  END IF;
  IF NEW.clinic_id IS DISTINCT FROM v_clinic THEN
    RAISE EXCEPTION 'O documento fica na clínica do próprio usuário.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND (
       NEW.profile_id <> OLD.profile_id
    OR NEW.clinic_id IS DISTINCT FROM OLD.clinic_id
    OR NEW.created_by <> OLD.created_by
    OR NEW.created_at <> OLD.created_at
  ) THEN
    RAISE EXCEPTION 'O documento não muda de usuário, de clínica nem de autor.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.user_identity_documents_guard() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER user_identity_documents_guard
  BEFORE INSERT OR UPDATE ON public.user_identity_documents
  FOR EACH ROW EXECUTE FUNCTION public.user_identity_documents_guard();
--> statement-breakpoint

ALTER TABLE public.user_identity_documents ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.user_identity_documents FORCE  ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.user_identity_documents FROM PUBLIC, anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.user_identity_documents TO service_role;
--> statement-breakpoint

INSERT INTO public._schema_version (version) VALUES ('0173-user-identity-documents')
  ON CONFLICT DO NOTHING;
