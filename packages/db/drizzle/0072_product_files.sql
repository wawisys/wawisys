CREATE TABLE "product_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"file_name" text NOT NULL,
	"path" text NOT NULL,
	"size" integer NOT NULL,
	"mime" text NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_files_size" CHECK ("product_files"."size" > 0 and "product_files"."size" <= 200 * 1024 * 1024)
);
--> statement-breakpoint
ALTER TABLE "product_files" ADD CONSTRAINT "product_files_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_files" ADD CONSTRAINT "product_files_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_files_product_id_released_at_index" ON "product_files" USING btree ("product_id","released_at");--> statement-breakpoint
CREATE INDEX "product_files_tenant_id_index" ON "product_files" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_files_path_index" ON "product_files" USING btree ("path");--> statement-breakpoint
ALTER TABLE "product_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "product_files"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "digital_consent_at" timestamp with time zone;