CREATE TABLE "stock_bins" (
	"variant_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"bin" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_bins_variant_id_warehouse_id_pk" PRIMARY KEY("variant_id","warehouse_id"),
	CONSTRAINT "stock_bins_bin" CHECK (char_length("stock_bins"."bin") between 1 and 40)
);
--> statement-breakpoint
ALTER TABLE "stock_bins" ADD CONSTRAINT "stock_bins_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_bins" ADD CONSTRAINT "stock_bins_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_bins" ADD CONSTRAINT "stock_bins_warehouse_same_tenant" FOREIGN KEY ("warehouse_id","tenant_id") REFERENCES "public"."warehouses"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_bins_warehouse_id_bin_index" ON "stock_bins" USING btree ("warehouse_id","bin");--> statement-breakpoint
ALTER TABLE "stock_bins" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stock_bins" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
