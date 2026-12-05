-- Lagerjournal (Sprint B3): RLS, Bestand per Trigger, Journal nur anhängen.

ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stock_movements"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "stock_levels" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stock_levels"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

-- Bestand fortschreiben. SECURITY DEFINER, weil die App stock_levels nicht schreiben darf.
-- tenant_id und variant_id stammen aus der Journalzeile, die RLS und der Fremdschlüssel
-- (variant_id, tenant_id) schon geprüft haben. Die Zeile in stock_levels wird dabei gesperrt –
-- gleichzeitige Buchungen derselben Variante laufen nacheinander, der CHECK (on_hand >= 0)
-- verhindert negativen Bestand auch bei parallelen Verkäufen.
CREATE FUNCTION apply_stock_movement() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  -- Erst mit 0 anlegen, dann addieren: Bei INSERT … ON CONFLICT DO UPDATE prüft Postgres den
  -- CHECK schon an der vorgeschlagenen Zeile (z. B. −2) und würde jede Abbuchung ablehnen.
  INSERT INTO stock_levels (variant_id, tenant_id, on_hand)
  VALUES (NEW.variant_id, NEW.tenant_id, 0)
  ON CONFLICT (variant_id) DO NOTHING;
  UPDATE stock_levels
    SET on_hand = on_hand + NEW.quantity, updated_at = now()
    WHERE variant_id = NEW.variant_id;
  RETURN NEW;
EXCEPTION WHEN check_violation THEN
  RAISE EXCEPTION 'Bestand würde negativ (Variante %)', NEW.variant_id
    USING ERRCODE = 'check_violation', HINT = 'stock_negative';
END $$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_apply AFTER INSERT ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION apply_stock_movement();
--> statement-breakpoint

-- Journal nur anhängen, Bestand nur über den Trigger. Ein Fehler in der App kann so weder
-- Buchungen umschreiben noch den Bestand direkt setzen.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "stock_movements" FROM wawisys_app;
    REVOKE INSERT, UPDATE, DELETE ON "stock_levels" FROM wawisys_app;
  END IF;
END $$;
