CREATE TABLE "sale_promotion_products" (
	"tenant_id" uuid NOT NULL,
	"promotion_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "sale_promotion_products_promotion_id_product_id_pk" PRIMARY KEY("promotion_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "sale_promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"scope" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_promotions_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "sale_promotions_slug" UNIQUE("tenant_id","slug"),
	CONSTRAINT "sale_promotions_scope_value" CHECK ("sale_promotions"."scope" in ('category', 'brand', 'selection')),
	CONSTRAINT "sale_promotions_title" CHECK (char_length("sale_promotions"."title") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "product_sales" ADD COLUMN "promotion_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "promotion_id" uuid;--> statement-breakpoint
ALTER TABLE "sale_promotion_products" ADD CONSTRAINT "sale_promotion_products_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_promotion_products" ADD CONSTRAINT "sale_promotion_products_promotion_same_tenant" FOREIGN KEY ("promotion_id","tenant_id") REFERENCES "public"."sale_promotions"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_promotion_products" ADD CONSTRAINT "sale_promotion_products_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_promotions" ADD CONSTRAINT "sale_promotions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_promotions" ADD CONSTRAINT "sale_promotions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_promotion_products_product_id_index" ON "sale_promotion_products" USING btree ("product_id");--> statement-breakpoint
ALTER TABLE "product_sales" ADD CONSTRAINT "product_sales_promotion_same_tenant" FOREIGN KEY ("promotion_id","tenant_id") REFERENCES "public"."sale_promotions"("id","tenant_id") ON DELETE SET NULL ("promotion_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_promotion_same_tenant" FOREIGN KEY ("promotion_id","tenant_id") REFERENCES "public"."sale_promotions"("id","tenant_id") ON DELETE SET NULL ("promotion_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_sales_promotion_id_index" ON "product_sales" USING btree ("promotion_id");
--> statement-breakpoint
ALTER TABLE "sale_promotions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sale_promotions" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "sale_promotion_products" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sale_promotion_products" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Rabattaktion (Sprint M20): Name, Adresse und Artikel stehen ab dem Anlegen fest
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "sale_promotions" FROM wawisys_app;
    REVOKE UPDATE, DELETE ON "sale_promotion_products" FROM wawisys_app;
  END IF;
END $$;
