ALTER TABLE "shops" ADD COLUMN "theme_draft_by_claude" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "theme_versions" ADD COLUMN "by_claude" boolean DEFAULT false NOT NULL;