ALTER TABLE "cart_items" DROP CONSTRAINT "cart_items_cart_id_variant_id_pk";--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "selling_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "selling_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "subscription_terms" jsonb;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_plan_same_tenant" FOREIGN KEY ("selling_plan_id","tenant_id") REFERENCES "public"."selling_plans"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_line" UNIQUE NULLS NOT DISTINCT("cart_id","variant_id","selling_plan_id");--> statement-breakpoint
-- Abo-Positionen in Bestellungen (Sprint S2): wird der Plan gelöscht, bleiben die Bedingungen
-- (subscription_terms) und nur der Verweis entfällt – wie bei subscription_contracts (0053)
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_plan_same_tenant"
  FOREIGN KEY ("selling_plan_id", "tenant_id") REFERENCES "selling_plans" ("id", "tenant_id")
  ON DELETE SET NULL ("selling_plan_id");
