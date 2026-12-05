ALTER TABLE "order_items" ADD COLUMN "gift" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "selling_plans" ADD COLUMN "multi_discount" jsonb;--> statement-breakpoint
ALTER TABLE "selling_plans" ADD COLUMN "gift" jsonb;