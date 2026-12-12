-- Betreiber: Firma als „intern“ führen (kostenlos, ohne Abo) oder zurück auf „free“.
-- Wie die übrigen Betreiber-Aktionen (0093) nur über diese Definer-Funktion, mit Protokoll.
CREATE FUNCTION operator_set_tenant_plan(p_actor text, p_tenant uuid, p_plan text, p_reason text)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
  DECLARE v_name text; v_old text;
  BEGIN
    IF NOT operator_actor_ok(p_actor) THEN RETURN 'actor'; END IF;
    IF p_plan NOT IN ('free', 'internal') THEN RETURN 'not_found'; END IF;
    SELECT name, plan INTO v_name, v_old FROM tenants WHERE id = p_tenant FOR UPDATE;
    IF v_name IS NULL THEN RETURN 'not_found'; END IF;
    IF v_old = p_plan THEN RETURN 'unchanged'; END IF;
    -- Ein laufendes Abo würde sonst weiter bei PayPal abbuchen, obwohl die Firma nichts zahlt
    IF p_plan = 'internal' AND EXISTS (SELECT 1 FROM subscriptions s
         WHERE s.tenant_id = p_tenant AND s.status IN ('active', 'suspended')) THEN
      RETURN 'subscription';
    END IF;
    UPDATE tenants SET plan = p_plan, updated_at = now() WHERE id = p_tenant;
    INSERT INTO operator_log (actor_id, action, tenant_id, reason, detail)
      VALUES (p_actor, 'tenant_plan', p_tenant, p_reason,
              jsonb_build_object('name', v_name, 'from', v_old, 'to', p_plan));
    RETURN NULL;
  END
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION operator_set_tenant_plan(text, uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'wawisys_app') THEN
    GRANT EXECUTE ON FUNCTION operator_set_tenant_plan(text, uuid, text, text) TO wawisys_app;
  END IF;
END $$;
