CREATE TYPE "public"."interval_unit" AS ENUM('day', 'week', 'month', 'year');--> statement-breakpoint
CREATE TYPE "public"."plan_shipping" AS ENUM('normal', 'first_only', 'free');--> statement-breakpoint
CREATE TYPE "public"."subscription_cycle_status" AS ENUM('scheduled', 'skipped', 'paid', 'failed');--> statement-breakpoint
CREATE TYPE "public"."subscription_payment_mode" AS ENUM('charge', 'invoice');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('active', 'paused', 'cancelled', 'ended', 'failed');--> statement-breakpoint
CREATE TABLE "selling_plan_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"selling_plan_id" uuid NOT NULL,
	"product_id" uuid,
	"variant_id" uuid,
	"category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "selling_plan_assignments_one_target" CHECK (num_nonnulls("selling_plan_assignments"."product_id", "selling_plan_assignments"."variant_id", "selling_plan_assignments"."category_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "selling_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"interval_unit" interval_unit NOT NULL,
	"interval_count" integer NOT NULL,
	"discount" jsonb DEFAULT '{"type":"none"}'::jsonb NOT NULL,
	"discount_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"min_deliveries" integer,
	"max_deliveries" integer,
	"setup_fee" integer DEFAULT 0 NOT NULL,
	"min_order_value" integer,
	"shipping" "plan_shipping" DEFAULT 'normal' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "selling_plans_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "selling_plans_values" CHECK ("selling_plans"."interval_count" between 1 and 365
        and ("selling_plans"."min_deliveries" is null or "selling_plans"."min_deliveries" >= 1)
        and ("selling_plans"."max_deliveries" is null or "selling_plans"."max_deliveries" >= 1)
        and "selling_plans"."setup_fee" >= 0
        and ("selling_plans"."min_order_value" is null or "selling_plans"."min_order_value" >= 0))
);
--> statement-breakpoint
CREATE TABLE "subscription_contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"customer_id" uuid,
	"email" text NOT NULL,
	"status" "subscription_status" DEFAULT 'active' NOT NULL,
	"selling_plan_id" uuid,
	"terms" jsonb NOT NULL,
	"payment_mode" "subscription_payment_mode" NOT NULL,
	"mollie_customer_id" text,
	"mollie_mandate_id" text,
	"shipping_address" jsonb NOT NULL,
	"billing_address" jsonb NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"next_at" timestamp with time zone,
	"deliveries" integer DEFAULT 0 NOT NULL,
	"paused_until" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"ends_after_delivery" integer,
	"cancel_reason" text,
	"portal_token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_contracts_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "subscription_contracts_values" CHECK ("subscription_contracts"."number" >= 1 and "subscription_contracts"."deliveries" >= 0
        and ("subscription_contracts"."ends_after_delivery" is null or "subscription_contracts"."ends_after_delivery" >= 0))
);
--> statement-breakpoint
CREATE TABLE "subscription_cycles" (
	"tenant_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"cycle" integer NOT NULL,
	"status" "subscription_cycle_status" DEFAULT 'scheduled' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"order_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_cycles_contract_id_cycle_pk" PRIMARY KEY("contract_id","cycle"),
	CONSTRAINT "subscription_cycles_values" CHECK ("subscription_cycles"."cycle" >= 1 and "subscription_cycles"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subscription_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor" text NOT NULL,
	"user_id" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_events_actor" CHECK ("subscription_events"."actor" in ('merchant', 'customer', 'system'))
);
--> statement-breakpoint
CREATE TABLE "subscription_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"variant_id" uuid,
	"sku" text NOT NULL,
	"title" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"quantity" integer NOT NULL,
	"base_price" integer,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "subscription_lines_values" CHECK ("subscription_lines"."quantity" between 1 and 999 and ("subscription_lines"."base_price" is null or "subscription_lines"."base_price" >= 0))
);
--> statement-breakpoint
CREATE TABLE "subscription_settings" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"invoice_mode" boolean DEFAULT false NOT NULL,
	"customer_actions" jsonb DEFAULT '["pause","skip","reschedule","changeInterval","changeQuantity","changeAddress"]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipping_zones" DROP CONSTRAINT "shipping_zones_price";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "subscription_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_zones" ADD COLUMN "subscription_price" integer;--> statement-breakpoint
