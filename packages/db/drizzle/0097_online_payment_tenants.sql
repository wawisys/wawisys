-- PayPal und Stripe (Len, 12.12.): Firmen mit offenen Online-Zahlungen, die der Worker abgleicht
-- (Kunde kam nicht zurück, Zahlung später eingegangen oder verfallen). Über Tenant-Grenzen,
-- deshalb SECURITY DEFINER; gibt nur Kennungen zurück (wie subscription_due_tenants()).
CREATE FUNCTION online_payment_tenants() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT o.tenant_id FROM orders o
    WHERE o.status = 'new' AND o.payment_provider IN ('paypal', 'stripe')
      AND o.payment_ref IS NOT NULL
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION online_payment_tenants() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION online_payment_tenants() TO wawisys_app;
  END IF;
END $$;
