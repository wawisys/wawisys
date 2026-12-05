ALTER TABLE "payment_accounts" ADD COLUMN "auth" text DEFAULT 'api_key' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "access_token_encrypted" text;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "access_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "profile_id" text;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "account_name" text;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD COLUMN "live_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_accounts" ADD CONSTRAINT "payment_accounts_auth" CHECK ("payment_accounts"."auth" in ('api_key', 'oauth'));