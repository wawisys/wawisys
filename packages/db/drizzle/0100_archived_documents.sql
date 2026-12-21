CREATE TABLE "archived_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"source" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"number" text NOT NULL,
	"date" date NOT NULL,
	"status" text,
	"order_ref" text,
	"customer_ref" text,
	"customer_id" uuid,
	"email" text,
	"name" text DEFAULT '' NOT NULL,
	"billing_address" jsonb,
	"shipping_address" jsonb,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"total_gross" integer NOT NULL,
	"total_net" integer,
	"total_tax" integer,
	"file_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "archived_documents_source" CHECK ("archived_documents"."source" in ('weclapp', 'plenty')),
	CONSTRAINT "archived_documents_kind" CHECK ("archived_documents"."kind" in ('order', 'invoice', 'credit_note')),
	CONSTRAINT "archived_documents_email_lowercase" CHECK ("archived_documents"."email" is null or "archived_documents"."email" = lower("archived_documents"."email"))
);
--> statement-breakpoint
ALTER TABLE "archived_documents" ADD CONSTRAINT "archived_documents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archived_documents" ADD CONSTRAINT "archived_documents_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "archived_documents_tenant_id_source_kind_external_id_index" ON "archived_documents" USING btree ("tenant_id","source","kind","external_id");--> statement-breakpoint
CREATE INDEX "archived_documents_tenant_id_date_index" ON "archived_documents" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "archived_documents_tenant_id_customer_id_index" ON "archived_documents" USING btree ("tenant_id","customer_id");--> statement-breakpoint
-- Archiv (Phase I): RLS wie in 0001_rls.sql
ALTER TABLE "archived_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "archived_documents"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
