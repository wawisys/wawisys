CREATE TABLE "supplier_price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"supplier_item_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"purchase_price" integer,
	"preferred" boolean DEFAULT false NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_price_history" ADD CONSTRAINT "supplier_price_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_price_history_variant_id_changed_at_index" ON "supplier_price_history" USING btree ("variant_id","changed_at");--> statement-breakpoint
CREATE INDEX "supplier_price_history_tenant_id_index" ON "supplier_price_history" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "supplier_price_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "supplier_price_history" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Die Historie ist ein Nachweis: anlegen (Trigger) und lesen, nicht ändern oder löschen
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "supplier_price_history" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Am Ende der Transaktion (aufgeschoben) den Stand festhalten, wenn er sich gegenüber der letzten
-- Zeile geändert hat – so entstehen aus „Hauptlieferant kurz zurücksetzen und neu setzen“ keine
-- Zwischenstände.
CREATE FUNCTION supplier_items_history() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp
  AS $$
DECLARE
  item_id uuid := coalesce(NEW.id, OLD.id);
  item_tenant uuid := coalesce(NEW.tenant_id, OLD.tenant_id);
  cur record;
  last record;
BEGIN
  -- Beim Löschen der ganzen Firma nichts mehr schreiben
  IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = item_tenant) THEN
    RETURN NULL;
  END IF;
  SELECT variant_id, purchase_price, preferred INTO cur FROM supplier_items WHERE id = item_id;
  SELECT purchase_price, preferred, removed INTO last FROM supplier_price_history
    WHERE supplier_item_id = item_id ORDER BY changed_at DESC, id DESC LIMIT 1;
  IF cur IS NULL THEN
    IF last IS NOT NULL AND NOT last.removed THEN
      INSERT INTO supplier_price_history (tenant_id, supplier_item_id, variant_id, purchase_price, preferred, removed)
        VALUES (item_tenant, item_id, OLD.variant_id, OLD.purchase_price, false, true);
    END IF;
  ELSIF last IS NULL OR last.removed OR last.purchase_price IS DISTINCT FROM cur.purchase_price
    OR last.preferred <> cur.preferred THEN
    INSERT INTO supplier_price_history (tenant_id, supplier_item_id, variant_id, purchase_price, preferred)
      VALUES (item_tenant, item_id, cur.variant_id, cur.purchase_price, cur.preferred);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER supplier_items_history AFTER INSERT OR UPDATE OR DELETE ON "supplier_items"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION supplier_items_history();
--> statement-breakpoint
-- Stand von heute als Anfang der Historie
INSERT INTO supplier_price_history (tenant_id, supplier_item_id, variant_id, purchase_price, preferred)
  SELECT tenant_id, id, variant_id, purchase_price, preferred FROM supplier_items;
--> statement-breakpoint
-- EK einer Variante (ohne Set) zum Zeitpunkt p_at, dieselbe Reihenfolge wie variant_base_cost:
-- Hauptlieferant, letzter Wareneingang, günstigster Lieferant. Liegt p_at vor dem Anfang der
-- Historie, gilt der Preis des letzten Wareneingangs davor, sonst der früheste bekannte –
-- dann geschätzt.
CREATE FUNCTION variant_base_cost_at(p_variant uuid, p_at timestamptz, OUT cost integer, OUT estimated boolean)
  LANGUAGE plpgsql STABLE SET search_path = public, pg_temp
  AS $$
DECLARE
  first_at timestamptz;
  received integer;
BEGIN
  estimated := false;
  SELECT min(changed_at) INTO first_at FROM supplier_price_history WHERE variant_id = p_variant;
  SELECT l.price INTO received FROM purchase_order_lines l
    JOIN purchase_orders o ON o.id = l.purchase_order_id
    WHERE l.variant_id = p_variant AND l.received > 0 AND l.price IS NOT NULL
      AND coalesce(o.ordered_at, o.created_at) < p_at
    ORDER BY coalesce(o.ordered_at, o.created_at) DESC, l.created_at DESC
    LIMIT 1;
  IF first_at IS NOT NULL AND first_at >= p_at THEN
    -- Vor dem Anfang der Historie
    estimated := true;
    IF received IS NOT NULL THEN
      cost := received;
      RETURN;
    END IF;
    p_at := first_at + interval '1 microsecond';
  END IF;
  WITH state AS (
    SELECT DISTINCT ON (supplier_item_id) purchase_price, preferred, removed
    FROM supplier_price_history
    WHERE variant_id = p_variant AND changed_at < p_at
    ORDER BY supplier_item_id, changed_at DESC, id DESC
  )
  SELECT coalesce(
    (SELECT max(purchase_price) FROM state WHERE preferred AND NOT removed AND purchase_price IS NOT NULL),
    CASE WHEN estimated THEN NULL ELSE received END,
    (SELECT min(purchase_price) FROM state WHERE NOT removed AND purchase_price IS NOT NULL)
  ) INTO cost;
END $$;
--> statement-breakpoint
-- Wie variant_unit_cost, aber zum Zeitpunkt p_at: Sets aus ihren Inhalten
CREATE FUNCTION variant_unit_cost_at(p_variant uuid, p_at timestamptz, OUT cost integer, OUT estimated boolean)
  LANGUAGE plpgsql STABLE SET search_path = public, pg_temp
  AS $$
DECLARE
  c record;
  part record;
  found_component boolean := false;
BEGIN
  cost := 0;
  estimated := false;
  FOR c IN SELECT variant_id, quantity FROM set_components WHERE set_variant_id = p_variant LOOP
    found_component := true;
    part := variant_base_cost_at(c.variant_id, p_at);
    IF part.cost IS NULL THEN
      cost := NULL;
      RETURN;
    END IF;
    cost := cost + part.cost * c.quantity;
    estimated := estimated OR part.estimated;
  END LOOP;
  IF NOT found_component THEN
    part := variant_base_cost_at(p_variant, p_at);
    cost := part.cost;
    estimated := part.estimated;
  END IF;
END $$;
