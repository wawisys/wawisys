CREATE TABLE "automation_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"run_id" uuid,
	"user_id" text,
	"message" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_log_message" CHECK (char_length("automation_log"."message") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "automation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"automation_id" uuid NOT NULL,
	"period_key" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"mode" text NOT NULL,
	"candidates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"batch_id" uuid,
	"decision" jsonb,
	"texts" jsonb,
	"text_source" text,
	"text_note" text,
	"ai_ms" integer,
	"live_at" timestamp with time zone,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"batch_offer_id" uuid,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automation_runs_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "automation_runs_period" UNIQUE("automation_id","period_key"),
	CONSTRAINT "automation_runs_status_value" CHECK ("automation_runs"."status" in ('planned', 'prepared', 'awaiting_approval', 'approved', 'live', 'ended', 'skipped', 'failed', 'stopped'))
);
--> statement-breakpoint
CREATE TABLE "automations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"app" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"mode" text DEFAULT 'approval' NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"paused_at" timestamp with time zone,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "automations_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "automations_app" UNIQUE("tenant_id","app"),
	CONSTRAINT "automations_app_value" CHECK ("automations"."app" in ('mhd_weekly')),
	CONSTRAINT "automations_mode_value" CHECK ("automations"."mode" in ('preview', 'approval', 'auto'))
);
--> statement-breakpoint
ALTER TABLE "automation_log" ADD CONSTRAINT "automation_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_log" ADD CONSTRAINT "automation_log_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_log" ADD CONSTRAINT "automation_log_automation_same_tenant" FOREIGN KEY ("automation_id","tenant_id") REFERENCES "public"."automations"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_log" ADD CONSTRAINT "automation_log_run_same_tenant" FOREIGN KEY ("run_id","tenant_id") REFERENCES "public"."automation_runs"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_automation_same_tenant" FOREIGN KEY ("automation_id","tenant_id") REFERENCES "public"."automations"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_batch_same_tenant" FOREIGN KEY ("batch_id","tenant_id") REFERENCES "public"."stock_batches"("id","tenant_id") ON DELETE SET NULL ("batch_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_offer_same_tenant" FOREIGN KEY ("batch_offer_id","tenant_id") REFERENCES "public"."batch_offers"("id","tenant_id") ON DELETE SET NULL ("batch_offer_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_log_tenant_id_created_at_index" ON "automation_log" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "automation_runs_tenant_id_created_at_index" ON "automation_runs" USING btree ("tenant_id","created_at");--> statement-breakpoint
ALTER TABLE "automations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "automations" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "automation_runs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "automation_runs" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "automation_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "automation_log" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Protokoll ist ein Nachweis; Läufe werden nicht gelöscht (nur mit der Firma)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "automation_log" FROM wawisys_app;
    REVOKE DELETE ON "automation_runs" FROM wawisys_app;
    REVOKE DELETE ON "automations" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Worker (stündlich): Firmen mit eingeschaltetem, nicht angehaltenem Automaten oder offenem Lauf
CREATE FUNCTION automation_tenants() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.tenant_id FROM automations a
    WHERE a.paused_at IS NULL
      AND (a.enabled OR EXISTS (
        SELECT 1 FROM automation_runs r
        WHERE r.automation_id = a.id AND r.status IN ('approved', 'live')))
    EXCEPT
    SELECT b.tenant_id FROM tenant_blocks b
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_tenants() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION automation_tenants() TO wawisys_app;
  END IF;
END $$;
