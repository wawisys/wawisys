DROP INDEX "domains_hostname_index";--> statement-breakpoint
CREATE UNIQUE INDEX "domains_verified_hostname_key" ON "domains" USING btree ("hostname") WHERE "domains"."verified_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "domains_tenant_hostname_key" ON "domains" USING btree ("tenant_id","hostname");--> statement-breakpoint

-- Ob eine Domain schon nachgewiesen einem Shop gehört (über Tenant-Grenzen, deshalb SECURITY
-- DEFINER; verrät nur ja/nein). Unbestätigte Einträge anderer Firmen zählen nicht mehr.
CREATE FUNCTION domain_hostname_taken(p_hostname text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (SELECT 1 FROM domains WHERE hostname = lower(p_hostname) AND verified_at IS NOT NULL)
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION domain_hostname_taken(text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION domain_hostname_taken(text) TO wawisys_app;
  END IF;
END $$;
