ALTER TABLE "subscription_cancellations" ADD COLUMN "decision" text;--> statement-breakpoint
ALTER TABLE "subscription_cancellations" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_cancellations" ADD COLUMN "decision_note" text;--> statement-breakpoint
ALTER TABLE "subscription_cancellations" ADD CONSTRAINT "subscription_cancellations_decision" CHECK ("subscription_cancellations"."decision" is null or "subscription_cancellations"."decision" in ('accepted', 'rejected'));