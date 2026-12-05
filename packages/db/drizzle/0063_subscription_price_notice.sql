ALTER TABLE "subscription_lines" ADD COLUMN "pending_price" integer;--> statement-breakpoint
ALTER TABLE "subscription_lines" ADD COLUMN "pending_from" timestamp with time zone;