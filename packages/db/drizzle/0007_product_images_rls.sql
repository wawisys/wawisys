-- RLS für Produktbilder (Sprint B2), gleiche Policy wie in 0001_rls.sql.
ALTER TABLE "product_images" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "product_images"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Variante desselben Tenants; wird sie gelöscht, bleibt das Bild am Artikel (nur variant_id leeren)
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_variant_same_tenant"
  FOREIGN KEY ("variant_id", "tenant_id") REFERENCES "variants" ("id", "tenant_id")
  ON DELETE SET NULL ("variant_id");
