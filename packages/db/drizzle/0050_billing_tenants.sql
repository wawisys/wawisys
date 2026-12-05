-- Sprint T2: Firmen, bei denen der stündliche Abrechnungs-Lauf etwas prüfen muss – ein Abo oder ein
-- geöffneter Shop, außer den kostenlosen („internal“). Über Tenant-Grenzen für den Worker, deshalb
-- SECURITY DEFINER; gibt nur Kennungen zurück, alles Weitere liest der Worker mit withTenant.
CREATE FUNCTION billing_tenants() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id FROM tenants t
    WHERE t.plan <> 'internal'
      AND (EXISTS (SELECT 1 FROM subscriptions s WHERE s.tenant_id = t.id AND s.status <> 'pending')
        OR EXISTS (SELECT 1 FROM shops sh WHERE sh.tenant_id = t.id AND sh.status = 'live'))
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION billing_tenants() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION billing_tenants() TO wawisys_app;
  END IF;
END $$;
