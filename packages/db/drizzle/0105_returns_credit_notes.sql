ALTER TYPE "public"."stock_reason" ADD VALUE 'return';--> statement-breakpoint
CREATE TABLE "order_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"return_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"restock" boolean NOT NULL,
	"amount" integer NOT NULL,
	CONSTRAINT "order_return_items_values" CHECK ("order_return_items"."quantity" > 0 and "order_return_items"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"items_amount" integer NOT NULL,
	"shipping_amount" integer DEFAULT 0 NOT NULL,
	"refund_status" text DEFAULT 'open' NOT NULL,
	"refund_ref" text,
	"refunded_at" timestamp with time zone,
	"refunded_by" text,
	"credit_note_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_returns_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "order_returns_values" CHECK ("order_returns"."reason" in ('withdrawal', 'defective', 'wrong_item', 'other')
        and "order_returns"."refund_status" in ('open', 'refunded', 'manual', 'credited', 'none')
        and "order_returns"."items_amount" >= 0 and "order_returns"."shipping_amount" >= 0 and length("order_returns"."note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_sign";--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_id_tenant" UNIQUE("id","tenant_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_id_tenant" UNIQUE("id","tenant_id");--> statement-breakpoint
DROP INDEX "invoices_tenant_id_test_number_index";--> statement-breakpoint
DROP INDEX "invoices_order_id_index";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "credited" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "kind" text DEFAULT 'invoice' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "corrects_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "order_return_items" ADD CONSTRAINT "order_return_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_return_items" ADD CONSTRAINT "order_return_items_return_same_tenant" FOREIGN KEY ("return_id","tenant_id") REFERENCES "public"."order_returns"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_return_items" ADD CONSTRAINT "order_return_items_item_same_tenant" FOREIGN KEY ("order_item_id","tenant_id") REFERENCES "public"."order_items"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_refunded_by_user_id_fk" FOREIGN KEY ("refunded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_order_same_tenant" FOREIGN KEY ("order_id","tenant_id") REFERENCES "public"."orders"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_returns" ADD CONSTRAINT "order_returns_credit_note_same_tenant" FOREIGN KEY ("credit_note_id","tenant_id") REFERENCES "public"."invoices"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_return_items_return_id_index" ON "order_return_items" USING btree ("return_id");--> statement-breakpoint
CREATE INDEX "order_return_items_order_item_id_index" ON "order_return_items" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "order_returns_order_id_index" ON "order_returns" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_corrects_same_tenant" FOREIGN KEY ("corrects_invoice_id","tenant_id") REFERENCES "public"."invoices"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_number" ON "invoices" USING btree ("tenant_id","kind","test","number");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_one_per_order" ON "invoices" USING btree ("order_id") WHERE "invoices"."kind" = 'invoice';--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_sign" CHECK (("stock_movements"."reason"::text in ('receipt', 'cancellation', 'return') and "stock_movements"."quantity" > 0)
        or ("stock_movements"."reason"::text in ('shrinkage', 'sale') and "stock_movements"."quantity" < 0)
        or ("stock_movements"."reason"::text in ('correction', 'transfer') and "stock_movements"."quantity" <> 0));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_credited" CHECK ("orders"."credited" between 0 and "orders"."total");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_kind" CHECK (("invoices"."kind" = 'invoice' and "invoices"."corrects_invoice_id" is null)
        or ("invoices"."kind" = 'credit_note' and "invoices"."corrects_invoice_id" is not null));--> statement-breakpoint
-- Rücksendungen (Sprint C8): RLS wie in 0001_rls.sql
ALTER TABLE "order_returns" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "order_returns" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "order_return_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "order_return_items" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
-- Grundlage der Buchhaltung: anlegen und den Stand der Erstattung fortschreiben, nie löschen.
-- Positionen einer Rücksendung ändern sich nicht.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE DELETE ON "order_returns" FROM wawisys_app;
    REVOKE UPDATE, DELETE ON "order_return_items" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Mahnwesen (O2): Bestellungen, die eine Gutschrift ganz ausgleicht, sind nicht mehr offen
CREATE OR REPLACE FUNCTION dunning_tenants(p_now timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT s.tenant_id FROM invoice_settings s
    JOIN orders o ON o.tenant_id = s.tenant_id
    WHERE s.auto_dunning
      AND o.payment_provider = 'invoice'
      AND o.paid_at IS NULL
      AND o.status = 'shipped'
      AND o.credited < o.total
      AND o.dunning_level < s.levels
      AND o.payment_due_at <= p_now - make_interval(days => s.first_days)
    EXCEPT
    SELECT b.tenant_id FROM tenant_blocks b
  $$;
