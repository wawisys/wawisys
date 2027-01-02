ALTER TABLE "custom_app_installations" ADD COLUMN "page_url" text;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD COLUMN "session_secret_encrypted" text;--> statement-breakpoint
ALTER TABLE "custom_apps" ADD COLUMN "page_url" text;--> statement-breakpoint
-- Zustimmungsseite (F1) zeigt jetzt auch die Seite der App in der Verwaltung (F2)
DROP FUNCTION custom_app_by_client(text);
--> statement-breakpoint
CREATE FUNCTION custom_app_by_client(p_client_id text)
  RETURNS TABLE (id uuid, name text, developer_name text, redirect_url text, privacy_url text,
    scopes text[], webhook_url text, webhook_events text[], page_url text, own boolean,
    available boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.id, a.name, t.name, a.redirect_url, a.privacy_url, a.scopes, a.webhook_url,
      a.webhook_events, a.page_url,
      coalesce(a.tenant_id = app_tenant_id(), false),
      coalesce(a.tenant_id = app_tenant_id() OR a.customer_tenant_id IS NULL
        OR a.customer_tenant_id = app_tenant_id(), false)
    FROM custom_apps a JOIN tenants t ON t.id = a.tenant_id
    WHERE a.client_id = p_client_id
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = a.tenant_id)
  $$;
--> statement-breakpoint
-- App-Seiten der Firma im Kontext: nur verbundene Apps, nicht die gesperrter Entwickler. Die
-- Client-ID steht beim Entwickler, darum über die Firmengrenze.
CREATE FUNCTION custom_app_pages()
  RETURNS TABLE (id uuid, client_id text, app_name text, developer_name text, page_url text,
    session_secret_encrypted text, scopes text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT i.id, a.client_id, i.app_name, i.developer_name, i.page_url,
      i.session_secret_encrypted, i.scopes
    FROM custom_app_installations i JOIN custom_apps a ON a.id = i.app_id
    WHERE i.tenant_id = app_tenant_id() AND i.removed_at IS NULL AND i.token_hash IS NOT NULL
      AND i.page_url IS NOT NULL AND i.session_secret_encrypted IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id IN (a.tenant_id, i.tenant_id))
    ORDER BY i.app_name, i.id
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION close_custom_app() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  DELETE FROM webhook_endpoints w USING custom_app_installations i
    WHERE w.custom_app_installation_id = i.id AND i.app_id = OLD.id;
  UPDATE custom_app_installations
    SET removed_at = coalesce(removed_at, now()), token_hash = NULL, code_hash = NULL,
      session_secret_encrypted = NULL
    WHERE app_id = OLD.id;
  RETURN OLD;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION custom_app_by_client(text), custom_app_pages() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION custom_app_by_client(text), custom_app_pages() TO wawisys_app;
  END IF;
END $$;
