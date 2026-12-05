ALTER TABLE "shipping_accounts" DROP CONSTRAINT "shipping_accounts_provider";--> statement-breakpoint
ALTER TABLE "shipping_accounts" ADD COLUMN "billing_numbers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_accounts" ADD COLUMN "sender" jsonb;--> statement-breakpoint
ALTER TABLE "shipping_accounts" ADD COLUMN "sandbox" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_accounts" ADD CONSTRAINT "shipping_accounts_provider" CHECK ("shipping_accounts"."provider" in ('sendcloud', 'dhl'));