CREATE TABLE "shipping_accounts" (
	"tenant_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"public_key" text NOT NULL,
	"secret_encrypted" text NOT NULL,
	"key_hint" text NOT NULL,
	"sender_address_id" text,
	"sender_label" text,
	"label_format" text DEFAULT 'a4' NOT NULL,
	"packaging_weight" integer DEFAULT 0 NOT NULL,
	"default_weight" integer DEFAULT 500 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_accounts_tenant_id_provider_pk" PRIMARY KEY("tenant_id","provider"),
	CONSTRAINT "shipping_accounts_provider" CHECK ("shipping_accounts"."provider" in ('sendcloud')),
	CONSTRAINT "shipping_accounts_format" CHECK ("shipping_accounts"."label_format" in ('a4', 'a6')),
	CONSTRAINT "shipping_accounts_weights" CHECK ("shipping_accounts"."packaging_weight" between 0 and 100000 and "shipping_accounts"."default_weight" between 1 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "variants" ADD COLUMN "weight" integer;--> statement-breakpoint
ALTER TABLE "shipping_zones" ADD COLUMN "shipping_option_code" text;--> statement-breakpoint
ALTER TABLE "shipping_zones" ADD COLUMN "shipping_option_name" text;--> statement-breakpoint
ALTER TABLE "shipping_accounts" ADD CONSTRAINT "shipping_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variants" ADD CONSTRAINT "variants_weight" CHECK ("variants"."weight" is null or "variants"."weight" between 0 and 1000000);--> statement-breakpoint

-- Versandetiketten (Sprint P1): Zugang je Firma, nur innerhalb der eigenen Firma sichtbar.
ALTER TABLE "shipping_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shipping_accounts"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
