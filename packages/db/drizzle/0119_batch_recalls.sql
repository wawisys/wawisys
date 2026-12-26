CREATE TABLE "batch_recalls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"recipients" integer NOT NULL,
	"marketplace" integer DEFAULT 0 NOT NULL,
	"sent_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batch_recalls_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "batch_recalls_values" CHECK (char_length("batch_recalls"."subject") between 1 and 200 and char_length("batch_recalls"."body") between 1 and 10000)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "show_best_before" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD COLUMN "blocked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "batch_recalls" ADD CONSTRAINT "batch_recalls_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_recalls" ADD CONSTRAINT "batch_recalls_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_recalls" ADD CONSTRAINT "batch_recalls_batch_same_tenant" FOREIGN KEY ("batch_id","tenant_id") REFERENCES "public"."stock_batches"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_recalls_batch_id_index" ON "batch_recalls" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "batch_recalls_tenant_id_index" ON "batch_recalls" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "batch_recalls" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "batch_recalls" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Rückrufe sind ein Nachweis (anlegen und lesen); Chargen darf die App jetzt auch sperren
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "batch_recalls" FROM wawisys_app;
    GRANT UPDATE ("blocked_at") ON "stock_batches" TO wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Gesperrte Chargen zählen wie abgelaufene nicht im Shop-Bestand
CREATE OR REPLACE FUNCTION stock_batch_defaults() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp
  AS $$
BEGIN
  NEW.on_hand := 0;
  NEW.counted := NEW.blocked_at IS NULL AND (NEW.best_before IS NULL OR NEW.best_before >= batch_today());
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
      WHERE b.counted <> (b.blocked_at IS NULL AND (b.best_before IS NULL OR b.best_before >= batch_today()))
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
