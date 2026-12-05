CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"plan" text NOT NULL,
	"billing" text NOT NULL,
	"net_cents" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paypal_id" text,
	"paid_until" timestamp with time zone,
	"payment_failed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone,
	CONSTRAINT "subscriptions_plan" CHECK ("subscriptions"."plan" in ('start', 'shop', 'team')),
	CONSTRAINT "subscriptions_billing" CHECK ("subscriptions"."billing" in ('monthly', 'yearly')),
	CONSTRAINT "subscriptions_status" CHECK ("subscriptions"."status" in ('pending', 'active', 'suspended', 'cancelled', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_paypal_id_index" ON "subscriptions" USING btree ("paypal_id");--> statement-breakpoint
CREATE INDEX "subscriptions_tenant_id_created_at_index" ON "subscriptions" USING btree ("tenant_id","created_at");--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_plan" CHECK ("tenants"."plan" in ('free', 'internal'));