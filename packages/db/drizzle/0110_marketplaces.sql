CREATE TABLE "marketplace_connections" (
	"tenant_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"account_id" text NOT NULL,
	"account_name" text DEFAULT '' NOT NULL,
	"refresh_token_encrypted" text NOT NULL,
	"refresh_token_expires_at" timestamp with time zone,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"orders_synced_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_connections_tenant_id_channel_pk" PRIMARY KEY("tenant_id","channel"),
	CONSTRAINT "marketplace_connections_channel" CHECK ("marketplace_connections"."channel" in ('ebay'))
);
--> statement-breakpoint
CREATE TABLE "marketplace_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"variant_id" uuid NOT NULL,
	"category_id" text NOT NULL,
	"category_name" text DEFAULT '' NOT NULL,
	"price" integer,
	"aspects" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"offer_id" text,
	"listing_id" text,
	"pushed_quantity" integer,
	"pushed_price" integer,
	"pushed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_listings_variant" UNIQUE("tenant_id","channel","variant_id"),
	CONSTRAINT "marketplace_listings_channel" CHECK ("marketplace_listings"."channel" in ('ebay')),
	CONSTRAINT "marketplace_listings_status" CHECK ("marketplace_listings"."status" in ('draft', 'active', 'ended', 'error')),
	CONSTRAINT "marketplace_listings_price" CHECK ("marketplace_listings"."price" is null or "marketplace_listings"."price" > 0),
	CONSTRAINT "marketplace_listings_category" CHECK (char_length("marketplace_listings"."category_id") between 1 and 20)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "channel" text DEFAULT 'shop' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "channel_order_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "channel_buyer" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "channel_reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "marketplace_connections_channel_account_id_index" ON "marketplace_connections" USING btree ("channel","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_channel_order" ON "orders" USING btree ("tenant_id","channel","channel_order_id") WHERE "orders"."channel_order_id" is not null;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_channel" CHECK ("orders"."channel" in ('shop', 'ebay'));--> statement-breakpoint
ALTER TABLE "marketplace_connections" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketplace_connections" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "marketplace_listings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketplace_listings" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Firmen mit Verbindung zu einem Marktplatz – für den Abgleich im Worker (nur IDs)
CREATE FUNCTION marketplace_tenants(p_channel text) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT c.tenant_id FROM marketplace_connections c WHERE c.channel = p_channel
  $$;
--> statement-breakpoint
-- Ein Nutzer hat sein Konto beim Marktplatz geschlossen (eBay: Pflicht-Benachrichtigung
-- MARKETPLACE_ACCOUNT_DELETION): Verbindung dieses Verkäufers löschen, Mitgliedsname als
-- Käufer aus allen Bestellungen entfernen. Bestellung und Rechnung bleiben (Aufbewahrungspflicht).
CREATE FUNCTION marketplace_account_deleted(p_channel text, p_account_id text, p_username text)
  RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE
    n integer := 0;
    m integer := 0;
  BEGIN
    IF coalesce(p_account_id, '') <> '' THEN
      DELETE FROM marketplace_connections WHERE channel = p_channel AND account_id = p_account_id;
      GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
    IF coalesce(p_username, '') <> '' THEN
      UPDATE orders SET channel_buyer = NULL, updated_at = now()
        WHERE channel = p_channel AND channel_buyer = p_username;
      GET DIAGNOSTICS m = ROW_COUNT;
    END IF;
    RETURN n + m;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION marketplace_tenants(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION marketplace_account_deleted(text, text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION marketplace_tenants(text) TO wawisys_app;
    GRANT EXECUTE ON FUNCTION marketplace_account_deleted(text, text, text) TO wawisys_app;
  END IF;
END $$;
