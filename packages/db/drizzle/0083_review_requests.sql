CREATE TABLE "review_optouts" (
	"tenant_id" uuid NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_optouts_tenant_id_email_hash_pk" PRIMARY KEY("tenant_id","email_hash")
);
--> statement-breakpoint
CREATE TABLE "review_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"token_hashes" text[] DEFAULT '{}'::text[] NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"skip_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_requests_status" CHECK ("review_requests"."status" in ('scheduled', 'sent', 'reminded', 'done', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "review_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "review_settings" ADD COLUMN "requests_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "review_settings" ADD COLUMN "request_delay_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "review_settings" ADD COLUMN "reminder_days" integer DEFAULT 7;--> statement-breakpoint
ALTER TABLE "review_settings" ADD COLUMN "thanks_code_id" uuid;--> statement-breakpoint
ALTER TABLE "review_settings" ADD COLUMN "thanks_scope" text DEFAULT 'photo' NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "incentivized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "review_optouts" ADD CONSTRAINT "review_optouts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_order_same_tenant" FOREIGN KEY ("order_id","tenant_id") REFERENCES "public"."orders"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_requests_order_id_index" ON "review_requests" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "review_requests_tenant_id_sent_at_index" ON "review_requests" USING btree ("tenant_id","sent_at");--> statement-breakpoint
ALTER TABLE "review_settings" ADD CONSTRAINT "review_settings_thanks_code_id_discount_codes_id_fk" FOREIGN KEY ("thanks_code_id") REFERENCES "public"."discount_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_settings" ADD CONSTRAINT "review_settings_requests" CHECK ("review_settings"."request_delay_days" between 1 and 60 and ("review_settings"."reminder_days" is null or "review_settings"."reminder_days" between 1 and 60) and "review_settings"."thanks_scope" in ('all', 'photo'));--> statement-breakpoint
ALTER TABLE "review_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "review_requests"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());--> statement-breakpoint
ALTER TABLE "review_optouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "review_optouts"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
