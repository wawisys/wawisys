-- Rechtstexte und Widerrufe (Sprint C6): RLS wie in 0001_rls.sql
ALTER TABLE "legal_pages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "legal_pages"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "withdrawals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "withdrawals"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Widerrufe sind Belege mit Eingangszeitpunkt: die App darf sie anlegen und lesen, nicht ändern
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "withdrawals" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Alte Warenkörbe aller Tenants löschen (Worker der Admin-App, stündlich). Schmal: nur Körbe,
-- nur nach Alter, gibt nur die Anzahl zurück. Positionen gehen per Fremdschlüssel mit.
CREATE FUNCTION delete_stale_carts(max_age_days integer) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM carts
      WHERE updated_at < now() - make_interval(days => greatest(max_age_days, 1))
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION delete_stale_carts(integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION delete_stale_carts(integer) TO wawisys_app;
  END IF;
END $$;
