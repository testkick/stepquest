/**
 * Data Reconciliation Service
 * "Claiming" system that links anonymous cloud data to authenticated user accounts
 * Called automatically after sign-in/sign-up to preserve guest progress
 */

import { db } from '@/lib/db';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';

// ============================================
// TYPES
// ============================================

export interface ClaimResult {
  success: boolean;
  missionsClaimed: number;
  scansClaimed: number;
  error?: string;
}

export interface ClaimProgress {
  stage: 'claiming_missions' | 'claiming_scans' | 'updating_profile' | 'complete';
  current: number;
  total: number;
  message: string;
}

// ============================================
// DATA CLAIMING LOGIC
// ============================================

/**
 * Claim all anonymous data for the current device
 * This is called automatically after sign-in/sign-up
 * Links all anonymous missions and scans to the authenticated user
 *
 * @param userId Authenticated user ID
 * @param onProgress Optional callback for progress updates (for premium UI)
 * @returns ClaimResult with counts of claimed records
 */
export const claimAnonymousData = async (
  userId: string,
  onProgress?: (progress: ClaimProgress) => void
): Promise<ClaimResult> => {
  try {
    // Get the device ID (anonymous UUID)
    const deviceId = await getAnonymousDeviceId();

    console.log(`🔗 Starting data claiming process for device: ${deviceId}`);

    // Stage 1: Claim anonymous missions
    onProgress?.({
      stage: 'claiming_missions',
      current: 0,
      total: 1,
      message: 'Claiming your quest history...',
    });

    // Call the Supabase function to claim data
    const { data, error } = await db.rpc('claim_anonymous_data', {
      p_user_id: userId,
      p_device_id: deviceId,
    });

    if (error) {
      console.error('❌ Error claiming anonymous data:', error);
      return {
        success: false,
        missionsClaimed: 0,
        scansClaimed: 0,
        error: error.message,
      };
    }

    const result = data as { missions_claimed: number; scans_claimed: number; success: boolean };

    onProgress?.({
      stage: 'claiming_missions',
      current: 1,
      total: 1,
      message: `Claimed ${result.missions_claimed} quests`,
    });

    // Stage 2: Update progress for scans
    onProgress?.({
      stage: 'claiming_scans',
      current: 1,
      total: 1,
      message: `Claimed ${result.scans_claimed} scan events`,
    });

    // Stage 3: Mark as complete
    onProgress?.({
      stage: 'complete',
      current: 1,
      total: 1,
      message: 'Your adventures are now officially yours!',
    });

    console.log(
      `✅ Data claiming complete: ${result.missions_claimed} missions, ${result.scans_claimed} scans`
    );

    return {
      success: true,
      missionsClaimed: result.missions_claimed,
      scansClaimed: result.scans_claimed,
    };
  } catch (error) {
    console.error('❌ Critical error during data claiming:', error);
    return {
      success: false,
      missionsClaimed: 0,
      scansClaimed: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};

/**
 * Check if there's anonymous cloud data waiting to be claimed
 * Useful for showing UI hints to encourage sign-in
 *
 * @returns Count of anonymous records for this device
 */
export const checkAnonymousDataExists = async (): Promise<{
  hasMissions: boolean;
  hasScans: boolean;
  missionCount: number;
  scanCount: number;
}> => {
  try {
    const deviceId = await getAnonymousDeviceId();

    // Query missions
    const { count: missionCount } = await db
      .from('missions')
      .select('*', { count: 'exact', head: true })
      .eq('device_id', deviceId)
      .is('user_id', null);

    // Query scans
    const { count: scanCount } = await db
      .from('scan_history')
      .select('*', { count: 'exact', head: true })
      .eq('device_id', deviceId)
      .is('user_id', null);

    return {
      hasMissions: (missionCount ?? 0) > 0,
      hasScans: (scanCount ?? 0) > 0,
      missionCount: missionCount ?? 0,
      scanCount: scanCount ?? 0,
    };
  } catch (error) {
    console.error('Error checking anonymous data:', error);
    return {
      hasMissions: false,
      hasScans: false,
      missionCount: 0,
      scanCount: 0,
    };
  }
};

/**
 * Get a preview of anonymous missions (for UI display)
 * Shows the user what they've accomplished before signing in
 *
 * @param limit Maximum number of missions to return (default: 5)
 * @returns Array of anonymous mission titles
 */
export const getAnonymousMissionPreview = async (limit: number = 5): Promise<string[]> => {
  try {
    const deviceId = await getAnonymousDeviceId();

    const { data, error } = await db
      .from('missions')
      .select('title')
      .eq('device_id', deviceId)
      .is('user_id', null)
      .order('completed_at', { ascending: false })
      .limit(limit);

    if (error || !data) {
      return [];
    }

    return data.map((m) => m.title);
  } catch (error) {
    console.error('Error fetching anonymous mission preview:', error);
    return [];
  }
};

/**
 * Enhanced claiming with local data migration
 * Combines cloud claiming with local storage sync
 * This is the complete sign-in reconciliation process
 *
 * @param userId Authenticated user ID
 * @param onProgress Optional callback for progress updates
 */
export const performCompleteDataReconciliation = async (
  userId: string,
  onProgress?: (progress: ClaimProgress) => void
): Promise<ClaimResult> => {
  try {
    // Step 1: Claim anonymous cloud data
    const claimResult = await claimAnonymousData(userId, onProgress);

    // Step 2: Sync local data (if any)
    // This handles the legacy case where user had local-only data
    try {
      const { syncLocalDataToCloud } = await import('@/services/storage');
      await syncLocalDataToCloud(userId);
      console.log('✅ Local data sync completed');
    } catch (err) {
      console.warn('Local data sync failed (non-critical):', err);
      // Don't fail the entire process if local sync fails
    }

    return claimResult;
  } catch (error) {
    console.error('Error during complete data reconciliation:', error);
    return {
      success: false,
      missionsClaimed: 0,
      scansClaimed: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
};
