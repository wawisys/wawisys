ALTER TABLE "automation_runs" DROP CONSTRAINT "automation_runs_period";--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "origin" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "automation_runs_period" ON "automation_runs" USING btree ("automation_id","period_key","kind") WHERE "automation_runs"."origin" = 'auto';--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_origin_value" CHECK ("automation_runs"."origin" in ('auto', 'manual'));