ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_values";--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD COLUMN "retry_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD COLUMN "payment_reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "retry_days" jsonb DEFAULT '[1,3,7]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "after_failure" text DEFAULT 'pause' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD COLUMN "invoice_reminder_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_values" CHECK ("subscription_settings"."reminder_days" between 0 and 14 and "subscription_settings"."out_of_stock" in ('skip', 'wait')
        and "subscription_settings"."after_failure" in ('pause', 'cancel') and "subscription_settings"."invoice_reminder_days" between 0 and 30
        and jsonb_array_length("subscription_settings"."retry_days") <= 5);