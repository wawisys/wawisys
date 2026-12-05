ALTER TABLE "orders" ADD COLUMN "gift_info" jsonb;--> statement-breakpoint
ALTER TABLE "selling_plans" ADD COLUMN "prepaid" jsonb;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "prepaid_through" integer;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "prepaid_renew" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "gift_info" jsonb;