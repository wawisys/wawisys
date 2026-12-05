CREATE TABLE "box_contents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"month" text NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "box_contents_values" CHECK ("box_contents"."quantity" between 1 and 99 and "box_contents"."month" ~ '^[0-9]{4}-[0-9]{2}$')
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "box" jsonb;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "selection" jsonb;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "selection" jsonb;--> statement-breakpoint
ALTER TABLE "subscription_lines" ADD COLUMN "selection" jsonb;--> statement-breakpoint
ALTER TABLE "box_contents" ADD CONSTRAINT "box_contents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_contents" ADD CONSTRAINT "box_contents_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "box_contents" ADD CONSTRAINT "box_contents_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "box_contents_product_id_month_variant_id_index" ON "box_contents" USING btree ("product_id","month","variant_id");--> statement-breakpoint
CREATE INDEX "box_contents_tenant_id_index" ON "box_contents" USING btree ("tenant_id");--> statement-breakpoint
-- Abo-Boxen (Sprint S7): RLS wie in 0001_rls.sql
ALTER TABLE "box_contents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "box_contents"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
