-- Balanced ("least load") turn reservation for launch campaigns.
-- Requires webinar-native-schema.sql and webinar-priority-schema.sql (routing_policy,
-- paused_slots). Safe to run again; existing functions are not modified.
--
-- Each slot starts with a baseline load (what that setter already owns when the
-- campaign switches to this function, e.g. 164 for a setter who inherited many
-- contacts) and every new reservation goes to the slot with the lowest
-- baseline + assigned count. A slot that is far behind therefore receives nothing
-- until the others catch up, then rotation continues evenly across all slots with
-- no manual re-enable. Ties go to the slot assigned least recently.
-- Reservation, deduplication and counting share the campaign row lock.
CREATE OR REPLACE FUNCTION public.webinar_native_reserve_balanced(
  p_campaign_id text, p_contact_id text, p_total_setters integer, p_baseline integer[]
) RETURNS SETOF public.webinar_native_jobs
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  v_campaign public.webinar_native_campaigns%ROWTYPE;
  v_job public.webinar_native_jobs%ROWTYPE;
  v_sequence bigint;
  v_blocked integer[];
  v_slot integer;
BEGIN
  IF p_campaign_id IS NULL OR p_campaign_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'
    OR p_contact_id IS NULL OR p_contact_id !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$'
    OR p_total_setters IS NULL OR p_total_setters NOT BETWEEN 1 AND 50
    OR p_baseline IS NULL OR array_ndims(p_baseline) IS DISTINCT FROM 1
    OR array_length(p_baseline, 1) IS DISTINCT FROM p_total_setters
    OR EXISTS (SELECT 1 FROM unnest(p_baseline) AS b(load) WHERE b.load IS NULL OR b.load NOT BETWEEN 0 AND 1000000) THEN
    RAISE EXCEPTION 'Invalid balanced reservation' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.webinar_native_campaigns (campaign_id)
    VALUES (p_campaign_id) ON CONFLICT (campaign_id) DO NOTHING;
  SELECT * INTO v_campaign FROM public.webinar_native_campaigns
    WHERE campaign_id = p_campaign_id FOR UPDATE;
  SELECT * INTO v_job FROM public.webinar_native_jobs
    WHERE campaign_id = p_campaign_id AND contact_id = p_contact_id;
  IF FOUND THEN RETURN NEXT v_job; RETURN; END IF;

  -- Manual pauses (paused_slots) keep working and expire without a cron.
  v_blocked := CASE WHEN coalesce(v_campaign.paused_slots_until > clock_timestamp(), false)
    THEN v_campaign.paused_slots ELSE ARRAY[]::integer[] END;
  SELECT s.slot INTO v_slot
    FROM generate_series(1, p_total_setters) AS s(slot)
    LEFT JOIN (
      SELECT j.slot, count(*) AS assigned, max(j.sequence) AS last_sequence
      FROM public.webinar_native_jobs AS j
      WHERE j.campaign_id = p_campaign_id AND j.slot BETWEEN 1 AND p_total_setters
      GROUP BY j.slot
    ) AS load ON load.slot = s.slot
    WHERE NOT (s.slot = ANY(v_blocked))
    ORDER BY p_baseline[s.slot] + coalesce(load.assigned, 0),
             coalesce(load.last_sequence, 0), s.slot
    LIMIT 1;
  IF v_slot IS NULL THEN
    RAISE EXCEPTION 'No available setters' USING ERRCODE = '22023';
  END IF;

  v_sequence := v_campaign.last_sequence + 1;
  UPDATE public.webinar_native_campaigns SET last_sequence = v_sequence
    WHERE campaign_id = p_campaign_id;
  INSERT INTO public.webinar_native_jobs (campaign_id, contact_id, sequence, total_setters, slot, routing_policy)
    VALUES (p_campaign_id, p_contact_id, v_sequence, p_total_setters, v_slot, 'balanced_least_load')
    RETURNING * INTO v_job;
  RETURN NEXT v_job;
END;
$$;

REVOKE ALL ON FUNCTION public.webinar_native_reserve_balanced(text, text, integer, integer[]) FROM PUBLIC;
