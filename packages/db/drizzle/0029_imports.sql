CREATE TABLE "import_refs" (
	"tenant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"internal_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"shop_domain" text NOT NULL,
	"secret_encrypted" text NOT NULL,
	"shop_name" text,
	"settings" jsonb DEFAULT '{"defaultTaxRate":19,"taxByType":{},"importCustomers":true}'::jsonb NOT NULL,
	"last_report" jsonb,
	"last_run_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "redirects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"from_path" text NOT NULL,
	"to_path" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_refs" ADD CONSTRAINT "import_refs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_sources" ADD CONSTRAINT "import_sources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redirects" ADD CONSTRAINT "redirects_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "import_refs_tenant_id_provider_kind_external_id_index" ON "import_refs" USING btree ("tenant_id","provider","kind","external_id");--> statement-breakpoint
CREATE INDEX "import_refs_tenant_id_internal_id_index" ON "import_refs" USING btree ("tenant_id","internal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "import_sources_tenant_id_provider_index" ON "import_sources" USING btree ("tenant_id","provider");--> statement-breakpoint
CREATE UNIQUE INDEX "redirects_tenant_id_from_path_index" ON "redirects" USING btree ("tenant_id","from_path");