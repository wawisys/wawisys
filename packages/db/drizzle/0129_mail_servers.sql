CREATE TABLE "mail_servers" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"host" text NOT NULL,
	"port" integer NOT NULL,
	"username" text NOT NULL,
	"password_encrypted" text NOT NULL,
	"from_name" text NOT NULL,
	"from_address" text NOT NULL,
	"dkim_selector" text NOT NULL,
	"per_hour" integer DEFAULT 100 NOT NULL,
	"checks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"checked_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_servers_port" CHECK ("mail_servers"."port" between 1 and 65535),
	CONSTRAINT "mail_servers_per_hour" CHECK ("mail_servers"."per_hour" between 1 and 10000)
);
--> statement-breakpoint
ALTER TABLE "newsletter_campaigns" ADD COLUMN "automation_campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "newsletter_campaigns" ADD COLUMN "stop_reason" text;--> statement-breakpoint
ALTER TABLE "mail_servers" ADD CONSTRAINT "mail_servers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_servers" ADD CONSTRAINT "mail_servers_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "newsletter_campaigns" ADD CONSTRAINT "newsletter_campaigns_automation_campaign_id_campaigns_id_fk" FOREIGN KEY ("automation_campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "newsletter_campaigns" ADD CONSTRAINT "newsletter_campaigns_automation" UNIQUE("automation_campaign_id");--> statement-breakpoint
ALTER TABLE "mail_servers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "mail_servers" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
