-- ============================================================================
-- IDFA Backfill Support Migration
-- ============================================================================
-- 1. Add idfa column to health_metrics table
-- 2. Create backfill_idfa RPC function for batch IDFA population
-- ============================================================================

-- Step 1: Add idfa column to health_metrics
ALTER TABLE public.health_metrics
ADD COLUMN IF NOT EXISTS idfa TEXT;

COMMENT ON COLUMN public.health_metrics.idfa IS
  'Apple Identifier for Advertisers — populated retroactively when ATT consent is granted';

-- Step 2: Create the backfill_idfa RPC function
-- Called from the client when a user authorizes IDFA tracking.
-- Updates all records matching the device_id that have a NULL or empty idfa.
CREATE OR REPLACE FUNCTION public.backfill_idfa(
  p_device_id TEXT,
  p_idfa TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_missions_updated INTEGER;
  v_scans_updated INTEGER;
  v_health_updated INTEGER;
BEGIN
  -- Guard: both parameters required
  IF p_device_id IS NULL OR p_idfa IS NULL OR p_idfa = '' THEN
    RETURN json_build_object(
      'success', false,
      'error', 'device_id and idfa are required',
      'missions_updated', 0,
      'scans_updated', 0,
      'health_updated', 0
    );
  END IF;

  -- Backfill missions
  UPDATE public.missions
  SET idfa = p_idfa
  WHERE device_id = p_device_id
    AND (idfa IS NULL OR idfa = '');
  GET DIAGNOSTICS v_missions_updated = ROW_COUNT;

  -- Backfill scan_history
  UPDATE public.scan_history
  SET idfa = p_idfa
  WHERE device_id = p_device_id
    AND (idfa IS NULL OR idfa = '');
  GET DIAGNOSTICS v_scans_updated = ROW_COUNT;

  -- Backfill health_metrics
  UPDATE public.health_metrics
  SET idfa = p_idfa
  WHERE device_id = p_device_id
    AND (idfa IS NULL OR idfa = '');
  GET DIAGNOSTICS v_health_updated = ROW_COUNT;

  RETURN json_build_object(
    'success', true,
    'missions_updated', v_missions_updated,
    'scans_updated', v_scans_updated,
    'health_updated', v_health_updated,
    'device_id', p_device_id
  );
END;
$$;

-- Grant execute to authenticated and anon roles so both guests and
-- logged-in users can trigger the backfill from the client.
GRANT EXECUTE ON FUNCTION public.backfill_idfa(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_idfa(TEXT, TEXT) TO anon;
