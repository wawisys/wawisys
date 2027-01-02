CREATE TABLE "app_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"installation_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"content" jsonb,
	"fetched_at" timestamp with time zone,
	"next_fetch_at" timestamp with time zone DEFAULT now() NOT NULL,
	"requested_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD COLUMN "block_url" text;--> statement-breakpoint
ALTER TABLE "custom_app_installations" ADD COLUMN "block_position" text;--> statement-breakpoint
ALTER TABLE "custom_apps" ADD COLUMN "block_url" text;--> statement-breakpoint
ALTER TABLE "app_blocks" ADD CONSTRAINT "app_blocks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_blocks" ADD CONSTRAINT "app_blocks_installation_id_custom_app_installations_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."custom_app_installations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_blocks" ADD CONSTRAINT "app_blocks_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "app_blocks_installation_id_product_id_index" ON "app_blocks" USING btree ("installation_id","product_id");--> statement-breakpoint
CREATE INDEX "app_blocks_product_id_index" ON "app_blocks" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "app_blocks_tenant_id_index" ON "app_blocks" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "app_blocks_due" ON "app_blocks" USING btree ("requested_at") WHERE "app_blocks"."requested_at" is not null;--> statement-breakpoint
ALTER TABLE "app_blocks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "app_blocks" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Zustimmungsseite (F1) zeigt jetzt auch die Adresse des Shop-Blocks (F3)
DROP FUNCTION custom_app_by_client(text);
--> statement-breakpoint
CREATE FUNCTION custom_app_by_client(p_client_id text)
  RETURNS TABLE (id uuid, name text, developer_name text, redirect_url text, privacy_url text,
    scopes text[], webhook_url text, webhook_events text[], page_url text, block_url text,
    own boolean, available boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT a.id, a.name, t.name, a.redirect_url, a.privacy_url, a.scopes, a.webhook_url,
      a.webhook_events, a.page_url, a.block_url,
      coalesce(a.tenant_id = app_tenant_id(), false),
      coalesce(a.tenant_id = app_tenant_id() OR a.customer_tenant_id IS NULL
        OR a.customer_tenant_id = app_tenant_id(), false)
    FROM custom_apps a JOIN tenants t ON t.id = a.tenant_id
    WHERE a.client_id = p_client_id
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id = a.tenant_id)
  $$;
--> statement-breakpoint
-- Shop und Worker: Apps der Firma im Kontext, deren Block im Shop stehen soll. Nur verbundene,
-- nicht die gesperrter Entwickler.
CREATE FUNCTION custom_app_shop_blocks()
  RETURNS TABLE (id uuid, client_id text, app_name text, developer_name text, privacy_url text,
    block_url text, block_position text, session_secret_encrypted text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT i.id, a.client_id, i.app_name, i.developer_name, i.privacy_url, i.block_url,
      i.block_position, i.session_secret_encrypted
    FROM custom_app_installations i JOIN custom_apps a ON a.id = i.app_id
    WHERE i.tenant_id = app_tenant_id() AND i.removed_at IS NULL AND i.token_hash IS NOT NULL
      AND i.block_url IS NOT NULL AND i.block_position IS NOT NULL
      AND i.session_secret_encrypted IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM tenant_blocks b WHERE b.tenant_id IN (a.tenant_id, i.tenant_id))
  $$;
--> statement-breakpoint
-- Worker: vorgemerkte Blöcke aller Firmen, nur Kennungen; je App höchstens 20 auf einmal
CREATE FUNCTION app_blocks_due(p_limit int)
  RETURNS TABLE (id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT d.id, d.tenant_id FROM (
      SELECT b.id, b.tenant_id, b.requested_at,
        row_number() OVER (PARTITION BY b.installation_id ORDER BY b.requested_at, b.id) AS n
      FROM app_blocks b
      WHERE b.requested_at IS NOT NULL AND b.next_fetch_at <= now()
    ) d
    WHERE d.n <= 20
    ORDER BY d.requested_at, d.id
    LIMIT p_limit
  $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION close_custom_app() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  DELETE FROM webhook_endpoints w USING custom_app_installations i
    WHERE w.custom_app_installation_id = i.id AND i.app_id = OLD.id;
  DELETE FROM app_blocks b USING custom_app_installations i
    WHERE b.installation_id = i.id AND i.app_id = OLD.id;
  UPDATE custom_app_installations
    SET removed_at = coalesce(removed_at, now()), token_hash = NULL, code_hash = NULL,
      session_secret_encrypted = NULL
    WHERE app_id = OLD.id;
  RETURN OLD;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION custom_app_by_client(text), custom_app_shop_blocks(), app_blocks_due(int)
  FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION custom_app_by_client(text), custom_app_shop_blocks(),
      app_blocks_due(int) TO wawisys_app;
  END IF;
END $$;
