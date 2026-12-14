-- T-ORI-16. Somente o backend administrativo. Sem acesso pela Data API ou pelo portal.
-- Os identificadores não têm cascata com o Auth. A trilha sobrevive à remoção do fator.
CREATE TABLE partner_internal.mfa_recovery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL,
  operator_id uuid NOT NULL,
  approver_id uuid,
  factor_id uuid NOT NULL,
  method text CHECK (method IN ('video', 'presencial')),
  verified boolean,
  status text NOT NULL DEFAULT 'aberto'
    CHECK (status IN ('aberto','verificado','aprovado','executando','executado','recusado','expirado')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '24 hours',
  completed_at timestamptz,
  CONSTRAINT mfa_distinct_actors CHECK (
    operator_id <> partner_id AND approver_id <> operator_id AND approver_id <> partner_id
  ),
  CONSTRAINT mfa_method_result CHECK ((method IS NULL) = (verified IS NULL)),
  CONSTRAINT mfa_approval CHECK (
    (status NOT IN ('verificado','aprovado','executando','executado') OR verified IS TRUE)
    AND (status NOT IN ('aprovado','executando','executado') OR approver_id IS NOT NULL)
    AND (status NOT IN ('aberto','verificado') OR approver_id IS NULL)
    AND (status <> 'aberto' OR verified IS NULL)
    AND ((status = 'executado') = (completed_at IS NOT NULL))
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX mfa_recovery_one_open ON partner_internal.mfa_recovery_requests (partner_id)
  WHERE status IN ('aberto','verificado','aprovado','executando');
--> statement-breakpoint
REVOKE ALL ON partner_internal.mfa_recovery_requests FROM PUBLIC, anon, authenticated, service_role, qoro_runtime, qoro_partner;
--> statement-breakpoint
ALTER TABLE partner_internal.mfa_recovery_requests ENABLE ROW LEVEL SECURITY;
