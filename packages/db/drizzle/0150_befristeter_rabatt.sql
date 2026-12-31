CREATE TABLE "product_sale_prices" (
	"tenant_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"price" integer NOT NULL,
	"reference" integer NOT NULL,
	CONSTRAINT "product_sale_prices_sale_id_variant_id_pk" PRIMARY KEY("sale_id","variant_id"),
	CONSTRAINT "product_sale_prices_values" CHECK ("product_sale_prices"."price" > 0 and "product_sale_prices"."price" <= "product_sale_prices"."reference")
);
--> statement-breakpoint
CREATE TABLE "product_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"percent" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"ends_on" date NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_sales_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "product_sales_values" CHECK ("product_sales"."percent" between 1 and 90 and "product_sales"."ends_at" > "product_sales"."starts_at"
        and ("product_sales"."end_reason" is null or "product_sales"."end_reason" in ('manual', 'check', 'stopped')))
);
--> statement-breakpoint
ALTER TABLE "automation_runs" DROP CONSTRAINT "automation_runs_kind_value";--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "sale_id" uuid;--> statement-breakpoint
ALTER TABLE "product_sale_prices" ADD CONSTRAINT "product_sale_prices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sale_prices" ADD CONSTRAINT "product_sale_prices_sale_same_tenant" FOREIGN KEY ("sale_id","tenant_id") REFERENCES "public"."product_sales"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sale_prices" ADD CONSTRAINT "product_sale_prices_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sales" ADD CONSTRAINT "product_sales_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sales" ADD CONSTRAINT "product_sales_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_sales" ADD CONSTRAINT "product_sales_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_sale_prices_variant_id_index" ON "product_sale_prices" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "product_sales_product_id_ends_at_index" ON "product_sales" USING btree ("product_id","ends_at");--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_sale_same_tenant" FOREIGN KEY ("sale_id","tenant_id") REFERENCES "public"."product_sales"("id","tenant_id") ON DELETE SET NULL ("sale_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_kind_value" CHECK ("automation_runs"."kind" in ('mhd', 'remnant', 'sale'));
--> statement-breakpoint
ALTER TABLE "product_sales" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "product_sales" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "product_sale_prices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "product_sale_prices" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Befristeter Rabatt (Sprint M19): Rabatte und ihre Preise werden angelegt und höchstens vorzeitig
-- beendet, sonst nicht geändert – sie zählen für den Tiefstpreis der letzten 30 Tage (PAngV § 11)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "product_sales" FROM wawisys_app;
    GRANT UPDATE ("ended_at", "end_reason") ON "product_sales" TO wawisys_app;
    REVOKE UPDATE, DELETE ON "product_sale_prices" FROM wawisys_app;
  END IF;
END $$;
