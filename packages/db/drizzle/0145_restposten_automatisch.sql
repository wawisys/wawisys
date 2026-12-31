ALTER TABLE "automation_runs" DROP CONSTRAINT "automation_runs_period";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "remnant_excluded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_period" UNIQUE("automation_id","period_key","kind");