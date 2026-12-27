ALTER TABLE "order_items" ADD COLUMN "channel_line_id" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "channel_reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipping_labels" ADD COLUMN "order_shipment_id" uuid;--> statement-breakpoint
ALTER TABLE "shipping_labels" ADD CONSTRAINT "shipping_labels_shipment_same_tenant" FOREIGN KEY ("order_shipment_id","tenant_id") REFERENCES "public"."shipments"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Teilsendungen über Claude und Marktplätze (L3): die App vermerkt die Meldung an eBay/Amazon je
-- Sendung; Positionen und Menge bleiben unveränderlich
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT UPDATE ("channel_reported_at") ON "shipments" TO wawisys_app;
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX "shipping_labels_order_shipment_id_index" ON "shipping_labels" ("order_shipment_id");
