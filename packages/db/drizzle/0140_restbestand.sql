ALTER TABLE "products" ADD COLUMN "remnant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "remnant_percent" smallint DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "remnant_reduced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "kind" text DEFAULT 'mhd' NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "variant_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE SET NULL ("variant_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_remnant_percent" CHECK ("products"."remnant_percent" between 1 and 90);--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_kind_value" CHECK ("automation_runs"."kind" in ('mhd', 'remnant'));