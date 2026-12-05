CREATE TABLE "subscription_cancellations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"contract_id" uuid,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"contract" text NOT NULL,
	"kind" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"effective_date" text,
	"applied" boolean DEFAULT false NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_cancellations_kind" CHECK ("subscription_cancellations"."kind" in ('ordinary', 'extraordinary'))
);
--> statement-breakpoint
ALTER TABLE "subscription_cancellations" ADD CONSTRAINT "subscription_cancellations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_cancellations_tenant_id_received_at_index" ON "subscription_cancellations" USING btree ("tenant_id","received_at");--> statement-breakpoint
-- Kündigungsbutton (Sprint S2): RLS wie in 0001_rls.sql; Vertrag löschen behält die Kündigung
ALTER TABLE "subscription_cancellations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "subscription_cancellations"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "subscription_cancellations" ADD CONSTRAINT "subscription_cancellations_contract_same_tenant"
  FOREIGN KEY ("contract_id", "tenant_id") REFERENCES "subscription_contracts" ("id", "tenant_id")
  ON DELETE SET NULL ("contract_id");
