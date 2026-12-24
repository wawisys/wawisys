CREATE TABLE "customer_group_prices" (
	"tenant_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"price_gross" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_group_prices_group_id_variant_id_pk" PRIMARY KEY("group_id","variant_id"),
	CONSTRAINT "customer_group_prices_price" CHECK ("customer_group_prices"."price_gross" between 0 and 100000000)
);
--> statement-breakpoint
CREATE TABLE "customer_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"percent" integer DEFAULT 0 NOT NULL,
	"show_net" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_groups_id_tenant" UNIQUE("id","tenant_id"),
	CONSTRAINT "customer_groups_name" UNIQUE("tenant_id","name"),
	CONSTRAINT "customer_groups_values" CHECK ("customer_groups"."percent" between 0 and 90 and length("customer_groups"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "customer_group_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_group_same_tenant" FOREIGN KEY ("group_id","tenant_id") REFERENCES "public"."customer_groups"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_group_prices" ADD CONSTRAINT "customer_group_prices_variant_same_tenant" FOREIGN KEY ("variant_id","tenant_id") REFERENCES "public"."variants"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_groups" ADD CONSTRAINT "customer_groups_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_group_prices_tenant_id_variant_id_index" ON "customer_group_prices" USING btree ("tenant_id","variant_id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_group_same_tenant" FOREIGN KEY ("customer_group_id","tenant_id") REFERENCES "public"."customer_groups"("id","tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_tenant_id_customer_group_id_index" ON "customers" USING btree ("tenant_id","customer_group_id");--> statement-breakpoint
ALTER TABLE "customer_groups" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_groups" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint
ALTER TABLE "customer_group_prices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_group_prices" USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
