ALTER TABLE "shipping_labels" ADD COLUMN "tracking_checked_at" timestamp with time zone;--> statement-breakpoint
-- Firmen mit offenen DHL-Sendungen für die Sendungsverfolgung (P1b Schritt 3). Über Tenant-Grenzen
-- für den Worker, deshalb SECURITY DEFINER; gibt nur Kennungen zurück (wie billing_tenants()).
CREATE FUNCTION dhl_tracking_tenants(p_since timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT DISTINCT l.tenant_id FROM shipping_labels l
    WHERE l.provider = 'dhl' AND l.status = 'created' AND NOT l.test
      AND l.delivered_at IS NULL AND l.tracking_number IS NOT NULL AND l.created_at >= p_since
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION dhl_tracking_tenants(timestamptz) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION dhl_tracking_tenants(timestamptz) TO wawisys_app;
  END IF;
END $$;
