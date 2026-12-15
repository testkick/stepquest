-- Migration: Claim Anonymous Data Function
-- Purpose: Link anonymous scan_history and mission data to a user when they sign in
-- Date: 2026-01-16
-- Description: This function allows users to claim all data associated with their
--              anonymous device_id when they authenticate for the first time.

-- ============================================================================
-- FUNCTION: claim_anonymous_data
-- ============================================================================
-- This function is called after a user signs in for the first time.
-- It finds all scan_history entries and missions associated with the user's
-- device_id and updates them to be owned by the authenticated user.
--
-- Parameters:
--   p_user_id: The authenticated user's UUID from auth.users
--   p_device_id: The anonymous device UUID from local storage
--
-- Returns:
--   JSON object with counts of claimed records:
--   {
--     "scans_claimed": <number>,
--     "missions_claimed": <number>,
--     "success": true
--   }
-- ============================================================================

CREATE OR REPLACE FUNCTION claim_anonymous_data(
  p_user_id UUID,
  p_device_id TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER -- Run with elevated privileges to update any user's data
AS $$
DECLARE
  v_scans_claimed INTEGER := 0;
  v_missions_claimed INTEGER := 0;
BEGIN
  -- Validate inputs
  IF p_user_id IS NULL OR p_device_id IS NULL THEN
    RAISE EXCEPTION 'Both user_id and device_id are required';
  END IF;

  -- ============================================================================
  -- CLAIM SCAN HISTORY
  -- ============================================================================
  -- Update all scan_history entries that:
  -- 1. Have the matching device_id
  -- 2. Have no user_id (are anonymous)
  -- 3. Were created before this claim attempt (prevent race conditions)

  UPDATE scan_history
  SET
    user_id = p_user_id,
    created_at = COALESCE(created_at, NOW()) -- Ensure created_at is set
  WHERE
    device_id = p_device_id
    AND user_id IS NULL -- Only claim anonymous scans
    AND created_at < NOW(); -- Prevent race conditions

  -- Get number of rows updated
  GET DIAGNOSTICS v_scans_claimed = ROW_COUNT;

  -- ============================================================================
  -- CLAIM MISSIONS
  -- ============================================================================
  -- Update all missions that:
  -- 1. Have the matching device_id
  -- 2. Are not already owned by this user
  -- 3. Were created before this claim attempt

  UPDATE missions
  SET
    user_id = p_user_id,
    created_at = COALESCE(created_at, NOW()) -- Ensure created_at is set
  WHERE
    device_id = p_device_id
    AND user_id != p_user_id -- Don't update missions already owned by this user
    AND created_at < NOW(); -- Prevent race conditions

  -- Get number of rows updated
  GET DIAGNOSTICS v_missions_claimed = ROW_COUNT;

  -- ============================================================================
  -- AUDIT LOG (Optional - uncomment if you want detailed logging)
  -- ============================================================================
  -- INSERT INTO data_claim_audit (
  --   user_id,
  --   device_id,
  --   scans_claimed,
  --   missions_claimed,
  --   claimed_at
  -- ) VALUES (
  --   p_user_id,
  --   p_device_id,
  --   v_scans_claimed,
  --   v_missions_claimed,
  --   NOW()
  -- );

  -- Return summary
  RETURN json_build_object(
    'success', true,
    'scans_claimed', v_scans_claimed,
    'missions_claimed', v_missions_claimed,
    'device_id', p_device_id,
    'user_id', p_user_id
  );

EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return failure
    RAISE WARNING 'Error claiming anonymous data: %', SQLERRM;
    RETURN json_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================
-- Allow authenticated users to call this function
GRANT EXECUTE ON FUNCTION claim_anonymous_data(UUID, TEXT) TO authenticated;

-- ============================================================================
-- COMMENTS
-- ============================================================================
COMMENT ON FUNCTION claim_anonymous_data IS
  'Links anonymous scan_history and mission data to an authenticated user when they sign in for the first time. ' ||
  'This function is security definer and runs with elevated privileges to update records across users.';

-- ============================================================================
-- USAGE EXAMPLE
-- ============================================================================
-- To claim anonymous data after a user signs in:
--
-- SELECT claim_anonymous_data(
--   '705ee790-929d-4cb4-9430-66061bb83eae'::uuid,  -- user_id from auth.users
--   '869f98fc-b194-42ad-a29a-c8bf7cac8c41'         -- device_id from AsyncStorage
-- );
--
-- Expected result:
-- {
--   "success": true,
--   "scans_claimed": 15,
--   "missions_claimed": 3,
--   "device_id": "869f98fc-b194-42ad-a29a-c8bf7cac8c41",
--   "user_id": "705ee790-929d-4cb4-9430-66061bb83eae"
-- }
