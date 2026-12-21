CREATE TABLE "set_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"set_variant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "set_components_values" CHECK ("set_components"."quantity" between 1 and 999 and "set_components"."set_variant_id" <> "set_components"."variant_id")
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "is_set" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "set_components" ADD CONSTRAINT "set_components_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_components" ADD CONSTRAINT "set_components_set_same_tenant" FOREIGN KEY ("set_variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_components" ADD CONSTRAINT "set_components_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "set_components_set_variant_id_variant_id_index" ON "set_components" USING btree ("set_variant_id","variant_id");--> statement-breakpoint
CREATE INDEX "set_components_variant_id_index" ON "set_components" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "set_components_tenant_id_index" ON "set_components" USING btree ("tenant_id");--> statement-breakpoint
-- Mandantentrennung (docs/DATENBANK.md)
ALTER TABLE "set_components" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "set_components" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
