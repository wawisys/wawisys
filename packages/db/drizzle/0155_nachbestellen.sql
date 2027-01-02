CREATE TABLE "reorder_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"email" text,
	"mode" text DEFAULT 'approval' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reorder_rules_values" CHECK ("reorder_rules"."quantity" between 1 and 1000000 and "reorder_rules"."mode" in ('approval', 'auto')
        and ("reorder_rules"."email" is null or "reorder_rules"."email" = lower("reorder_rules"."email")))
);
--> statement-breakpoint
CREATE TABLE "reorder_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"hour" integer DEFAULT 7 NOT NULL,
	"mail_subject" text DEFAULT '' NOT NULL,
	"mail_body" text DEFAULT '' NOT NULL,
	"last_run_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reorder_settings_hour" CHECK ("reorder_settings"."hour" between 0 and 23)
);
--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "origin" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "mail_to" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "send_error" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "order_mail_subject" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "order_mail_body" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "reorder_rules" ADD CONSTRAINT "reorder_rules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reorder_rules" ADD CONSTRAINT "reorder_rules_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reorder_rules" ADD CONSTRAINT "reorder_rules_supplier_same_tenant" FOREIGN KEY ("supplier_id","tenant_id") REFERENCES "public"."suppliers"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reorder_settings" ADD CONSTRAINT "reorder_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reorder_rules_variant" ON "reorder_rules" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "reorder_rules_supplier_id_index" ON "reorder_rules" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "reorder_rules_tenant_id_index" ON "reorder_rules" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_origin" CHECK ("origin" in ('manual', 'reorder'));
--> statement-breakpoint
ALTER TABLE "reorder_rules" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "reorder_rules" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "reorder_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "reorder_settings" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Worker: Firmen mit eingeschaltetem Nachbestellen und mindestens einer aktiven Regel, nicht
-- angehalten, nicht gesperrt. Der Name steht in Bestellung und Mail, wenn das Firmenprofil fehlt.
CREATE FUNCTION reorder_tenants() RETURNS TABLE (id uuid, name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, t.name FROM reorder_settings s
    JOIN tenants t ON t.id = s.tenant_id
    WHERE s.enabled
      AND EXISTS (SELECT 1 FROM reorder_rules r WHERE r.tenant_id = s.tenant_id AND r.active)
      AND NOT EXISTS (
        SELECT 1 FROM automations a WHERE a.tenant_id = s.tenant_id AND a.paused_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = s.tenant_id)
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION reorder_tenants() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION reorder_tenants() TO wawisys_app;
  END IF;
END $$;
