ALTER TABLE "categories" ADD COLUMN "members_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "members_only" boolean DEFAULT false NOT NULL;