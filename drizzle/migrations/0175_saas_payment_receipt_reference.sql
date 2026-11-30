-- The authenticated subscription event contains an optional provider receipt URL.
-- Keep the reference private and immutable; a receipt never grants access.
ALTER TABLE billing_gateway.event_inbox
  ADD COLUMN receipt_url text
  CONSTRAINT event_inbox_receipt_url_check CHECK (
    receipt_url IS NULL OR (
      event_type IN ('subscription.completed', 'subscription.renewed')
      AND external_payment_id IS NOT NULL
      AND receipt_url ~ '^https://app[.]abacatepay[.]com/receipt/[A-Za-z0-9_-]{1,200}$'
    )
  );--> statement-breakpoint

ALTER TABLE public.invoices
  ADD COLUMN receipt_url text
  CONSTRAINT invoices_receipt_url_check CHECK (
    receipt_url IS NULL OR
      receipt_url ~ '^https://app[.]abacatepay[.]com/receipt/[A-Za-z0-9_-]{1,200}$'
  );--> statement-breakpoint

CREATE OR REPLACE FUNCTION billing_gateway.preserve_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, billing_gateway AS $$
BEGIN
  IF ROW(NEW.account_id,NEW.event_id,NEW.event_type,NEW.payload_hash,
         NEW.external_subscription_id,NEW.external_checkout_id,NEW.external_payment_id,
         NEW.external_customer_id,NEW.receipt_url)
     IS DISTINCT FROM
     ROW(OLD.account_id,OLD.event_id,OLD.event_type,OLD.payload_hash,
         OLD.external_subscription_id,OLD.external_checkout_id,OLD.external_payment_id,
         OLD.external_customer_id,OLD.receipt_url)
    OR (OLD.subscription_id IS NOT NULL AND ROW(NEW.subscription_id,NEW.clinic_id)
        IS DISTINCT FROM ROW(OLD.subscription_id,OLD.clinic_id))
    OR (OLD.state IN ('applied','ignored') AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Event identity/content is immutable'
      USING ERRCODE='23514', CONSTRAINT='gateway_event_immutable';
  END IF;
  RETURN NEW;
END;
$$;
