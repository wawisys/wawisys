CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"template" text DEFAULT 'side' NOT NULL,
	"custom_image" jsonb,
	"images" jsonb,
	"render_key" text,
	"rendered_at" timestamp with time zone,
	"render_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_run" UNIQUE("run_id"),
	CONSTRAINT "campaigns_template_value" CHECK ("campaigns"."template" in ('side', 'background'))
);
--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_run_same_tenant" FOREIGN KEY ("run_id","tenant_id") REFERENCES "public"."automation_runs"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_tenant_id_created_at_index" ON "campaigns" USING btree ("tenant_id","created_at");--> statement-breakpoint
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "campaigns" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Kampagnen gehören zum Lauf und werden nicht einzeln gelöscht (nur mit Lauf bzw. Firma)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE DELETE ON "campaigns" FROM wawisys_app;
  END IF;
END $$;
