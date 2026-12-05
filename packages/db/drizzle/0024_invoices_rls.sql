-- Rechnungen (Sprint C5): RLS wie in 0001_rls.sql
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "invoices"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Rechnungen sind unveränderbar (GoBD): die App darf sie nur anlegen und lesen. Korrekturen
-- später als Stornorechnung (neue Zeile), nie als Änderung.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "invoices" FROM wawisys_app;
  END IF;
END $$;
