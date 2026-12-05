-- Warenkorb und Versand (Sprint C2): RLS wie in 0001_rls.sql, Startzone für bestehende Tenants.
ALTER TABLE "shipping_zones" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shipping_zones"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "carts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "carts"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "cart_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "cart_items"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Bestehende Tenants bekommen dieselbe Startzone wie neue (createTenant): Deutschland 4,90 €, ab 50 € frei
INSERT INTO shipping_zones (tenant_id, name, countries, price, free_from)
SELECT t.id, 'Deutschland', ARRAY['DE'], 490, 5000 FROM tenants t
WHERE NOT EXISTS (SELECT 1 FROM shipping_zones z WHERE z.tenant_id = t.id);
