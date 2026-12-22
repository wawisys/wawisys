CREATE TABLE "dunning_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"level" integer NOT NULL,
	"label" text NOT NULL,
	"fee" integer NOT NULL,
	"fees" integer NOT NULL,
	"amount" integer NOT NULL,
	"deadline" date NOT NULL,
	"manual" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoice_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"term_days" integer DEFAULT 14 NOT NULL,
	"auto_dunning" boolean DEFAULT false NOT NULL,
	"levels" integer DEFAULT 3 NOT NULL,
	"first_days" integer DEFAULT 7 NOT NULL,
	"interval_days" integer DEFAULT 10 NOT NULL,
	"fee" integer DEFAULT 250 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_settings_ranges" CHECK ("invoice_settings"."term_days" between 0 and 120 and "invoice_settings"."levels" between 1 and 3 and "invoice_settings"."first_days" between 1 and 60 and "invoice_settings"."interval_days" between 3 and 30 and "invoice_settings"."fee" between 0 and 4000)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "invoice_allowed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "payment_term_days" integer;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "credit_limit" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_term_days" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "dunning_level" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "dunning_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "dunning_fees" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "dunning_notices" ADD CONSTRAINT "dunning_notices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dunning_notices" ADD CONSTRAINT "dunning_notices_order_id_tenant_id_orders_id_tenant_id_fk" FOREIGN KEY ("order_id","tenant_id") REFERENCES "public"."orders"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_settings" ADD CONSTRAINT "invoice_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dunning_notices_tenant_id_order_id_index" ON "dunning_notices" USING btree ("tenant_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dunning_notices_order_id_level_created_at_index" ON "dunning_notices" USING btree ("order_id","level","created_at");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_invoice_terms" CHECK (("customers"."payment_term_days" is null or "customers"."payment_term_days" between 0 and 120) and ("customers"."credit_limit" is null or "customers"."credit_limit" >= 0));--> statement-breakpoint
ALTER TABLE "invoice_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "invoice_settings" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "dunning_notices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "dunning_notices" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Firmen mit automatischem Mahnwesen (Phase O2) und mindestens einer offenen Rechnung, deren
-- Zahlungserinnerung fällig sein kann. Über Tenant-Grenzen für den Worker, deshalb SECURITY
-- DEFINER; gibt nur Kennungen zurück, gesperrte Firmen nicht. Die genaue Stufe prüft danach
-- der Lauf innerhalb der Firma.
CREATE FUNCTION dunning_tenants(p_now timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT s.tenant_id FROM invoice_settings s
    JOIN orders o ON o.tenant_id = s.tenant_id
    WHERE s.auto_dunning
      AND o.payment_provider = 'invoice'
      AND o.paid_at IS NULL
      AND o.status = 'shipped'
      AND o.dunning_level < s.levels
      AND o.payment_due_at <= p_now - make_interval(days => s.first_days)
    EXCEPT
    SELECT b.tenant_id FROM tenant_blocks b
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION dunning_tenants(timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION dunning_tenants(timestamptz) TO wawisys_app;
  END IF;
END $$;
