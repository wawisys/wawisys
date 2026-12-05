-- Bestellungen (Sprint C3): RLS wie in 0001_rls.sql, Lagerbuchungen verweisen auf Bestellungen.
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "orders"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "order_items"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Verkauf/Storno im Lagerjournal gehört zu einer Bestellung desselben Tenants
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_order_same_tenant"
  FOREIGN KEY ("order_id", "tenant_id") REFERENCES "orders" ("id", "tenant_id") ON DELETE SET NULL ("order_id");
--> statement-breakpoint
-- Varianten dürfen gelöscht werden; die Bestellposition behält ihre Momentaufnahme
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_same_tenant"
  FOREIGN KEY ("variant_id", "tenant_id") REFERENCES "variants" ("id", "tenant_id") ON DELETE SET NULL ("variant_id");
