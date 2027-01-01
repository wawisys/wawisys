CREATE TABLE "custom_app_installations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"app_id" uuid,
	"app_name" text NOT NULL,
	"developer_name" text NOT NULL,
	"redirect_url" text NOT NULL,
	"privacy_url" text,
	"scopes" text[] NOT NULL,
	"webhook_url" text,
	"webhook_events" text[] NOT NULL,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"code_challenge" text,
	"token_hash" text,
	"installed_by" text,
	"installed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"connected_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_by" text
);
--> statement-breakpoint
CREATE TABLE "custom_apps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"secret_hash" text NOT NULL,
	"name" text NOT NULL,
	"redirect_url" text NOT NULL,
	"privacy_url" text,
	"scopes" text[] NOT NULL,
	"webhook_url" text,
	"webhook_events" text[] NOT NULL,
	"customer_tenant_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD COLUMN "custom_app_installation_id" uuid;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD CONSTRAINT "custom_app_installations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD CONSTRAINT "custom_app_installations_app_id_custom_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."custom_apps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD CONSTRAINT "custom_app_installations_installed_by_user_id_fk" FOREIGN KEY ("installed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD CONSTRAINT "custom_app_installations_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_apps" ADD CONSTRAINT "custom_apps_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_apps" ADD CONSTRAINT "custom_apps_customer_tenant_id_tenants_id_fk" FOREIGN KEY ("customer_tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_apps" ADD CONSTRAINT "custom_apps_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_app_installations_active" ON "custom_app_installations" USING btree ("tenant_id","app_id") WHERE "custom_app_installations"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_app_installations_token_hash_index" ON "custom_app_installations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "custom_app_installations_code_hash_index" ON "custom_app_installations" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "custom_app_installations_app_id_index" ON "custom_app_installations" USING btree ("app_id");--> statement-breakpoint
CREATE UNIQUE INDEX "custom_apps_client_id_index" ON "custom_apps" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "custom_apps_tenant_id_index" ON "custom_apps" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "custom_apps_customer_tenant_id_index" ON "custom_apps" USING btree ("customer_tenant_id");--> statement-breakpoint
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_custom_app_installation_id_custom_app_installations_id_fk" FOREIGN KEY ("custom_app_installation_id") REFERENCES "public"."custom_app_installations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhook_endpoints_custom_app_installation_id_index" ON "webhook_endpoints" USING btree ("custom_app_installation_id");--> statement-breakpoint
ALTER TABLE "custom_apps" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "custom_apps" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "custom_app_installations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "custom_app_installations" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Installationsseite: App eines anderen Entwicklers zur Client-ID. `available` = für die Firma im
-- Kontext installierbar (eigene App, noch mit niemandem oder schon mit ihr verbunden).
CREATE FUNCTION custom_app_by_client(p_client_id text)
  RETURNS TABLE (id uuid, name text, developer_name text, redirect_url text, privacy_url text,
    scopes text[], webhook_url text, webhook_events text[], own boolean, available boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.id, a.name, t.name, a.redirect_url, a.privacy_url, a.scopes, a.webhook_url,
      a.webhook_events,
      coalesce(a.tenant_id = app_tenant_id(), false),
      coalesce(a.tenant_id = app_tenant_id() OR a.customer_tenant_id IS NULL
        OR a.customer_tenant_id = app_tenant_id(), false)
    FROM custom_apps a JOIN tenants t ON t.id = a.tenant_id
    WHERE a.client_id = p_client_id
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = a.tenant_id)
  $$;
--> statement-breakpoint
-- Zustimmung: Die erste fremde Firma bindet die App an sich. Zwei gleichzeitige Zustimmungen
-- warten aufeinander (Zeilensperre), die zweite bekommt false.
CREATE FUNCTION claim_custom_app(p_app_id uuid) RETURNS boolean
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH claimed AS (
      UPDATE custom_apps a
      SET customer_tenant_id =
        CASE WHEN a.tenant_id = app_tenant_id() THEN a.customer_tenant_id ELSE app_tenant_id() END
      WHERE a.id = p_app_id AND app_tenant_id() IS NOT NULL
        AND (a.tenant_id = app_tenant_id() OR a.customer_tenant_id IS NULL
          OR a.customer_tenant_id = app_tenant_id())
      RETURNING 1
    )
    SELECT EXISTS (SELECT 1 FROM claimed)
  $$;
--> statement-breakpoint
-- Token-Endpunkt: Installation zu Client-ID, Geheimnis und Code; eingelöst wird in withTenant
CREATE FUNCTION custom_app_by_code(p_client_id text, p_secret_hash text, p_code_hash text)
  RETURNS TABLE (installation_id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT i.id, i.tenant_id
    FROM custom_apps a JOIN custom_app_installations i ON i.app_id = a.id
    WHERE a.client_id = p_client_id AND a.secret_hash = p_secret_hash
      AND i.code_hash = p_code_hash AND i.code_expires_at > now() AND i.removed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id IN (a.tenant_id, i.tenant_id))
  $$;
--> statement-breakpoint
-- REST-API: Firma und Rechte zum Zugang einer App. Gelöschte Apps und gesperrte Firmen: kein Treffer.
CREATE FUNCTION custom_app_by_token(p_token_hash text)
  RETURNS TABLE (id uuid, tenant_id uuid, scopes text[])
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT i.id, i.tenant_id, i.scopes
    FROM custom_app_installations i JOIN custom_apps a ON a.id = i.app_id
    WHERE i.token_hash = p_token_hash AND i.removed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id IN (a.tenant_id, i.tenant_id))
  $$;
--> statement-breakpoint
-- Entwickler: Mit wem sind meine Apps verbunden? Nur Firmenname und Stand, nur eigene Apps.
CREATE FUNCTION custom_app_connections()
  RETURNS TABLE (app_id uuid, company text, connected boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.id, t.name, i.token_hash IS NOT NULL
    FROM custom_apps a
    JOIN custom_app_installations i ON i.app_id = a.id AND i.removed_at IS NULL
    JOIN tenants t ON t.id = i.tenant_id
    WHERE a.tenant_id = app_tenant_id()
    ORDER BY i.installed_at
  $$;
--> statement-breakpoint
-- Wird eine App (oder die Firma ihres Entwicklers) gelöscht, endet der Zugang beim Kunden sofort:
-- kein Token, keine Meldungen mehr. Der Eintrag bleibt dort als Verlauf.
CREATE FUNCTION close_custom_app() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  DELETE FROM webhook_endpoints w USING custom_app_installations i
    WHERE w.custom_app_installation_id = i.id AND i.app_id = OLD.id;
  UPDATE custom_app_installations
    SET removed_at = coalesce(removed_at, now()), token_hash = NULL, code_hash = NULL
    WHERE app_id = OLD.id;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER close_custom_app BEFORE DELETE ON "custom_apps"
  FOR EACH ROW EXECUTE FUNCTION close_custom_app();
--> statement-breakpoint
REVOKE ALL ON FUNCTION custom_app_by_client(text), claim_custom_app(uuid),
  custom_app_by_code(text, text, text), custom_app_by_token(text), custom_app_connections(),
  close_custom_app() FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION custom_app_by_client(text), claim_custom_app(uuid),
      custom_app_by_code(text, text, text), custom_app_by_token(text),
      custom_app_connections() TO wawisys_app;
    -- Der Verlauf beim Kunden ist ein Nachweis: nicht löschen
    REVOKE DELETE ON "custom_app_installations" FROM wawisys_app;
  END IF;
END $$;
