-- RLS für Kategorien, Artikel und Varianten (Sprint B1), gleiche Policy wie in 0001_rls.sql.

ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "categories"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "products"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "variants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "variants"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

-- Kategorie desselben Tenants; beim Löschen der Kategorie nur category_id leeren (PG 15+),
-- tenant_id bleibt – drizzle-kit kann diese Form nicht erzeugen.
ALTER TABLE "products" ADD CONSTRAINT "products_category_same_tenant"
  FOREIGN KEY ("category_id", "tenant_id") REFERENCES "categories" ("id", "tenant_id")
  ON DELETE SET NULL ("category_id");
