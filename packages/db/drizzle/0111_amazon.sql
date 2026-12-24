ALTER TABLE "orders" DROP CONSTRAINT "orders_channel";--> statement-breakpoint
ALTER TABLE "marketplace_connections" DROP CONSTRAINT "marketplace_connections_channel";--> statement-breakpoint
ALTER TABLE "marketplace_listings" DROP CONSTRAINT "marketplace_listings_channel";--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_channel" CHECK ("orders"."channel" in ('shop', 'ebay', 'amazon'));--> statement-breakpoint
ALTER TABLE "marketplace_connections" ADD CONSTRAINT "marketplace_connections_channel" CHECK ("marketplace_connections"."channel" in ('ebay', 'amazon'));--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_channel" CHECK ("marketplace_listings"."channel" in ('ebay', 'amazon'));