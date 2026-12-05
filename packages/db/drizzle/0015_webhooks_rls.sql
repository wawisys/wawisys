-- Webhooks (Sprint B6): RLS und verzögerte Jobs.
ALTER TABLE "webhook_endpoints" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "webhook_endpoints"
  USING ("tenant_id" = app_tenant_id()) WITH CHECK ("tenant_id" = app_tenant_id());
--> statement-breakpoint

-- claim_job wie in 0011, zusätzlich nur Jobs, deren run_after erreicht ist
CREATE OR REPLACE FUNCTION claim_job(p_types text[])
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
      AND ((c.status = 'queued' AND c.run_after <= now())
        OR (c.status = 'running' AND c.locked_at < now() - interval '15 minutes'))
    ORDER BY c.run_after, c.created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  RETURNING j.id, j.tenant_id, j.type, j.payload, j.attempts, j.created_by;
END $$;
--> statement-breakpoint
CREATE INDEX "jobs_queued_run_after" ON "jobs" ("run_after") WHERE "status" = 'queued';
