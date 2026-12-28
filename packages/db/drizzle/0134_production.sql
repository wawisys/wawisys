ALTER TYPE "public"."stock_reason" ADD VALUE 'production';--> statement-breakpoint
CREATE TABLE "productions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"quantity" integer NOT NULL,
	"source_id" uuid,
	"batch_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "productions_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "productions_kind" CHECK ("productions"."kind" in ('assemble', 'disassemble')),
	CONSTRAINT "productions_quantity" CHECK ("productions"."quantity" between 1 and 10000),
	CONSTRAINT "productions_source" CHECK (("productions"."kind" = 'disassemble') = ("productions"."source_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_sign";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "assembled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "production_id" uuid;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_warehouse_same_tenant" FOREIGN KEY ("warehouse_id","tenant_id") REFERENCES "public"."warehouses"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_source_same_tenant" FOREIGN KEY ("source_id","tenant_id") REFERENCES "public"."productions"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productions" ADD CONSTRAINT "productions_batch_same_tenant" FOREIGN KEY ("batch_id","tenant_id") REFERENCES "public"."stock_batches"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "productions_variant_id_created_at_index" ON "productions" USING btree ("variant_id","created_at");--> statement-breakpoint
CREATE INDEX "productions_source_id_index" ON "productions" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "productions_tenant_id_index" ON "productions" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_production_same_tenant" FOREIGN KEY ("production_id","tenant_id") REFERENCES "public"."productions"("id","tenant_id") ON DELETE SET NULL ("production_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_production_id_index" ON "stock_movements" USING btree ("production_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_set_or_assembled" CHECK (not ("products"."is_set" and "products"."assembled"));--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sign" CHECK (("stock_movements"."reason"::text in ('receipt', 'cancellation', 'return') and "stock_movements"."quantity" > 0)
        or ("stock_movements"."reason"::text in ('shrinkage', 'sale') and "stock_movements"."quantity" < 0)
        or ("stock_movements"."reason"::text in ('correction', 'transfer', 'production') and "stock_movements"."quantity" <> 0));--> statement-breakpoint
-- Mandantentrennung (docs/DATENBANK.md)
ALTER TABLE "productions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "productions" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Fertigungen wie das Lagerjournal nur anhängen
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE ON "productions" FROM wawisys_app;
  END IF;
END $$;
