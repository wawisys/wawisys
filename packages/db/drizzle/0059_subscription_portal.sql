CREATE TABLE "subscription_portal_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_portal_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_values";--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "schedule_anchor" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "anchor_cycle" integer;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "max_pause_days" integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "max_reschedule_days" integer DEFAULT 28 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_portal_sessions" ADD CONSTRAINT "subscription_portal_sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_portal_tokens" ADD CONSTRAINT "subscription_portal_tokens_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_portal_sessions_token_hash_index" ON "subscription_portal_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "subscription_portal_sessions_tenant_id_expires_at_index" ON "subscription_portal_sessions" USING btree ("tenant_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_portal_tokens_token_hash_index" ON "subscription_portal_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "subscription_portal_tokens_tenant_id_email_index" ON "subscription_portal_tokens" USING btree ("tenant_id","email");--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_values" CHECK ("subscription_settings"."reminder_days" between 0 and 14 and "subscription_settings"."out_of_stock" in ('skip', 'wait')
        and "subscription_settings"."after_failure" in ('pause', 'cancel') and "subscription_settings"."invoice_reminder_days" between 0 and 30
        and jsonb_array_length("subscription_settings"."retry_days") <= 5
        and "subscription_settings"."max_pause_days" between 1 and 365 and "subscription_settings"."max_reschedule_days" between 1 and 90);--> statement-breakpoint
-- Kundenportal (Sprint S4): RLS wie in 0001_rls.sql
ALTER TABLE "subscription_portal_tokens" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscription_portal_tokens"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "subscription_portal_sessions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscription_portal_sessions"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Planer: auch befristet pausierte Abos, deren Termin (Ende der Pause) im Vorlauf liegt
CREATE OR REPLACE FUNCTION subscription_due_tenants(p_now timestamptz, p_until timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT c.tenant_id FROM subscription_contracts c
    WHERE (c.status IN ('active', 'cancelled') AND c.next_at <= p_until)
       OR (c.status = 'cancelled' AND c.next_at IS NULL)
       OR (c.status = 'paused' AND c.paused_until IS NOT NULL
           AND (c.paused_until <= p_now OR c.next_at <= p_until))
    UNION
    SELECT DISTINCT y.tenant_id FROM subscription_cycles y WHERE y.status = 'scheduled'
  $$;
