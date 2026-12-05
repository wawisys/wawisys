CREATE TABLE "shop_menus" (
	"tenant_id" uuid NOT NULL,
	"location" text NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_menus_tenant_id_location_pk" PRIMARY KEY("tenant_id","location"),
	CONSTRAINT "shop_menus_location" CHECK ("shop_menus"."location" in ('header', 'footer'))
);
--> statement-breakpoint
ALTER TABLE "shop_menus" ADD CONSTRAINT "shop_menus_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_menus" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shop_menus"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
