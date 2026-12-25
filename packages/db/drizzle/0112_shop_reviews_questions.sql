CREATE TABLE "product_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'unconfirmed' NOT NULL,
	"answer" text,
	"answered_at" timestamp with time zone,
	"flag" text,
	"confirm_token_hash" text,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_questions_status" CHECK ("product_questions"."status" in ('unconfirmed', 'open', 'answered', 'hidden'))
);
--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "product_questions" ADD CONSTRAINT "product_questions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_questions" ADD CONSTRAINT "product_questions_product_same_tenant" FOREIGN KEY ("product_id","tenant_id") REFERENCES "public"."products"("id","tenant_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_questions_product_id_status_answered_at_index" ON "product_questions" USING btree ("product_id","status","answered_at");--> statement-breakpoint
CREATE INDEX "product_questions_tenant_id_status_created_at_index" ON "product_questions" USING btree ("tenant_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "product_questions_confirm_token_hash_index" ON "product_questions" USING btree ("confirm_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_one_shop_per_email" ON "reviews" USING btree ("tenant_id","email") WHERE "reviews"."product_id" is null and "reviews"."status" <> 'unconfirmed';--> statement-breakpoint
ALTER TABLE "product_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON "product_questions"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
