CREATE TABLE "payment_reminder_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"first_days" integer DEFAULT 7 NOT NULL,
	"second_days" integer DEFAULT 14,
	"cancel_days" integer DEFAULT 21,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_reminders" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_reminder_settings" ADD CONSTRAINT "payment_reminder_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminder_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "payment_reminder_settings" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Firmen mit eingeschalteten Zahlungserinnerungen (Phase O) und mindestens einer offenen
-- Vorkasse-Bestellung, die die erste Frist erreicht hat. Über Tenant-Grenzen für den Worker,
-- deshalb SECURITY DEFINER; gibt nur Kennungen zurück, gesperrte Firmen nicht.
CREATE FUNCTION payment_reminder_tenants(p_now timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT s.tenant_id FROM payment_reminder_settings s
    JOIN orders o ON o.tenant_id = s.tenant_id
    WHERE s.enabled
      AND o.status = 'new'
      AND o.payment_provider = 'prepayment'
      AND o.subscription_contract_id IS NULL
      AND o.created_at <= p_now - make_interval(days => s.first_days)
    EXCEPT
    SELECT b.tenant_id FROM tenant_blocks b
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION payment_reminder_tenants(timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION payment_reminder_tenants(timestamptz) TO wawisys_app;
  END IF;
END $$;
