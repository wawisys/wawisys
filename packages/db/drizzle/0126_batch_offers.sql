CREATE TABLE "batch_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"steps" jsonb NOT NULL,
	"ends_on" date NOT NULL,
	"ended_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batch_offers_id_tenant" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
ALTER TABLE "cart_items" DROP CONSTRAINT "cart_items_line";--> statement-breakpoint
ALTER TABLE "stock_batches" ADD COLUMN "offer_until" date;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "batch_offer_id" uuid;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "seen_price" integer;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "batch_offer_id" uuid;--> statement-breakpoint
ALTER TABLE "batch_offers" ADD CONSTRAINT "batch_offers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_offers" ADD CONSTRAINT "batch_offers_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_offers" ADD CONSTRAINT "batch_offers_batch_same_tenant" FOREIGN KEY ("batch_id","tenant_id") REFERENCES "public"."stock_batches"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_offers" ADD CONSTRAINT "batch_offers_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_offers_variant_id_index" ON "batch_offers" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "batch_offers_batch_id_index" ON "batch_offers" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_offer_same_tenant" FOREIGN KEY ("batch_offer_id","tenant_id") REFERENCES "public"."batch_offers"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_line" UNIQUE NULLS NOT DISTINCT("cart_id","variant_id","selling_plan_id","batch_offer_id");--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_offer_same_tenant" FOREIGN KEY ("batch_offer_id","tenant_id") REFERENCES "public"."batch_offers"("id","tenant_id") ON DELETE SET NULL ("batch_offer_id") ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "batch_offers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "batch_offers" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Angebot je Charge (KI Automat Sprint 2): Angebote werden angelegt und von Hand beendet, sonst
-- nicht geändert; die App setzt an der Charge, bis wann sie im Angebot ist
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "batch_offers" FROM wawisys_app;
    GRANT UPDATE ("ended_at") ON "batch_offers" TO wawisys_app;
    GRANT UPDATE ("offer_until") ON "stock_batches" TO wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Charge im Angebot zählt wie eine gesperrte nicht im normalen Shop-Bestand – bis zum Tag nach
-- offer_until; danach gibt sie der stündliche Abgleich zurück
CREATE OR REPLACE FUNCTION stock_batch_defaults() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp
  AS $$
BEGIN
  NEW.on_hand := 0;
  NEW.counted := NEW.blocked_at IS NULL AND (NEW.best_before IS NULL OR NEW.best_before >= batch_today())
    AND (NEW.offer_until IS NULL OR NEW.offer_until < batch_today());
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION refresh_batch_expiry() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    UPDATE stock_batches b SET counted = NOT b.counted
      WHERE b.counted <> (b.blocked_at IS NULL AND (b.best_before IS NULL OR b.best_before >= batch_today())
        AND (b.offer_until IS NULL OR b.offer_until < batch_today()))
      RETURNING b.variant_id, b.warehouse_id, b.on_hand, b.counted
  LOOP
    IF r.on_hand <> 0 AND EXISTS (SELECT 1 FROM warehouses WHERE id = r.warehouse_id AND sellable) THEN
      UPDATE stock_levels
        SET on_hand = on_hand + CASE WHEN r.counted THEN r.on_hand ELSE -r.on_hand END,
          updated_at = now()
        WHERE variant_id = r.variant_id;
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