ALTER TABLE "selling_plan_assignments" ADD CONSTRAINT "selling_plan_assignments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selling_plan_assignments" ADD CONSTRAINT "selling_plan_assignments_plan_same_tenant" FOREIGN KEY ("selling_plan_id","tenant_id") REFERENCES "public"."selling_plans"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selling_plan_assignments" ADD CONSTRAINT "selling_plan_assignments_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selling_plan_assignments" ADD CONSTRAINT "selling_plan_assignments_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selling_plan_assignments" ADD CONSTRAINT "selling_plan_assignments_category_same_tenant" FOREIGN KEY ("category_id","tenant_id") REFERENCES "public"."categories"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "selling_plans" ADD CONSTRAINT "selling_plans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD CONSTRAINT "subscription_contracts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD CONSTRAINT "subscription_contracts_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD CONSTRAINT "subscription_contracts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD CONSTRAINT "subscription_cycles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD CONSTRAINT "subscription_cycles_contract_same_tenant" FOREIGN KEY ("contract_id","tenant_id") REFERENCES "public"."subscription_contracts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_cycles" ADD CONSTRAINT "subscription_cycles_order_same_tenant" FOREIGN KEY ("order_id","tenant_id") REFERENCES "public"."orders"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_events" ADD CONSTRAINT "subscription_events_contract_same_tenant" FOREIGN KEY ("contract_id","tenant_id") REFERENCES "public"."subscription_contracts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_lines" ADD CONSTRAINT "subscription_lines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_lines" ADD CONSTRAINT "subscription_lines_contract_same_tenant" FOREIGN KEY ("contract_id","tenant_id") REFERENCES "public"."subscription_contracts"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "selling_plan_assignments_selling_plan_id_product_id_index" ON "selling_plan_assignments" USING btree ("selling_plan_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "selling_plan_assignments_selling_plan_id_variant_id_index" ON "selling_plan_assignments" USING btree ("selling_plan_id","variant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "selling_plan_assignments_selling_plan_id_category_id_index" ON "selling_plan_assignments" USING btree ("selling_plan_id","category_id");--> statement-breakpoint
CREATE INDEX "selling_plan_assignments_tenant_id_index" ON "selling_plan_assignments" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "selling_plans_tenant_id_index" ON "selling_plans" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_contracts_tenant_id_number_index" ON "subscription_contracts" USING btree ("tenant_id","number");--> statement-breakpoint
CREATE INDEX "subscription_contracts_tenant_id_status_index" ON "subscription_contracts" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "subscription_contracts_next_at_index" ON "subscription_contracts" USING btree ("next_at");--> statement-breakpoint
CREATE INDEX "subscription_contracts_mollie_mandate_id_index" ON "subscription_contracts" USING btree ("mollie_mandate_id");--> statement-breakpoint
CREATE INDEX "subscription_cycles_status_due_at_index" ON "subscription_cycles" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "subscription_events_contract_id_created_at_index" ON "subscription_events" USING btree ("contract_id","created_at");--> statement-breakpoint
CREATE INDEX "subscription_lines_contract_id_index" ON "subscription_lines" USING btree ("contract_id");--> statement-breakpoint
ALTER TABLE "shipping_zones" ADD CONSTRAINT "shipping_zones_price" CHECK ("shipping_zones"."price" >= 0 and ("shipping_zones"."free_from" is null or "shipping_zones"."free_from" >= 0) and ("shipping_zones"."subscription_price" is null or "shipping_zones"."subscription_price" >= 0));