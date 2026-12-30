CREATE TABLE "shop_frames" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"topbar" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"footer" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop_popular" (
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"day" date NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "shop_popular_tenant_id_kind_key_day_pk" PRIMARY KEY("tenant_id","kind","key","day"),
	CONSTRAINT "shop_popular_kind" CHECK ("shop_popular"."kind" in ('search', 'product'))
);
--> statement-breakpoint
ALTER TABLE "shop_frames" ADD CONSTRAINT "shop_frames_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_popular" ADD CONSTRAINT "shop_popular_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_frames" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shop_frames"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());--> statement-breakpoint
ALTER TABLE "shop_popular" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "shop_popular"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
