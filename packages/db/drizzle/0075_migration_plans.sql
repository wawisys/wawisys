CREATE TABLE "migration_plans" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"provider" text,
	"design_choice" text,
	"content_skipped" boolean DEFAULT false NOT NULL,
	"preview_confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "migration_plans_design_choice" CHECK ("migration_plans"."design_choice" is null or "migration_plans"."design_choice" in ('own', 'template'))
);
--> statement-breakpoint
ALTER TABLE "migration_plans" ADD CONSTRAINT "migration_plans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "migration_plans"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
