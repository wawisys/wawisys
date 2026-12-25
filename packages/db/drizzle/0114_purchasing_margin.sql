ALTER TABLE "order_items" ADD COLUMN "unit_cost" integer;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "cost_estimated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "show_prices" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "sent_to" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "street" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "postal_code" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "city" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "country" text DEFAULT 'DE' NOT NULL;--> statement-breakpoint
-- Einkaufspreis netto je Stück einer Variante: Hauptlieferant, sonst der letzte Wareneingang mit
-- Preis, sonst der günstigste Lieferant. Ein Set kostet die Summe seiner Inhalte (null, wenn
-- einem Inhalt der Preis fehlt). Läuft als Aufrufer – RLS gilt wie für jede andere Abfrage.
CREATE FUNCTION variant_unit_cost(p_variant uuid) RETURNS integer
  LANGUAGE plpgsql STABLE SET search_path = public, pg_temp
  AS $$
DECLARE
  total integer := 0;
  part integer;
  c record;
  found_component boolean := false;
BEGIN
  IF p_variant IS NULL THEN
    RETURN NULL;
  END IF;
  FOR c IN SELECT variant_id, quantity FROM set_components WHERE set_variant_id = p_variant LOOP
    found_component := true;
    part := variant_base_cost(c.variant_id);
    IF part IS NULL THEN
      RETURN NULL;
    END IF;
    total := total + part * c.quantity;
  END LOOP;
  IF found_component THEN
    RETURN total;
  END IF;
  RETURN variant_base_cost(p_variant);
END $$;
--> statement-breakpoint
CREATE FUNCTION variant_base_cost(p_variant uuid) RETURNS integer
  LANGUAGE sql STABLE SET search_path = public, pg_temp
  AS $$
  SELECT coalesce(
    (SELECT purchase_price FROM supplier_items
      WHERE variant_id = p_variant AND preferred AND purchase_price IS NOT NULL),
    (SELECT l.price FROM purchase_order_lines l
      JOIN purchase_orders o ON o.id = l.purchase_order_id
      WHERE l.variant_id = p_variant AND l.received > 0 AND l.price IS NOT NULL
      ORDER BY coalesce(o.ordered_at, o.created_at) DESC, l.created_at DESC
      LIMIT 1),
    (SELECT min(purchase_price) FROM supplier_items
      WHERE variant_id = p_variant AND purchase_price IS NOT NULL)
  )
$$;
--> statement-breakpoint
-- EK einer Bestellposition je Stück: Abo-Box = Summe ihres Inhalts (Menge je Box), sonst die Variante
CREATE FUNCTION order_item_unit_cost(p_variant uuid, p_selection jsonb) RETURNS integer
  LANGUAGE plpgsql STABLE SET search_path = public, pg_temp
  AS $$
DECLARE
  total integer := 0;
  part integer;
  item jsonb;
BEGIN
  IF p_selection IS NOT NULL AND jsonb_typeof(p_selection) = 'array' THEN
    FOR item IN SELECT * FROM jsonb_array_elements(p_selection) LOOP
      part := variant_unit_cost((item->>'variantId')::uuid);
      IF part IS NULL THEN
        RETURN NULL;
      END IF;
      total := total + part * coalesce((item->>'quantity')::integer, 1);
    END LOOP;
    RETURN total;
  END IF;
  RETURN variant_unit_cost(p_variant);
END $$;
--> statement-breakpoint
CREATE FUNCTION order_items_cost() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp
  AS $$
BEGIN
  IF NEW.unit_cost IS NULL THEN
    NEW.unit_cost := order_item_unit_cost(NEW.variant_id, NEW.selection);
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER order_items_cost BEFORE INSERT ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION order_items_cost();
--> statement-breakpoint
-- Alte Positionen: einmalig mit dem heutigen EK, als geschätzt gekennzeichnet
UPDATE "order_items" SET
  "unit_cost" = order_item_unit_cost("variant_id", "selection"),
  "cost_estimated" = true
WHERE "unit_cost" IS NULL AND order_item_unit_cost("variant_id", "selection") IS NOT NULL;
