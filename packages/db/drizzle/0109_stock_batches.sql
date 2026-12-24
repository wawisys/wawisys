CREATE TABLE "stock_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"number" text NOT NULL,
	"best_before" date,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"counted" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_batches_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "stock_batches_not_negative" CHECK ("stock_batches"."on_hand" >= 0),
	CONSTRAINT "stock_batches_number_length" CHECK (char_length("stock_batches"."number") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "batch_tracked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_warehouse_same_tenant" FOREIGN KEY ("warehouse_id","tenant_id") REFERENCES "public"."warehouses"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_batches_number" ON "stock_batches" USING btree ("variant_id","warehouse_id",lower("number"));--> statement-breakpoint
CREATE INDEX "stock_batches_tenant_id_best_before_index" ON "stock_batches" USING btree ("tenant_id","best_before");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_batch_same_tenant" FOREIGN KEY ("batch_id","tenant_id") REFERENCES "public"."stock_batches"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_batch_id_index" ON "stock_movements" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "stock_batches" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stock_batches" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Bestand der Charge schreibt nur der Trigger; die App legt Chargen an und darf das MHD korrigieren
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "stock_batches" FROM wawisys_app;
    GRANT UPDATE ("best_before") ON "stock_batches" TO wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Heute in Deutschland: ab dem Tag nach dem MHD zählt die Charge nicht mehr im Shop
CREATE FUNCTION batch_today() RETURNS date LANGUAGE sql STABLE
  AS $$ SELECT (now() AT TIME ZONE 'Europe/Berlin')::date $$;
--> statement-breakpoint
-- Neue Charge: ohne Bestand, gezählt nur, wenn das MHD nicht vorbei ist
CREATE FUNCTION stock_batch_defaults() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp
  AS $$
BEGIN
  NEW.on_hand := 0;
  NEW.counted := NEW.best_before IS NULL OR NEW.best_before >= batch_today();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_batches_defaults BEFORE INSERT ON "stock_batches"
  FOR EACH ROW EXECUTE FUNCTION stock_batch_defaults();
--> statement-breakpoint
-- Buchung: Charge, Lager und Shop-Bestand. Ohne Charge darf nur der Rest ohne Charge sinken;
-- Buchungen auf eine abgelaufene Charge ändern den Shop-Bestand nicht (sie zählt dort nicht).
CREATE OR REPLACE FUNCTION apply_stock_movement() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  is_sellable boolean;
  batch_counted boolean := true;
  batched integer;
  stock integer;
BEGIN
  IF NEW.batch_id IS NOT NULL THEN
    UPDATE stock_batches
      SET on_hand = on_hand + NEW.quantity
      WHERE id = NEW.batch_id AND variant_id = NEW.variant_id AND warehouse_id = NEW.warehouse_id
      RETURNING counted INTO batch_counted;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Charge % passt nicht zu Variante und Lager', NEW.batch_id;
    END IF;
  END IF;
  INSERT INTO warehouse_stock (variant_id, warehouse_id, tenant_id, on_hand)
  VALUES (NEW.variant_id, NEW.warehouse_id, NEW.tenant_id, 0)
  ON CONFLICT (variant_id, warehouse_id) DO NOTHING;
  UPDATE warehouse_stock
    SET on_hand = on_hand + NEW.quantity, updated_at = now()
    WHERE variant_id = NEW.variant_id AND warehouse_id = NEW.warehouse_id
    RETURNING on_hand INTO stock;
  IF NEW.batch_id IS NULL AND NEW.quantity < 0 THEN
    SELECT coalesce(sum(on_hand), 0) INTO batched FROM stock_batches
      WHERE variant_id = NEW.variant_id AND warehouse_id = NEW.warehouse_id;
    IF batched > stock THEN
      RAISE EXCEPTION 'Bestand ohne Charge würde negativ' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  INSERT INTO stock_levels (variant_id, tenant_id, on_hand)
  VALUES (NEW.variant_id, NEW.tenant_id, 0)
  ON CONFLICT (variant_id) DO NOTHING;
  SELECT sellable INTO is_sellable FROM warehouses WHERE id = NEW.warehouse_id;
  IF is_sellable AND batch_counted THEN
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
-- Shop-Bestand neu: Shop-Lager ohne abgelaufene Chargen
CREATE OR REPLACE FUNCTION refresh_stock_levels() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  tenant uuid := coalesce(NEW.tenant_id, OLD.tenant_id);
BEGIN
  UPDATE stock_levels l SET on_hand = coalesce((
      SELECT sum(s.on_hand) FROM warehouse_stock s
      JOIN warehouses w ON w.id = s.warehouse_id
      WHERE s.variant_id = l.variant_id AND w.sellable
    ), 0) - coalesce((
      SELECT sum(b.on_hand) FROM stock_batches b
      JOIN warehouses w ON w.id = b.warehouse_id
      WHERE b.variant_id = l.variant_id AND w.sellable AND NOT b.counted
    ), 0), updated_at = now()
    WHERE l.tenant_id = tenant;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- MHD vorbei (oder korrigiert): Charge aus dem Shop-Bestand nehmen bzw. zurückgeben. Über alle
-- Firmen (Worker, stündlich) und nach einer MHD-Korrektur; ändert nur, was nicht mehr stimmt.
CREATE FUNCTION refresh_batch_expiry() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    UPDATE stock_batches b SET counted = NOT b.counted
      WHERE b.counted <> (b.best_before IS NULL OR b.best_before >= batch_today())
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
