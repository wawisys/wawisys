ALTER TABLE "customers" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "password_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_portal_sessions" ADD COLUMN "method" text DEFAULT 'link' NOT NULL;--> statement-breakpoint
CREATE INDEX "subscription_portal_sessions_tenant_id_email_index" ON "subscription_portal_sessions" USING btree ("tenant_id","email");--> statement-breakpoint
ALTER TABLE "subscription_portal_sessions" ADD CONSTRAINT "subscription_portal_sessions_method" CHECK ("subscription_portal_sessions"."method" in ('link', 'password'));