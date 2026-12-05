ALTER TABLE "orders" ADD COLUMN "subscription_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "subscription_cycle" integer;--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "reminder_days" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "out_of_stock" text DEFAULT 'skip' NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_subscription_contract_id_index" ON "orders" USING btree ("subscription_contract_id");--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_values" CHECK ("subscription_settings"."reminder_days" between 0 and 14 and "subscription_settings"."out_of_stock" in ('skip', 'wait'));--> statement-breakpoint
-- Sprint S3: Verlängerung → Vertrag; Vertrag löschen lässt die Bestellung stehen
ALTER TABLE "orders" ADD CONSTRAINT "orders_subscription_contract_same_tenant"
  FOREIGN KEY ("subscription_contract_id", "tenant_id") REFERENCES "subscription_contracts" ("id", "tenant_id")
  ON DELETE SET NULL ("subscription_contract_id");
--> statement-breakpoint
-- Je Lieferung höchstens eine Bestellung – auch wenn zwei Worker gleichzeitig planen
CREATE UNIQUE INDEX "orders_subscription_cycle_unique" ON "orders" ("subscription_contract_id", "subscription_cycle")
  WHERE "subscription_contract_id" IS NOT NULL;
--> statement-breakpoint
-- Firmen, bei denen der stündliche Abo-Planer etwas zu tun hat: ein Termin bis p_until (inkl.
-- Vorlauf der Erinnerung), eine offene Lieferung, ein ausgelaufenes gekündigtes Abo oder eine bis
-- p_now abgelaufene Pause. Über Tenant-Grenzen
-- für den Worker, deshalb SECURITY DEFINER; gibt nur Kennungen zurück (wie billing_tenants()).
CREATE FUNCTION subscription_due_tenants(p_now timestamptz, p_until timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT c.tenant_id FROM subscription_contracts c
    WHERE (c.status IN ('active', 'cancelled') AND c.next_at <= p_until)
       OR (c.status = 'cancelled' AND c.next_at IS NULL)
       OR (c.status = 'paused' AND c.paused_until <= p_now)
    UNION
    SELECT DISTINCT y.tenant_id FROM subscription_cycles y WHERE y.status = 'scheduled'
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION subscription_due_tenants(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION subscription_due_tenants(timestamptz, timestamptz) TO wawisys_app;
  END IF;
END $$;
