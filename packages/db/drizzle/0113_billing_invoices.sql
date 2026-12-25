CREATE TABLE "billing_invoice_numbers" (
	"year" integer PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "billing_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"year" integer NOT NULL,
	"number" integer NOT NULL,
	"display_number" text NOT NULL,
	"source_key" text NOT NULL,
	"paypal_transaction_id" text NOT NULL,
	"credit_for_id" uuid,
	"issued_at" timestamp with time zone NOT NULL,
	"net_cents" integer NOT NULL,
	"tax_cents" integer NOT NULL,
	"gross_cents" integer NOT NULL,
	"data" jsonb NOT NULL,
	"file_path" text NOT NULL,
	"mailed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_invoices_kind" CHECK ("billing_invoices"."kind" in ('invoice', 'credit')),
	CONSTRAINT "billing_invoices_amounts" CHECK ("billing_invoices"."gross_cents" = "billing_invoices"."net_cents" + "billing_invoices"."tax_cents")
);
--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_credit_for_id_billing_invoices_id_fk" FOREIGN KEY ("credit_for_id") REFERENCES "public"."billing_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_invoices_display_number_index" ON "billing_invoices" USING btree ("display_number");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_invoices_year_number_index" ON "billing_invoices" USING btree ("year","number");--> statement-breakpoint
CREATE UNIQUE INDEX "billing_invoices_source_key_index" ON "billing_invoices" USING btree ("source_key");--> statement-breakpoint
CREATE INDEX "billing_invoices_tenant_id_issued_at_index" ON "billing_invoices" USING btree ("tenant_id","issued_at");--> statement-breakpoint
CREATE INDEX "billing_invoices_paypal_transaction_id_index" ON "billing_invoices" USING btree ("paypal_transaction_id");--> statement-breakpoint
ALTER TABLE "billing_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "billing_invoices"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());--> statement-breakpoint
-- Rechnungen sind unveränderbar (GoBD): die App darf anlegen und lesen, ändern nur den Versandvermerk
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "billing_invoices" FROM wawisys_app;
    GRANT UPDATE ("mailed_at") ON "billing_invoices" TO wawisys_app;
    REVOKE ALL ON "billing_invoice_numbers" FROM wawisys_app;
  END IF;
END $$;
--> statement-breakpoint
-- Nummern WS-<Jahr>-<lfd. Nr.> über alle Firmen (Sprint T3). Die Zeile des Jahres bleibt bis zum
-- Ende der Transaktion gesperrt; rollt die Rechnung zurück, rollt auch die Nummer zurück (lückenlos).
CREATE FUNCTION next_billing_invoice_number(p_year integer) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    INSERT INTO billing_invoice_numbers (year, last) VALUES (p_year, 1)
    ON CONFLICT (year) DO UPDATE SET last = billing_invoice_numbers.last + 1
    RETURNING last
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION next_billing_invoice_number(integer) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION next_billing_invoice_number(integer) TO wawisys_app;
  END IF;
END $$;
