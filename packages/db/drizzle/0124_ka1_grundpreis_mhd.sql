CREATE TABLE "price_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"price_gross" integer NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "expiry_type" text DEFAULT 'best_before' NOT NULL;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "content_amount" integer;--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "content_unit" text;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_history_variant_id_valid_from_index" ON "price_history" USING btree ("variant_id","valid_from");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_expiry_type" CHECK ("products"."expiry_type" in ('best_before', 'use_by'));--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_content" CHECK (("variants"."content_amount" is null) = ("variants"."content_unit" is null) and ("variants"."content_amount" is null or "variants"."content_amount" between 1 and 1000000000) and ("variants"."content_unit" is null or "variants"."content_unit" in ('g','kg','ml','l','m','m2')));--> statement-breakpoint
ALTER TABLE "price_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "price_history" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Preisverlauf (KI Automat Sprint 1): jede Preisänderung einer Variante als Zeile. Geschrieben nur
-- vom Trigger; die App darf nichts ändern oder löschen (Löschen der Variante räumt mit auf).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "price_history" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION record_price_history() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.price_gross IS DISTINCT FROM OLD.price_gross THEN
    -- clock_timestamp: mehrere Änderungen in einer Transaktion behalten ihre Reihenfolge
    INSERT INTO price_history (tenant_id, variant_id, price_gross, valid_from)
      VALUES (NEW.tenant_id, NEW.id, NEW.price_gross, clock_timestamp());
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER variants_price_history AFTER INSERT OR UPDATE OF price_gross ON "variants"
  FOR EACH ROW EXECUTE FUNCTION record_price_history();
--> statement-breakpoint
-- Heutige Preise als Startpunkt (der Verlauf davor ist unbekannt)
INSERT INTO price_history (tenant_id, variant_id, price_gross) SELECT tenant_id, id, price_gross FROM variants;
