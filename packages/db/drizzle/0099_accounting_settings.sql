CREATE TABLE "accounting_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"consultant_number" integer NOT NULL,
	"client_number" integer NOT NULL,
	"chart" text DEFAULT 'SKR03' NOT NULL,
	"account_length" integer DEFAULT 4 NOT NULL,
	"fiscal_year_start" integer DEFAULT 1 NOT NULL,
	"debtor_mode" text DEFAULT 'collective' NOT NULL,
	"collective_debtor" integer DEFAULT 10000 NOT NULL,
	"revenue_accounts" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounting_settings_chart" CHECK ("accounting_settings"."chart" in ('SKR03', 'SKR04')),
	CONSTRAINT "accounting_settings_debtor_mode" CHECK ("accounting_settings"."debtor_mode" in ('collective', 'customer')),
	CONSTRAINT "accounting_settings_numbers" CHECK ("accounting_settings"."consultant_number" between 1001 and 9999999 and "accounting_settings"."client_number" between 1 and 99999 and "accounting_settings"."account_length" between 4 and 8 and "accounting_settings"."fiscal_year_start" between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Buchhaltung (Sprint H2): RLS wie in 0001_rls.sql
ALTER TABLE "accounting_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "accounting_settings"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
