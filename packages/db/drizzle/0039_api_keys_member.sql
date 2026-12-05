-- API-Schlüssel hängen an der Person, die sie angelegt hat (Sicherheitsprüfung 26.10.2026):
-- Die Funktion liefert deren aktuelle Rolle mit. Ist sie nicht mehr im Team, gibt es keinen
-- Treffer – der Schlüssel endet mit der Mitgliedschaft, wie ein OAuth-Zugang (mcp_oauth_actor).
-- Ob die Rolle Schlüssel führen darf und welche Rechte übrig bleiben, prüft die App (roles.ts).
DROP FUNCTION api_key_by_hash(text);
--> statement-breakpoint
CREATE FUNCTION api_key_by_hash(p_hash text)
  RETURNS TABLE (id uuid, tenant_id uuid, scopes text[], role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT k.id, k.tenant_id, k.scopes, m.role
    FROM api_keys k
    JOIN memberships m ON m.tenant_id = k.tenant_id AND m.user_id = k.created_by
    WHERE k.hash = p_hash AND k.revoked_at IS NULL
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION api_key_by_hash(text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION api_key_by_hash(text) TO wawisys_app;
  END IF;
END $$;
