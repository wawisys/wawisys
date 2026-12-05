-- Firma löschen (Len, 30.10.): nur die Inhaberin bzw. der Inhaber, nie eine interne Firma (Demo,
-- nordfaden), nicht mit echten Rechnungen (Aufbewahrungspflicht), laufendem Tarif oder eigener
-- Domain (Ingress bei mittwald). Alles Weitere hängt per ON DELETE CASCADE an tenants.
-- Gibt NULL zurück, wenn gelöscht, sonst den Grund als Kennung.
CREATE FUNCTION delete_tenant(p_tenant uuid, p_user text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM memberships m
                   WHERE m.tenant_id = p_tenant AND m.user_id = p_user AND m.role = 'owner') THEN
      RETURN 'not_owner';
    END IF;
    IF EXISTS (SELECT 1 FROM tenants t WHERE t.id = p_tenant AND t.plan = 'internal') THEN
      RETURN 'internal';
    END IF;
    IF EXISTS (SELECT 1 FROM invoices i WHERE i.tenant_id = p_tenant AND NOT i.test) THEN
      RETURN 'invoices';
    END IF;
    IF EXISTS (SELECT 1 FROM subscriptions s
               WHERE s.tenant_id = p_tenant AND s.status IN ('active', 'suspended')) THEN
      RETURN 'subscription';
    END IF;
    IF EXISTS (SELECT 1 FROM domains d WHERE d.tenant_id = p_tenant) THEN
      RETURN 'domains';
    END IF;
    DELETE FROM tenants WHERE id = p_tenant;
    RETURN NULL;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION delete_tenant(uuid, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION delete_tenant(uuid, text) TO wawisys_app;
  END IF;
END $$;
