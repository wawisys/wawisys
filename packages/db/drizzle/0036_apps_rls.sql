-- App-Marktplatz (Sprint F1): Mandantentrennung und unveränderlicher Verlauf
ALTER TABLE "app_installations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "app_installations"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "app_waitlist" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "app_waitlist"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Installationen sind der Verlauf: nicht löschen, nur das Entfernen eintragen
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "app_installations" FROM wawisys_app;
    GRANT UPDATE ("uninstalled_at", "uninstalled_by") ON "app_installations" TO wawisys_app;
  END IF;
END $$;
