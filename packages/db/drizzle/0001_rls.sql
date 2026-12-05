-- Mandantentrennung per Row-Level-Security (Konzept: „Datenmodell (Kern)“).
--
-- Die App verbindet als Rolle ohne Tabellenbesitz und ohne BYPASSRLS (docker/postgres/init.sql)
-- und setzt pro Transaktion app.tenant_id (packages/db/src/client.ts, withTenant). Ohne Kontext
-- liefert app_tenant_id() NULL – dann ist jede fachliche Tabelle leer und nicht beschreibbar.

CREATE FUNCTION app_tenant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tenants"
  USING ("id" = app_tenant_id()) WITH CHECK ("id" = app_tenant_id());
--> statement-breakpoint

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "memberships"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

ALTER TABLE "company_profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "company_profiles"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

ALTER TABLE "shops" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shops"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

ALTER TABLE "domains" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "domains"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

ALTER TABLE "api_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "api_keys"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

-- Eine Domain gehört zum Shop desselben Tenants (sonst könnte ein Tenant fremde Shops verlinken).
CREATE FUNCTION domains_shop_same_tenant() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shops WHERE id = NEW.shop_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'Shop % gehört nicht zu Tenant %', NEW.shop_id, NEW.tenant_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER domains_shop_same_tenant BEFORE INSERT OR UPDATE OF shop_id, tenant_id ON "domains"
  FOR EACH ROW EXECUTE FUNCTION domains_shop_same_tenant();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Schmale Abfragen über Tenant-Grenzen hinweg (SECURITY DEFINER, Besitzer umgeht RLS).
-- Jede beantwortet genau eine Frage und gibt nur die nötigen Spalten zurück.
-- search_path fest, damit niemand Funktionen oder Tabellen unterschieben kann.
-- ---------------------------------------------------------------------------------------------

-- Login: In welchen Tenants ist dieses Konto Mitglied?
CREATE FUNCTION user_tenants(p_user_id text)
  RETURNS TABLE (tenant_id uuid, name text, slug text, role membership_role)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, t.name, t.slug, m.role
    FROM memberships m JOIN tenants t ON t.id = m.tenant_id
    WHERE m.user_id = p_user_id
    ORDER BY m.created_at
  $$;
--> statement-breakpoint

-- Storefront: Shop zu <slug>.shops.wawisys.com
CREATE FUNCTION shop_by_slug(p_slug text)
  RETURNS TABLE (shop_id uuid, tenant_id uuid, name text, slug text, status shop_status)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id, tenant_id, name, slug, status FROM shops WHERE slug = p_slug $$;
--> statement-breakpoint

-- Storefront: Shop zu einer eigenen, verifizierten Domain
CREATE FUNCTION shop_by_hostname(p_hostname text)
  RETURNS TABLE (shop_id uuid, tenant_id uuid, name text, slug text, status shop_status)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.id, s.tenant_id, s.name, s.slug, s.status
    FROM domains d JOIN shops s ON s.id = d.shop_id
    WHERE d.hostname = lower(p_hostname) AND d.dns_status = 'verified'
  $$;
--> statement-breakpoint

-- Registrierung: Slug schon vergeben? (Shops und Tenants teilen sich den Namensraum)
CREATE FUNCTION shop_slug_taken(p_slug text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (SELECT 1 FROM shops WHERE slug = p_slug)
        OR EXISTS (SELECT 1 FROM tenants WHERE slug = p_slug)
  $$;
--> statement-breakpoint

-- API: gültiger Schlüssel zum SHA-256-Hash
CREATE FUNCTION api_key_by_hash(p_hash text)
  RETURNS TABLE (id uuid, tenant_id uuid, scopes text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id, tenant_id, scopes FROM api_keys WHERE hash = p_hash AND revoked_at IS NULL $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION user_tenants(text), shop_by_slug(text), shop_by_hostname(text),
  shop_slug_taken(text), api_key_by_hash(text) FROM PUBLIC;
--> statement-breakpoint
-- Die App-Rolle erhält EXECUTE über die Default-Privilegien (docker/postgres/init.sql).
-- Hier explizit nachgezogen, falls die Rolle auf einem Server anders angelegt wurde:
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION user_tenants(text), shop_by_slug(text), shop_by_hostname(text),
      shop_slug_taken(text), api_key_by_hash(text), app_tenant_id() TO wawisys_app;
  END IF;
END $$;
