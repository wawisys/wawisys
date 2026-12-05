CREATE TABLE "chatgpt_ads_conversions" (
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"consent" boolean NOT NULL,
	"oppref" text,
	"obref" text,
	"ip_address" text,
	"user_agent" text,
	"source_url" text NOT NULL,
	"trigger" text,
	"validate_only" boolean,
	"attempts" integer DEFAULT 0 NOT NULL,
	"http_status" integer,
	"response" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "chatgpt_ads_conversions_tenant_id_order_id_pk" PRIMARY KEY("tenant_id","order_id")
);
--> statement-breakpoint
CREATE TABLE "chatgpt_ads_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"feed_token" text NOT NULL,
	"feed_enabled" boolean DEFAULT true NOT NULL,
	"feed_brand" text DEFAULT '' NOT NULL,
	"conversions_enabled" boolean DEFAULT false NOT NULL,
	"pixel_id" text DEFAULT '' NOT NULL,
	"pixel_order" boolean DEFAULT true NOT NULL,
	"server_enabled" boolean DEFAULT true NOT NULL,
	"api_key_encrypted" text,
	"send_on" text[] DEFAULT '{"paid","shipped"}' NOT NULL,
	"validate_only" boolean DEFAULT true NOT NULL,
	"consent_required" boolean DEFAULT true NOT NULL,
	"consent_category" text DEFAULT 'marketing' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "chatgpt_ads_conversions" ADD CONSTRAINT "chatgpt_ads_conversions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatgpt_ads_conversions" ADD CONSTRAINT "chatgpt_ads_conversions_order_same_tenant" FOREIGN KEY ("order_id","tenant_id") REFERENCES "public"."orders"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatgpt_ads_settings" ADD CONSTRAINT "chatgpt_ads_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chatgpt_ads_conversions_tenant_id_created_at_index" ON "chatgpt_ads_conversions" USING btree ("tenant_id","created_at");--> statement-breakpoint
-- App „ChatGPT Ads“: Mandantentrennung wie bei allen fachlichen Tabellen
ALTER TABLE "chatgpt_ads_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "chatgpt_ads_settings"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "chatgpt_ads_conversions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "chatgpt_ads_conversions"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
