-- Claude-Connector (Sprint E3): Firmen-Zuordnung je Person und App mit RLS wie in 0001_rls.sql
ALTER TABLE "oauth_tenant" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "oauth_tenant"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Access-Token (Hash) → Firma und Rolle, über Firmengrenzen hinweg (der MCP-Endpunkt kennt die
-- Firma vorher nicht). Schmal: nur gültige, nicht widerrufene Tokens genau dieser Ressource
-- (Audience, RFC 8707), nur aktive Apps, nur solange die Person noch Mitglied ist.
CREATE FUNCTION mcp_oauth_actor(p_token_hash text, p_resource text)
  RETURNS TABLE (token_id text, tenant_id uuid, role membership_role)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, ot.tenant_id, m.role
    FROM oauth_access_token t
    JOIN oauth_tenant ot ON ot.user_id = t.user_id AND ot.client_id = t.client_id
    JOIN memberships m ON m.tenant_id = ot.tenant_id AND m.user_id = ot.user_id
    JOIN oauth_client c ON c.client_id = t.client_id AND coalesce(c.disabled, false) = false
    WHERE t.token = p_token_hash
      AND t.revoked IS NULL
      AND t.expires_at > now()
      AND p_resource = ANY (t.resources)
    LIMIT 1
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION mcp_oauth_actor(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION mcp_oauth_actor(text, text) TO wawisys_app;
  END IF;
END $$;
