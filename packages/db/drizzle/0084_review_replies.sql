ALTER TABLE "review_settings" ADD COLUMN "notify_merchant" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "reply" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "notified_at" timestamp with time zone;--> statement-breakpoint
-- Bestehende Bewertungen gelten als gemeldet – sonst käme mit dem ersten neuen Hinweis alles auf einmal
UPDATE "reviews" SET "notified_at" = now() WHERE "status" <> 'unconfirmed';
