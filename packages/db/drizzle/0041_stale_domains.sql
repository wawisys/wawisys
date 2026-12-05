-- Unbestätigte Domains nach 24 Stunden entfernen (Len, 26.10.2026): Sonst könnte eine Firma eine
-- fremde Domain eintragen und sie damit für den echten Inhaber blockieren (Hostname ist eindeutig).
-- Über Tenant-Grenzen, deshalb SECURITY DEFINER; löscht nur, was nie nachgewiesen wurde und
-- keinen Ingress bei mittwald hat, und gibt nur die Anzahl zurück.
CREATE FUNCTION delete_unverified_domains(p_hours integer) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH gone AS (
      DELETE FROM domains
      WHERE verified_at IS NULL
        AND dns_status <> 'verified'
        AND ingress_id IS NULL
        AND created_at < now() - make_interval(hours => p_hours)
      RETURNING 1
    )
    SELECT count(*)::integer FROM gone
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION delete_unverified_domains(integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION delete_unverified_domains(integer) TO wawisys_app;
  END IF;
END $$;
