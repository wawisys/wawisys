CREATE TABLE "restock_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"consent_text" text NOT NULL,
	"token_hash" text NOT NULL,
	"confirm_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "restock_alerts" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "restock_alerts" ADD CONSTRAINT "restock_alerts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restock_alerts" ADD CONSTRAINT "restock_alerts_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "restock_alerts_variant_id_email_index" ON "restock_alerts" USING btree ("variant_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "restock_alerts_token_hash_index" ON "restock_alerts" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "restock_alerts_tenant_id_email_index" ON "restock_alerts" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "restock_alerts_waiting" ON "restock_alerts" USING btree ("tenant_id") WHERE "restock_alerts"."confirmed_at" is not null and "restock_alerts"."notified_at" is null;--> statement-breakpoint
ALTER TABLE "restock_alerts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "restock_alerts" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Firmen, bei denen jemand auf „Wieder da“ wartet – nur die IDs, damit der Worker weiß, wo er
-- nachsehen muss. Alles Weitere liest und schreibt er in withTenant (RLS).
CREATE FUNCTION restock_alert_tenants() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT tenant_id FROM restock_alerts
    WHERE confirmed_at IS NOT NULL AND notified_at IS NULL
  $$;
--> statement-breakpoint
-- Aufräumen über alle Firmen: unbestätigt nach 7 Tagen, sonst nach 12 Monaten. Eingereihte Mails
-- löschen ihre Zeile selbst; was nach 7 Tagen noch steht, ließ sich nicht zustellen.
CREATE FUNCTION delete_stale_restock_alerts() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM restock_alerts
      WHERE (confirmed_at IS NULL AND confirm_sent_at < now() - interval '7 days')
        OR confirmed_at < now() - interval '12 months'
        OR notified_at < now() - interval '7 days'
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION restock_alert_tenants() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION delete_stale_restock_alerts() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION restock_alert_tenants() TO wawisys_app;
    GRANT EXECUTE ON FUNCTION delete_stale_restock_alerts() TO wawisys_app;
  END IF;
END $$;
