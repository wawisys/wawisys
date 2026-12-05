ALTER TYPE "public"."stock_reason" ADD VALUE 'transfer';--> statement-breakpoint
CREATE TABLE "warehouse_stock" (
	"variant_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "warehouse_stock_variant_id_warehouse_id_pk" PRIMARY KEY("variant_id","warehouse_id"),
	CONSTRAINT "warehouse_stock_not_negative" CHECK ("warehouse_stock"."on_hand" >= 0)
);
--> statement-breakpoint
CREATE TABLE "warehouses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country" text DEFAULT 'DE' NOT NULL,
	"sellable" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "warehouses_id_tenant" UNIQUE("id","tenant_id")
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_sign";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "warehouse_id" uuid;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_stock" ADD CONSTRAINT "warehouse_stock_warehouse_same_tenant" FOREIGN KEY ("warehouse_id","tenant_id") REFERENCES "public"."warehouses"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "warehouse_stock_warehouse_id_index" ON "warehouse_stock" USING btree ("warehouse_id");--> statement-breakpoint
CREATE UNIQUE INDEX "warehouses_name" ON "warehouses" USING btree ("tenant_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "warehouses_one_default" ON "warehouses" USING btree ("tenant_id") WHERE "warehouses"."is_default";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouse_same_tenant" FOREIGN KEY ("warehouse_id","tenant_id") REFERENCES "public"."warehouses"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_order_id_index" ON "stock_movements" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sign" CHECK (("stock_movements"."reason"::text in ('receipt', 'cancellation') and "stock_movements"."quantity" > 0)
        or ("stock_movements"."reason"::text in ('shrinkage', 'sale') and "stock_movements"."quantity" < 0)
        or ("stock_movements"."reason"::text in ('correction', 'transfer') and "stock_movements"."quantity" <> 0));
--> statement-breakpoint

-- Mehrere Lager (Len, 02.11.): Jede Firma bekommt ihr „Hauptlager“; alle bisherigen Buchungen und
-- Bestände gehören dorthin.
INSERT INTO "warehouses" ("tenant_id", "name", "is_default", "sellable")
  SELECT "id", 'Hauptlager', true, true FROM "tenants";
--> statement-breakpoint
UPDATE "stock_movements" m SET "warehouse_id" = w."id"
  FROM "warehouses" w WHERE w."tenant_id" = m."tenant_id" AND w."is_default";
--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "warehouse_id" SET NOT NULL;
--> statement-breakpoint
INSERT INTO "warehouse_stock" ("variant_id", "warehouse_id", "tenant_id", "on_hand")
  SELECT l."variant_id", w."id", l."tenant_id", l."on_hand"
  FROM "stock_levels" l JOIN "warehouses" w ON w."tenant_id" = l."tenant_id" AND w."is_default";
--> statement-breakpoint

ALTER TABLE "warehouses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "warehouses"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "warehouse_stock" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "warehouse_stock"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Bestand je Lager schreibt nur der Trigger
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE INSERT, UPDATE, DELETE ON "warehouse_stock" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint

-- Buchung fortschreiben: erst das Lager, dann – wenn es für den Shop zählt – den verkaufbaren
-- Bestand. Sperrt die betroffenen Zeilen; die CHECKs verhindern negativen Bestand je Lager.
CREATE OR REPLACE FUNCTION apply_stock_movement() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  is_sellable boolean;
BEGIN
  INSERT INTO warehouse_stock (variant_id, warehouse_id, tenant_id, on_hand)
  VALUES (NEW.variant_id, NEW.warehouse_id, NEW.tenant_id, 0)
  ON CONFLICT (variant_id, warehouse_id) DO NOTHING;
  UPDATE warehouse_stock
    SET on_hand = on_hand + NEW.quantity, updated_at = now()
    WHERE variant_id = NEW.variant_id AND warehouse_id = NEW.warehouse_id;
  INSERT INTO stock_levels (variant_id, tenant_id, on_hand)
  VALUES (NEW.variant_id, NEW.tenant_id, 0)
  ON CONFLICT (variant_id) DO NOTHING;
  SELECT sellable INTO is_sellable FROM warehouses WHERE id = NEW.warehouse_id;
  IF is_sellable THEN
    UPDATE stock_levels
      SET on_hand = on_hand + NEW.quantity, updated_at = now()
      WHERE variant_id = NEW.variant_id;
  END IF;
  RETURN NEW;
EXCEPTION WHEN check_violation THEN
  RAISE EXCEPTION 'Bestand würde negativ (Variante %)', NEW.variant_id
    USING ERRCODE = 'check_violation', HINT = 'stock_negative';
END $$;
--> statement-breakpoint

-- Lager zählt (nicht mehr) für den Shop oder wird gelöscht: verkaufbaren Bestand der Firma neu
-- aus den Lagern rechnen.
CREATE FUNCTION refresh_stock_levels() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  tenant uuid := coalesce(NEW.tenant_id, OLD.tenant_id);
BEGIN
  UPDATE stock_levels l SET on_hand = coalesce((
      SELECT sum(s.on_hand) FROM warehouse_stock s
      JOIN warehouses w ON w.id = s.warehouse_id
      WHERE s.variant_id = l.variant_id AND w.sellable
    ), 0), updated_at = now()
    WHERE l.tenant_id = tenant;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER warehouses_sellable_changed AFTER UPDATE OF sellable ON "warehouses"
  FOR EACH ROW WHEN (OLD.sellable IS DISTINCT FROM NEW.sellable)
  EXECUTE FUNCTION refresh_stock_levels();
--> statement-breakpoint
CREATE TRIGGER warehouses_deleted AFTER DELETE ON "warehouses"
  FOR EACH ROW EXECUTE FUNCTION refresh_stock_levels();

