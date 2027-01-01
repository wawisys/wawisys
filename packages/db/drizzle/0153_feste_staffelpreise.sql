CREATE TABLE "variant_price_tiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"group_id" uuid,
	"min_quantity" integer NOT NULL,
	"price_gross" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "variant_price_tiers_step" UNIQUE NULLS NOT DISTINCT("variant_id","group_id","min_quantity"),
	CONSTRAINT "variant_price_tiers_values" CHECK ("variant_price_tiers"."min_quantity" between 2 and 9999 and "variant_price_tiers"."price_gross" between 0 and 100000000)
);
--> statement-breakpoint
ALTER TABLE "variant_price_tiers" ADD CONSTRAINT "variant_price_tiers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_price_tiers" ADD CONSTRAINT "variant_price_tiers_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variant_price_tiers" ADD CONSTRAINT "variant_price_tiers_group_same_tenant" FOREIGN KEY ("group_id","tenant_id") REFERENCES "public"."customer_groups"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "variant_price_tiers_tenant_id_index" ON "variant_price_tiers" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "variant_price_tiers_group_id_index" ON "variant_price_tiers" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "variant_price_tiers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "variant_price_tiers" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
