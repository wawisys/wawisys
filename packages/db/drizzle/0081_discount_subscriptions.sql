ALTER TABLE "discount_codes" ADD COLUMN "subscription_scope" text DEFAULT 'first' NOT NULL;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "subscription_deliveries" integer;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "coupon_discount" jsonb;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_subscription" CHECK (("discount_codes"."subscription_scope" = 'first' and "discount_codes"."subscription_deliveries" is null)
        or ("discount_codes"."kind" = 'percent' and "discount_codes"."subscription_scope" = 'forever' and "discount_codes"."subscription_deliveries" is null)
        or ("discount_codes"."kind" = 'percent' and "discount_codes"."subscription_scope" = 'limited' and "discount_codes"."subscription_deliveries" between 2 and 99));