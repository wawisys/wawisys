CREATE TABLE "newsletter_subscribers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"consent_text" text NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"signup_ip" text,
	"confirm_ip" text,
	"confirm_token_hash" text,
	"confirm_expires_at" timestamp with time zone,
	"confirm_sent_at" timestamp with time zone,
	"unsubscribe_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	CONSTRAINT "newsletter_subscribers_tenant_email" UNIQUE("tenant_id","email"),
	CONSTRAINT "newsletter_subscribers_unsubscribe_token" UNIQUE("unsubscribe_token"),
	CONSTRAINT "newsletter_subscribers_status" CHECK ("newsletter_subscribers"."status" in ('pending', 'subscribed', 'unsubscribed'))
);
--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "newsletter_subscribers_tenant_id_status_index" ON "newsletter_subscribers" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "newsletter_subscribers_confirm_token_hash_index" ON "newsletter_subscribers" USING btree ("confirm_token_hash");--> statement-breakpoint
ALTER TABLE "newsletter_subscribers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "newsletter_subscribers"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());--> statement-breakpoint
-- Unbestätigte Newsletter-Anmeldungen nach einer Frist löschen (über alle Firmen, Aufräumen im Worker)
CREATE FUNCTION delete_pending_newsletter(max_age_days integer) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM newsletter_subscribers
      WHERE status = 'pending'
        AND created_at < now() - make_interval(days => greatest(max_age_days, 1))
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION delete_pending_newsletter(integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION delete_pending_newsletter(integer) TO wawisys_app;
  END IF;
END $$;
