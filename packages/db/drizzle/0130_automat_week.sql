ALTER TABLE "automation_runs" ADD COLUMN "check_status" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "check_result" jsonb;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "check_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "mail_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "mail_status" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "excluded_batch_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "result" jsonb;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_check_value" CHECK ("automation_runs"."check_status" in ('passed', 'failed'));--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_mail_value" CHECK ("automation_runs"."mail_status" in ('started', 'skipped', 'manual'));