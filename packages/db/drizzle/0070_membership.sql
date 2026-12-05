ALTER TABLE "products" ADD COLUMN "delivery" text DEFAULT 'ship' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "member" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "ships" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "selling_plans" ADD COLUMN "membership" jsonb;--> statement-breakpoint
ALTER TABLE "subscription_contracts" ADD COLUMN "access_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_delivery" CHECK ("products"."delivery" in ('ship', 'none'));--> statement-breakpoint
-- Mitgliedschaften (S8): Der Planer läuft auch für Firmen mit Kunden, die als Mitglied gemeldet
-- sind – sonst bliebe das Merkmal nach dem Ende der bezahlten Zeit stehen (kein Termin mehr fällig)
CREATE OR REPLACE FUNCTION subscription_due_tenants(p_now timestamptz, p_until timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT c.tenant_id FROM subscription_contracts c
    WHERE (c.status IN ('active', 'cancelled') AND c.next_at <= p_until)
       OR (c.status = 'cancelled' AND c.next_at IS NULL)
       OR (c.status = 'paused' AND c.paused_until IS NOT NULL
           AND (c.paused_until <= p_now OR c.next_at <= p_until))
    UNION
    SELECT DISTINCT y.tenant_id FROM subscription_cycles y WHERE y.status = 'scheduled'
    UNION
    SELECT DISTINCT m.tenant_id FROM customers m WHERE m.member
  $$;
