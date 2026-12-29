ALTER TABLE "orders" DROP CONSTRAINT "orders_channel";--> statement-breakpoint
ALTER TABLE "marketplace_connections" DROP CONSTRAINT "marketplace_connections_channel";--> statement-breakpoint
ALTER TABLE "marketplace_listings" DROP CONSTRAINT "marketplace_listings_channel";--> statement-breakpoint
ALTER TABLE "marketplace_listings" DROP CONSTRAINT "marketplace_listings_category";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_carrier" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "return_tracking_number" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "return_carrier" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "return_tracking_number" text;--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_channel" CHECK ("orders"."channel" in ('shop', 'ebay', 'amazon', 'otto'));--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_channel" CHECK ("marketplace_connections"."channel" in ('ebay', 'amazon', 'otto'));--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_channel" CHECK ("marketplace_listings"."channel" in ('ebay', 'amazon', 'otto'));--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_category" CHECK (char_length("marketplace_listings"."category_id") between 1 and 120);--> statement-breakpoint
-- Retouren-Sendungsnummer wie die Sendungsnummer nachtragbar; sonst bleibt die Sendung ein Nachweis
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT UPDATE ("return_carrier", "return_tracking_number") ON "shipments" TO wawisys_app;
  END IF;
END $$;
