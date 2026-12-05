CREATE TABLE "subscription_one_time_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"order_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_one_time_items_quantity" CHECK ("subscription_one_time_items"."quantity" between 1 and 99)
);
--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "mandate_payment_ref" text;--> statement-breakpoint
ALTER TABLE "subscription_one_time_items" ADD CONSTRAINT "subscription_one_time_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_one_time_items" ADD CONSTRAINT "subscription_one_time_items_contract_same_tenant" FOREIGN KEY ("contract_id","tenant_id") REFERENCES "public"."subscription_contracts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_one_time_items" ADD CONSTRAINT "subscription_one_time_items_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_one_time_items_contract_id_index" ON "subscription_one_time_items" USING btree ("contract_id");--> statement-breakpoint
-- Einmal-Artikel (Sprint S4): RLS wie in 0001_rls.sql; Bestellung löschen lässt den Eintrag stehen
ALTER TABLE "subscription_one_time_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscription_one_time_items"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "subscription_one_time_items" ADD CONSTRAINT "subscription_one_time_items_order_same_tenant"
  FOREIGN KEY ("order_id", "tenant_id") REFERENCES "orders" ("id", "tenant_id")
  ON DELETE SET NULL ("order_id");
