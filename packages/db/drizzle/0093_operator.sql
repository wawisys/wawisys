CREATE TABLE "operator_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"tenant_id" uuid,
	"user_id" text,
	"reason" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenant_blocks" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"blocked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"user_id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"blocked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenant_blocks" ADD CONSTRAINT "tenant_blocks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_blocks" ADD CONSTRAINT "tenant_blocks_blocked_by_user_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_blocks" ADD CONSTRAINT "user_blocks_blocked_by_user_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "operator_log_created_at_index" ON "operator_log" USING btree ("created_at");--> statement-breakpoint

-- Betreiber-Bereich (Sprint B, Len 04.11.). Sperren und Protokoll schreibt nur der Besitzer über die
-- SECURITY-DEFINER-Funktionen unten; die App liest die eigene Sperre (Hinweis im Admin) per RLS.
-- Wer Betreiber ist, prüft der Server (OPERATOR_EMAILS) vor jedem Aufruf; die Funktionen
-- verlangen zusätzlich eine bestehende, nicht gesperrte Person als Handelnde und protokollieren.
ALTER TABLE "tenant_blocks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tenant_blocks"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "operator_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "operator_log"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "tenant_blocks" FROM wawisys_app;
    REVOKE ALL ON "user_blocks", "operator_log" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint

CREATE FUNCTION operator_actor_ok(p_actor text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (SELECT 1 FROM "user" u WHERE u.id = p_actor)
       AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = p_actor)
  $$;
--> statement-breakpoint

