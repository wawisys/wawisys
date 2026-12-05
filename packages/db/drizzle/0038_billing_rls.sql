-- Abos (Phase T): Mandantentrennung, Suche für den PayPal-Webhook, interne Firmen
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscriptions"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Der Webhook kennt nur die PayPal-Kennung, nicht die Firma. Liefert nur die Firma dazu –
-- den Stand liest der Abgleich danach im Tenant-Kontext und bei PayPal selbst.
CREATE FUNCTION subscription_tenant(p_paypal_id text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT tenant_id FROM subscriptions WHERE paypal_id = p_paypal_id $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION subscription_tenant(text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION subscription_tenant(text) TO wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Demo und nordfaden bleiben kostenlos (Len, 26.10.)
UPDATE "tenants" SET "plan" = 'internal'
  WHERE "id" IN (SELECT "tenant_id" FROM "shops" WHERE "slug" IN ('demo', 'nordfaden'));
