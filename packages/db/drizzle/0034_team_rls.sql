-- Team und Rollen (Sprint C7). Funktionen aus 0001/0032 mit Rolle als Text neu anlegen.
CREATE FUNCTION user_tenants(p_user_id text)
  RETURNS TABLE (tenant_id uuid, name text, slug text, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, t.name, t.slug, m.role
    FROM memberships m JOIN tenants t ON t.id = m.tenant_id
    WHERE m.user_id = p_user_id
    ORDER BY m.created_at
  $$;
--> statement-breakpoint
CREATE FUNCTION mcp_oauth_actor(p_token_hash text, p_resource text)
  RETURNS TABLE (token_id text, tenant_id uuid, role text)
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
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "invitations"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "team_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "team_events"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Verlauf nur anhängen
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "team_events" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Einladung zum Link (Hash) – die Einladungsseite kennt die Firma vorher nicht
CREATE FUNCTION invitation_by_token(p_token_hash text)
  RETURNS TABLE (id uuid, tenant_id uuid, tenant_name text, email text, role text,
                 expires_at timestamptz, accepted_at timestamptz, revoked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT i.id, i.tenant_id, t.name, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at
    FROM invitations i JOIN tenants t ON t.id = i.tenant_id
    WHERE i.token_hash = p_token_hash
  $$;
--> statement-breakpoint
-- Einladung annehmen: nur offen, nicht abgelaufen, nur mit der eingeladenen E-Mail-Adresse.
-- Ein Inhaber wird dabei nie herabgestuft. Ergebnis: ok, missing, used, revoked, expired, email.
CREATE FUNCTION accept_invitation(p_token_hash text, p_user_id text)
  RETURNS TABLE (status text, tenant_id uuid)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  #variable_conflict use_column
  DECLARE
    inv invitations%ROWTYPE;
    user_email text;
  BEGIN
    SELECT * INTO inv FROM invitations WHERE token_hash = p_token_hash FOR UPDATE;
    IF NOT FOUND THEN RETURN QUERY SELECT 'missing'::text, NULL::uuid; RETURN; END IF;
    IF inv.accepted_at IS NOT NULL THEN RETURN QUERY SELECT 'used'::text, inv.tenant_id; RETURN; END IF;
    IF inv.revoked_at IS NOT NULL THEN RETURN QUERY SELECT 'revoked'::text, NULL::uuid; RETURN; END IF;
    IF inv.expires_at <= now() THEN RETURN QUERY SELECT 'expired'::text, NULL::uuid; RETURN; END IF;
    SELECT lower(u.email) INTO user_email FROM "user" u WHERE u.id = p_user_id;
    IF user_email IS DISTINCT FROM inv.email THEN RETURN QUERY SELECT 'email'::text, NULL::uuid; RETURN; END IF;
    INSERT INTO memberships (tenant_id, user_id, role) VALUES (inv.tenant_id, p_user_id, inv.role)
      ON CONFLICT (tenant_id, user_id) DO UPDATE
        SET role = CASE WHEN memberships.role = 'owner' THEN 'owner' ELSE excluded.role END;
    UPDATE invitations SET accepted_at = now() WHERE id = inv.id;
    INSERT INTO team_events (tenant_id, action, actor_id, target_email, role)
      VALUES (inv.tenant_id, 'joined', p_user_id, inv.email, inv.role);
    RETURN QUERY SELECT 'ok'::text, inv.tenant_id;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION user_tenants(text), mcp_oauth_actor(text, text),
  invitation_by_token(text), accept_invitation(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION user_tenants(text), mcp_oauth_actor(text, text),
      invitation_by_token(text), accept_invitation(text, text) TO wawisys_app;
  END IF;
END $$;
