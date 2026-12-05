-- App „Cookie-Banner“: Mandantentrennung wie bei allen fachlichen Tabellen
ALTER TABLE "consent_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "consent_settings"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "consent_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "consent_log"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Das Protokoll ist ein Nachweis: die App darf schreiben und lesen, aber nichts ändern oder löschen
-- (das übernimmt purge_consent_log nach Ablauf der Frist)
REVOKE UPDATE, DELETE ON "consent_log" FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "consent_log" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Alte Einträge löschen, je Firma nach ihrer Aufbewahrungsfrist (Standard 3 Jahre). Über
-- Tenant-Grenzen für den Worker, deshalb SECURITY DEFINER; gibt nur die Anzahl zurück.
CREATE FUNCTION purge_consent_log() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM consent_log l
      WHERE l.created_at < now() - make_interval(days => coalesce(
        (SELECT least(greatest((s.config->'general'->>'logRetentionDays')::integer, 30), 3650)
           FROM consent_settings s WHERE s.tenant_id = l.tenant_id),
        1095))
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION purge_consent_log() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION purge_consent_log() TO wawisys_app;
  END IF;
END $$;
