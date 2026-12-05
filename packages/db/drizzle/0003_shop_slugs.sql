-- Alle Shop-Slugs, damit die Admin-App für jeden Shop eine Subdomain <slug>.wawisys.com bei
-- mittwald anlegen kann (apps/admin/src/lib/shop-domains.ts). Nur der Slug, keine Tenant-Daten.
CREATE FUNCTION shop_slugs() RETURNS TABLE (slug text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT slug FROM shops ORDER BY created_at $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION shop_slugs() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION shop_slugs() TO wawisys_app;
  END IF;
END $$;