-- Kennzahlen über alle Firmen – nur Zählungen
CREATE FUNCTION operator_stats(p_actor text)
  RETURNS TABLE (tenants bigint, users bigint, live_shops bigint, orders_7d bigint,
                 paid_plans bigint, blocked_tenants bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT (SELECT count(*) FROM tenants),
           (SELECT count(*) FROM "user"),
           (SELECT count(*) FROM shops WHERE status = 'live'),
           (SELECT count(*) FROM orders WHERE NOT test AND created_at > now() - interval '7 days'),
           (SELECT count(DISTINCT tenant_id) FROM subscriptions WHERE status = 'active'),
           (SELECT count(*) FROM tenant_blocks)
    WHERE operator_actor_ok(p_actor)
  $$;
--> statement-breakpoint

-- Firmen mit Kennzahlen und Kontakt des Inhabers – keine Inhalte (Kunden, Bestellungen, Umsätze)
CREATE FUNCTION operator_tenants(p_actor text, p_search text, p_tenant uuid, p_limit int)
  RETURNS TABLE (tenant_id uuid, name text, slug text, plan text, created_at timestamptz,
                 owner_name text, owner_email text, members bigint, products bigint,
                 orders_30d bigint, shop_status text, domains text, tarif text, tarif_status text,
                 last_activity timestamptz, blocked_at timestamptz, blocked_reason text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, t.name, t.slug, t.plan, t.created_at,
           o.name, o.email,
           (SELECT count(*) FROM memberships m WHERE m.tenant_id = t.id),
           (SELECT count(*) FROM products p WHERE p.tenant_id = t.id),
           (SELECT count(*) FROM orders x WHERE x.tenant_id = t.id AND NOT x.test
              AND x.created_at > now() - interval '30 days'),
           (SELECT s.status::text FROM shops s WHERE s.tenant_id = t.id ORDER BY s.created_at LIMIT 1),
           (SELECT string_agg(d.hostname, ', ' ORDER BY d.hostname) FROM domains d
              WHERE d.tenant_id = t.id AND d.dns_status = 'verified'),
           sub.plan, sub.status,
           greatest(
             (SELECT max(se.updated_at) FROM session se
                JOIN memberships m ON m.user_id = se.user_id WHERE m.tenant_id = t.id),
             (SELECT max(x.created_at) FROM orders x WHERE x.tenant_id = t.id)),
           b.created_at, b.reason
    FROM tenants t
    LEFT JOIN LATERAL (
      SELECT u.name, u.email FROM memberships m JOIN "user" u ON u.id = m.user_id
      WHERE m.tenant_id = t.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1
    ) o ON true
    LEFT JOIN LATERAL (
      SELECT s.plan, s.status FROM subscriptions s WHERE s.tenant_id = t.id
      ORDER BY (s.status IN ('active', 'suspended')) DESC, s.created_at DESC LIMIT 1
    ) sub ON true
    LEFT JOIN tenant_blocks b ON b.tenant_id = t.id
    WHERE operator_actor_ok(p_actor)
      AND (p_tenant IS NULL OR t.id = p_tenant)
      AND (coalesce(p_search, '') = ''
           OR t.name ILIKE '%' || p_search || '%'
           OR t.slug ILIKE '%' || p_search || '%'
           OR o.email ILIKE '%' || p_search || '%'
           OR EXISTS (SELECT 1 FROM domains d WHERE d.tenant_id = t.id
                        AND d.hostname ILIKE '%' || p_search || '%'))
    ORDER BY t.created_at DESC
    LIMIT p_limit
  $$;
--> statement-breakpoint

-- Personen (mit Firmen und Rollen); p_tenant = nur die Mitglieder dieser Firma
CREATE FUNCTION operator_users(p_actor text, p_search text, p_tenant uuid, p_limit int)
  RETURNS TABLE (user_id text, name text, email text, email_verified boolean,
                 created_at timestamptz, last_seen timestamptz, role text, tenants text,
                 owner_of bigint, blocked_at timestamptz, blocked_reason text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT u.id, u.name, u.email, u.email_verified, u.created_at,
           (SELECT max(se.updated_at) FROM session se WHERE se.user_id = u.id),
           (SELECT m.role FROM memberships m WHERE m.user_id = u.id AND m.tenant_id = p_tenant),
           (SELECT string_agg(t.name || ' (' || m.role || ')', ', ' ORDER BY m.created_at)
              FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = u.id),
           (SELECT count(*) FROM memberships m WHERE m.user_id = u.id AND m.role = 'owner'),
           b.created_at, b.reason
    FROM "user" u
    LEFT JOIN user_blocks b ON b.user_id = u.id
    WHERE operator_actor_ok(p_actor)
      AND (p_tenant IS NULL
           OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.tenant_id = p_tenant))
      AND (coalesce(p_search, '') = ''
           OR u.id = p_search
           OR u.name ILIKE '%' || p_search || '%' OR u.email ILIKE '%' || p_search || '%')
    ORDER BY u.created_at DESC
    LIMIT p_limit
  $$;
--> statement-breakpoint

CREATE FUNCTION operator_log_list(p_actor text, p_limit int)
  RETURNS TABLE (id uuid, created_at timestamptz, actor_email text, action text,
                 tenant_id uuid, user_id text, reason text, detail jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT l.id, l.created_at, coalesce(u.email, l.actor_id), l.action, l.tenant_id, l.user_id,
           l.reason, l.detail
    FROM operator_log l LEFT JOIN "user" u ON u.id = l.actor_id
    WHERE operator_actor_ok(p_actor)
    ORDER BY l.created_at DESC
    LIMIT p_limit
  $$;
--> statement-breakpoint

-- Firma sperren/entsperren. Ergebnis: NULL = erledigt, sonst Grund als Kennung
CREATE FUNCTION operator_block_tenant(p_actor text, p_tenant uuid, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_name text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    SELECT name INTO v_name FROM tenants WHERE id = p_tenant;
    IF v_name IS NULL THEN RETURN 'not_found'; END IF;
    IF EXISTS (SELECT 1 FROM tenant_blocks WHERE tenant_id = p_tenant) THEN RETURN 'already'; END IF;
    INSERT INTO tenant_blocks (tenant_id, reason, blocked_by) VALUES (p_tenant, p_reason, p_actor);
    INSERT INTO operator_log (actor_id, action, tenant_id, reason, detail)
      VALUES (p_actor, 'tenant_blocked', p_tenant, p_reason, jsonb_build_object('name', v_name));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint
CREATE FUNCTION operator_unblock_tenant(p_actor text, p_tenant uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_name text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    SELECT name INTO v_name FROM tenants WHERE id = p_tenant;
    DELETE FROM tenant_blocks WHERE tenant_id = p_tenant;
    IF NOT FOUND THEN RETURN 'not_blocked'; END IF;
    INSERT INTO operator_log (actor_id, action, tenant_id, detail)
      VALUES (p_actor, 'tenant_unblocked', p_tenant, jsonb_build_object('name', v_name));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint

-- Person sperren: alle Sitzungen beenden; sich selbst sperren geht nicht
CREATE FUNCTION operator_block_user(p_actor text, p_user text, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_email text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    IF p_actor = p_user THEN RETURN 'self'; END IF;
    SELECT email INTO v_email FROM "user" WHERE id = p_user;
    IF v_email IS NULL THEN RETURN 'not_found'; END IF;
    IF EXISTS (SELECT 1 FROM user_blocks WHERE user_id = p_user) THEN RETURN 'already'; END IF;
    INSERT INTO user_blocks (user_id, reason, blocked_by) VALUES (p_user, p_reason, p_actor);
    DELETE FROM session WHERE user_id = p_user;
    INSERT INTO operator_log (actor_id, action, user_id, reason, detail)
      VALUES (p_actor, 'user_blocked', p_user, p_reason, jsonb_build_object('email', v_email));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint
CREATE FUNCTION operator_unblock_user(p_actor text, p_user text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_email text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    SELECT email INTO v_email FROM "user" WHERE id = p_user;
    DELETE FROM user_blocks WHERE user_id = p_user;
    IF NOT FOUND THEN RETURN 'not_blocked'; END IF;
    INSERT INTO operator_log (actor_id, action, user_id, detail)
      VALUES (p_actor, 'user_unblocked', p_user, jsonb_build_object('email', v_email));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint

-- Firma löschen: dieselben Sperrgründe wie beim Inhaber (delete_tenant), nur ohne Inhaber-Prüfung
CREATE FUNCTION operator_delete_tenant(p_actor text, p_tenant uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_name text; v_slug text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    SELECT name, slug INTO v_name, v_slug FROM tenants WHERE id = p_tenant;
    IF v_name IS NULL THEN RETURN 'not_found'; END IF;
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
    INSERT INTO operator_log (actor_id, action, tenant_id, detail)
      VALUES (p_actor, 'tenant_deleted', p_tenant,
              jsonb_build_object('name', v_name, 'slug', v_slug));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint

-- Person löschen: nicht sich selbst, nicht solange sie Inhaber einer Firma ist
CREATE FUNCTION operator_delete_user(p_actor text, p_user text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_email text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    IF p_actor = p_user THEN RETURN 'self'; END IF;
    SELECT email INTO v_email FROM "user" WHERE id = p_user;
    IF v_email IS NULL THEN RETURN 'not_found'; END IF;
    IF EXISTS (SELECT 1 FROM memberships WHERE user_id = p_user AND role = 'owner') THEN
      RETURN 'owner';
    END IF;
    DELETE FROM "user" WHERE id = p_user;
    INSERT INTO operator_log (actor_id, action, user_id, detail)
      VALUES (p_actor, 'user_deleted', p_user, jsonb_build_object('email', v_email));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint

-- Gesperrt? Für Anmeldung (Person) und Storefront (Shop über Slug oder Domain)
CREATE FUNCTION user_block_reason(p_user text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT reason FROM user_blocks WHERE user_id = p_user $$;
--> statement-breakpoint
CREATE FUNCTION shop_blocked(p_slug text, p_hostname text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM shops s JOIN tenant_blocks b ON b.tenant_id = s.tenant_id
      WHERE s.slug = p_slug
         OR s.id IN (SELECT d.shop_id FROM domains d
                     WHERE d.hostname = lower(p_hostname) AND d.dns_status = 'verified'))
  $$;
--> statement-breakpoint

-- Gesperrte Firmen: Shop nicht auflösen, keine Schlüssel, kein Claude, Abo-Planer ruht
CREATE OR REPLACE FUNCTION shop_by_slug(p_slug text)
  RETURNS TABLE (shop_id uuid, tenant_id uuid, name text, slug text, status shop_status)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.id, s.tenant_id, s.name, s.slug, s.status FROM shops s
    WHERE s.slug = p_slug
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = s.tenant_id)
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION shop_by_hostname(p_hostname text)
  RETURNS TABLE (shop_id uuid, tenant_id uuid, name text, slug text, status shop_status)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT s.id, s.tenant_id, s.name, s.slug, s.status
    FROM domains d JOIN shops s ON s.id = d.shop_id
    WHERE d.hostname = lower(p_hostname) AND d.dns_status = 'verified'
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = s.tenant_id)
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION api_key_by_hash(p_hash text)
  RETURNS TABLE (id uuid, tenant_id uuid, scopes text[], role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT k.id, k.tenant_id, k.scopes, m.role
    FROM api_keys k
    JOIN memberships m ON m.tenant_id = k.tenant_id AND m.user_id = k.created_by
    WHERE k.hash = p_hash AND k.revoked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = k.tenant_id)
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = k.created_by)
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION mcp_oauth_actor(p_token_hash text, p_resource text)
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
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = ot.tenant_id)
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = ot.user_id)
    LIMIT 1
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION subscription_due_tenants(p_now timestamptz, p_until timestamptz)
  RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    (SELECT DISTINCT c.tenant_id FROM subscription_contracts c
     WHERE (c.status IN ('active', 'cancelled') AND c.next_at <= p_until)
        OR (c.status = 'cancelled' AND c.next_at IS NULL)
        OR (c.status = 'paused' AND c.paused_until IS NOT NULL
            AND (c.paused_until <= p_now OR c.next_at <= p_until))
     UNION
     SELECT DISTINCT y.tenant_id FROM subscription_cycles y WHERE y.status = 'scheduled'
     UNION
     SELECT DISTINCT m.tenant_id FROM customers m WHERE m.member)
    EXCEPT
    SELECT b.tenant_id FROM tenant_blocks b
  $$;
--> statement-breakpoint

-- user_tenants mit Sperre (andere Rückgabe → neu anlegen)
DROP FUNCTION user_tenants(text);
--> statement-breakpoint
CREATE FUNCTION user_tenants(p_user_id text)
  RETURNS TABLE (tenant_id uuid, name text, slug text, role text, blocked boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT t.id, t.name, t.slug, m.role,
           EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = t.id)
    FROM memberships m JOIN tenants t ON t.id = m.tenant_id
    WHERE m.user_id = p_user_id
    ORDER BY m.created_at
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION operator_actor_ok(text), operator_stats(text),
  operator_tenants(text, text, uuid, int), operator_users(text, text, uuid, int),
  operator_log_list(text, int), operator_block_tenant(text, uuid, text),
  operator_unblock_tenant(text, uuid), operator_block_user(text, text, text),
  operator_unblock_user(text, text), operator_delete_tenant(text, uuid),
  operator_delete_user(text, text), user_block_reason(text), shop_blocked(text, text),
  user_tenants(text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION operator_stats(text),
      operator_tenants(text, text, uuid, int), operator_users(text, text, uuid, int),
      operator_log_list(text, int), operator_block_tenant(text, uuid, text),
      operator_unblock_tenant(text, uuid), operator_block_user(text, text, text),
      operator_unblock_user(text, text), operator_delete_tenant(text, uuid),
      operator_delete_user(text, text), user_block_reason(text), shop_blocked(text, text),
      user_tenants(text) TO wawisys_app;
  END IF;
END $$;
