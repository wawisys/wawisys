ALTER TABLE "shipping_labels" ADD COLUMN "status_id" integer;--> statement-breakpoint
ALTER TABLE "shipping_labels" ADD COLUMN "status_message" text;--> statement-breakpoint
ALTER TABLE "shipping_labels" ADD COLUMN "status_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipping_labels" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "shipping_labels_tenant_id_parcel_id_index" ON "shipping_labels" USING btree ("tenant_id","parcel_id");