-- Hintergrund-Jobs (Sprint B4): RLS und Abholen über Tenant-Grenzen.
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "jobs"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

-- Nächsten Job holen (Worker, ohne Tenant-Kontext): ältester „queued“ oder ein „running“, dessen
-- Sperre älter als 15 Minuten ist (Prozess abgestürzt). SKIP LOCKED: Mehrere Worker greifen nie
-- denselben Job. Nach 3 Versuchen wird ein Job als „failed“ markiert statt endlos wiederholt.
CREATE FUNCTION claim_job(p_types text[])
  RETURNS TABLE (id uuid, tenant_id uuid, type text, payload jsonb, attempts integer, created_by text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
BEGIN
  UPDATE jobs SET status = 'failed', error = 'Abgebrochen nach 3 Versuchen', finished_at = now()
    WHERE jobs.status = 'running' AND jobs.locked_at < now() - interval '15 minutes' AND jobs.attempts >= 3;

  RETURN QUERY
  UPDATE jobs j SET status = 'running', locked_at = now(), attempts = j.attempts + 1
  WHERE j.id = (
    SELECT c.id FROM jobs c
    WHERE c.type = ANY (p_types)
      AND (c.status = 'queued'
        OR (c.status = 'running' AND c.locked_at < now() - interval '15 minutes'))
    ORDER BY c.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING j.id, j.tenant_id, j.type, j.payload, j.attempts, j.created_by;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION claim_job(text[]) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION claim_job(text[]) TO wawisys_app;
  END IF;
END $$;
