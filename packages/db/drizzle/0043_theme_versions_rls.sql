-- Versionen des Shop-Designs (Phase G): Mandantentrennung wie bei allen fachlichen Tabellen
ALTER TABLE "theme_versions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "theme_versions"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
