ALTER TABLE "reviews" ADD COLUMN "imported_from" text;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "import_ref" text;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_import_ref" ON "reviews" USING btree ("tenant_id","import_ref");