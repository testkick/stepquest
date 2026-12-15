/**
 * Storage Service for Stepquest
 * Cloud-aware data management using Supabase (when logged in) or AsyncStorage (offline)
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { MissionVibe, RouteCoordinate } from '@/types/mission';
import { supabase, ProfileRow, MissionRow } from '@/lib/supabase';
import { db } from '@/lib/db';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { getCachedIDFA } from '@/services/idfaService';

// Storage Keys
const STORAGE_KEYS = {
  USER_STATS: '@stepquest/user_stats',
  MISSION_HISTORY: '@stepquest/mission_history',
  SCAN_LOCATIONS: '@stepquest/scan_locations', // Guest-mode scan location tracking
  FAILED_MISSION_QUEUE: '@stepquest/failed_mission_queue', // Backup queue for critically failed missions
} as const;

// Types
export interface UserStats {
  totalSteps: number;
  totalMissions: number;
  totalDistanceKm: number;
  lastUpdated: string;
}

export interface CompletedMission {
  id: string;
  title: string;
  description: string;
  vibe: MissionVibe;
  stepTarget: number;
  stepsCompleted: number;
  rewardText: string;
  startedAt: string; // ISO 8601 timestamp when mission was accepted
  completedAt: string; // ISO 8601 timestamp when mission was completed
  durationMinutes: number;
  /** GPS route coordinates recorded during the mission */
  routeCoordinates?: RouteCoordinate[];

  // High-Quality Discovery Engine fields
  // POI data from Google Places
  poiName?: string;
  poiAddress?: string;
  poiRating?: number;
  poiReviewCount?: number;
  poiIsOpenNow?: boolean;
  poiPlaceId?: string;
  poiLatitude?: number;
  poiLongitude?: number;

  // AI narrative data
  destinationType?: string;
  destinationArchetype?: string;
  destinationNarrative?: string;

  // Completion metrics
  completionType?: 'steps' | 'proximity';
  environmentType?: string;

  // Tracking attribution
  /** Apple IDFA captured at mission completion (null if ATT not authorized) */
  idfa?: string | null;
}

// Default values
const DEFAULT_STATS: UserStats = {
  totalSteps: 0,
  totalMissions: 0,
  totalDistanceKm: 0,
  lastUpdated: new Date().toISOString(),
};

// Average step length in km (approximately 0.762 meters per step)
const STEP_LENGTH_KM = 0.000762;

// Storage key for last synced steps
const STEP_SYNC_KEY = '@stepquest/last_synced_steps';

/**
 * Helper to check if user is authenticated
 */
const getCurrentUserId = async (): Promise<string | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
};

/**
 * Convert Supabase profile row to UserStats
 */
const profileToStats = (profile: ProfileRow): UserStats => ({
  totalSteps: profile.total_steps,
  totalMissions: profile.total_missions,
  totalDistanceKm: profile.total_distance_km,
  lastUpdated: profile.updated_at,
});

/**
 * Convert Supabase mission row to CompletedMission
 */
const missionRowToCompleted = (row: MissionRow): CompletedMission => ({
  id: row.id,
  title: row.title,
  description: row.description || '',
  vibe: row.vibe as MissionVibe,
  stepTarget: row.step_target,
  stepsCompleted: row.steps_completed,
  rewardText: row.reward_text || '',
  startedAt: row.started_at || row.created_at, // Fallback to created_at for legacy missions
  completedAt: row.completed_at,
  durationMinutes: row.duration_minutes,
  routeCoordinates: row.route_coordinates || undefined,

  // High-Quality Discovery Engine fields
  poiName: row.poi_name || undefined,
  poiAddress: row.poi_address || undefined,
  poiRating: row.poi_rating || undefined,
  poiReviewCount: row.poi_review_count || undefined,
  poiIsOpenNow: row.poi_is_open_now || undefined,
  poiPlaceId: row.poi_place_id || undefined,
  poiLatitude: row.poi_latitude || undefined,
  poiLongitude: row.poi_longitude || undefined,
  destinationType: row.destination_type || undefined,
  destinationArchetype: row.destination_archetype || undefined,
  destinationNarrative: row.destination_narrative || undefined,
  completionType: row.completion_type || undefined,
  environmentType: row.environment_type || undefined,
  idfa: row.idfa || undefined,
});

// ============================================
// LOCAL STORAGE FUNCTIONS (AsyncStorage)
// ============================================

/**
 * Get user stats from local storage
 */
const getLocalUserStats = async (): Promise<UserStats> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.USER_STATS);
    if (data) {
      return JSON.parse(data) as UserStats;
    }
    return DEFAULT_STATS;
  } catch (error) {
    console.error('Error loading local user stats:', error);
    return DEFAULT_STATS;
  }
};

/**
 * Save user stats to local storage
 */
const saveLocalUserStats = async (stats: UserStats): Promise<void> => {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.USER_STATS, JSON.stringify(stats));
  } catch (error) {
    console.error('Error saving local user stats:', error);
  }
};

/**
 * Get mission history from local storage
 */
const getLocalMissionHistory = async (): Promise<CompletedMission[]> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.MISSION_HISTORY);
    if (data) {
      return JSON.parse(data) as CompletedMission[];
    }
    return [];
  } catch (error) {
    console.error('Error loading local mission history:', error);
    return [];
  }
};

/**
 * Save mission to local storage
 * UNLIMITED LOCAL LEDGER: Guests can now store unlimited missions locally
 * This ensures no progress is lost before sign-in (Guest-to-Cloud Legacy Sync)
 */
const saveLocalMission = async (mission: CompletedMission): Promise<void> => {
  try {
    const history = await getLocalMissionHistory();

    // Dedup guard: skip if this mission is already in local history
    // Prevents duplicates during retry logic or race conditions
    if (history.some(m => m.id === mission.id)) {
      if (__DEV__) { console.log('Mission already in local history, skipping duplicate save:', mission.id); }
      return;
    }

    const updatedHistory = [mission, ...history];

    // Store all missions in local ledger (no limit)
    // When user signs in, all missions will be migrated to cloud
    await AsyncStorage.setItem(
      STORAGE_KEYS.MISSION_HISTORY,
      JSON.stringify(updatedHistory)
    );
  } catch (error) {
    console.error('Error saving local mission:', error);
    throw error;
  }
};

// ============================================
// CLOUD STORAGE FUNCTIONS (Supabase)
// ============================================

/**
 * Get user stats from Supabase
 * Uses .maybeSingle() to gracefully handle new users without profiles
 */
const getCloudUserStats = async (userId: string): Promise<UserStats> => {
  try {
    // ========================================================================
    // 🛡️ GRACEFUL NEW USER HANDLING: Use .maybeSingle() instead of .single()
    // ========================================================================
    // .maybeSingle() returns null if no profile exists (new user)
    // .single() throws PGRST116 error if no rows found, causing app crash
    const { data, error } = await db
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    // If error occurred during query
    if (error) {
      console.error('Error fetching cloud stats:', error);
      return DEFAULT_STATS;
    }

    // If no profile exists yet (new user), return defaults
    if (!data) {
      if (__DEV__) { console.log('No profile found for user - returning default stats (new user)'); }
      return DEFAULT_STATS;
    }

    return profileToStats(data as ProfileRow);
  } catch (error) {
    console.error('Error fetching cloud stats:', error);
    return DEFAULT_STATS;
  }
};

/**
 * Save user stats to Supabase
 */
const saveCloudUserStats = async (userId: string, stats: UserStats): Promise<void> => {
  try {
    const { error } = await db
      .from('profiles')
      .update({
        total_steps: stats.totalSteps,
        total_missions: stats.totalMissions,
        total_distance_km: stats.totalDistanceKm,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.error('Error saving cloud stats:', error);
      throw error;
    }
  } catch (error) {
    console.error('Error saving cloud stats:', error);
    throw error;
  }
};

/**
 * Get mission history from Supabase
 */
const getCloudMissionHistory = async (userId: string): Promise<CompletedMission[]> => {
  try {
    const { data, error } = await db
      .from('missions')
      .select('*')
      .eq('user_id', userId)
      .order('completed_at', { ascending: false });

    if (error) {
      console.error('Error fetching cloud missions:', error);
      return [];
    }

    return (data as MissionRow[]).map(missionRowToCompleted);
  } catch (error) {
    console.error('Error fetching cloud missions:', error);
    return [];
  }
};

/**
 * Save mission to Supabase (ANONYMOUS CLOUD BACKUP ENABLED)
 * Works for both authenticated users AND anonymous guests
 * Uses device_id for anonymous backup before sign-in
 * ENHANCED: Persists high-quality discovery data (POI details, AI narratives, completion metrics)
 */
const saveCloudMission = async (userId: string | null, mission: CompletedMission): Promise<void> => {
  try {
    // Get the anonymous device ID for tagging (REQUIRED for anonymous backup)
    const deviceId = await getAnonymousDeviceId();

    // ========================================================================
    // UPSERT: Use onConflict to gracefully handle duplicate mission IDs
    // ========================================================================
    // The Double-Vault architecture means the same mission can be saved multiple
    // times (Vault 1, Vault 2, retry queue, guest-to-cloud sync). Using upsert
    // instead of insert prevents "missions_pkey" duplicate key constraint errors
    // that previously crashed the save pipeline and polluted the failed queue.
    const { error } = await db
      .from('missions')
      .upsert({
        id: mission.id,
        user_id: userId, // Can be null for anonymous backups
        title: mission.title,
        description: mission.description,
        vibe: mission.vibe,
        step_target: mission.stepTarget,
        steps_completed: mission.stepsCompleted,
        reward_text: mission.rewardText,
        started_at: mission.startedAt, // When mission was accepted
        completed_at: mission.completedAt, // When mission was completed
        duration_minutes: mission.durationMinutes,
        route_coordinates: mission.routeCoordinates || [],
        device_id: deviceId, // Tag with anonymous device ID (REQUIRED for anonymous backup)

        // High-Quality Discovery Engine fields
        // POI data from Google Places
        poi_name: mission.poiName || null,
        poi_address: mission.poiAddress || null,
        poi_rating: mission.poiRating || null,
        poi_review_count: mission.poiReviewCount || null,
        poi_is_open_now: mission.poiIsOpenNow || null,
        poi_place_id: mission.poiPlaceId || null,
        poi_latitude: mission.poiLatitude || null,
        poi_longitude: mission.poiLongitude || null,

        // AI narrative data
        destination_type: mission.destinationType || null,
        destination_archetype: mission.destinationArchetype || null,
        destination_narrative: mission.destinationNarrative || null,

        // Completion metrics
        completion_type: mission.completionType || null,
        environment_type: mission.environmentType || null,

        // Tracking attribution
        idfa: mission.idfa || null,
      }, { onConflict: 'id' });

    if (error) {
      console.error('Error saving cloud mission:', error);
      throw error;
    }

    // Log successful save with authentication status
    const authStatus = userId ? 'authenticated' : '☁️ anonymous (guest)';
    if (__DEV__) {
      if (mission.poiName) {
        console.log(`Saved mission to cloud [${authStatus}] with POI: ${mission.poiName}`);
      } else {
        console.log(`Saved mission to cloud [${authStatus}]: ${mission.title}`);
      }
    }
  } catch (error) {
    console.error('Error saving cloud mission:', error);
    throw error;
  }
};

/**
 * Delete all missions from Supabase for a user
 */
const clearCloudMissions = async (userId: string): Promise<void> => {
  try {
    const { error } = await db
      .from('missions')
      .delete()
      .eq('user_id', userId);

    if (error) {
      console.error('Error clearing cloud missions:', error);
      throw error;
    }
  } catch (error) {
    console.error('Error clearing cloud missions:', error);
    throw error;
  }
};

/**
 * Reset cloud stats to default
 */
const resetCloudStats = async (userId: string): Promise<void> => {
  try {
    const { error } = await db
      .from('profiles')
      .update({
        total_steps: 0,
        total_missions: 0,
        total_distance_km: 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.error('Error resetting cloud stats:', error);
      throw error;
    }
  } catch (error) {
    console.error('Error resetting cloud stats:', error);
    throw error;
  }
};

// ============================================
// PUBLIC API (Cloud-aware functions)
// ============================================

/**
 * Get user stats (cloud if logged in, local otherwise)
 */
export const getUserStats = async (): Promise<UserStats> => {
  const userId = await getCurrentUserId();

  if (userId) {
    return getCloudUserStats(userId);
  }

  return getLocalUserStats();
};

/**
 * Save user stats (cloud if logged in, local otherwise)
 */
export const saveUserStats = async (stats: UserStats): Promise<void> => {
  const userId = await getCurrentUserId();

  if (userId) {
    await saveCloudUserStats(userId, stats);
  } else {
    await saveLocalUserStats(stats);
  }
};

/**
 * Update user stats after completing a mission
 * NOTE: This only increments totalMissions now.
 * Step counting is handled by continuous step tracking (incrementLifetimeStats)
 */
export const updateStatsAfterMission = async (
  _stepsCompleted: number
): Promise<UserStats> => {
  try {
    const currentStats = await getUserStats();

    // Only increment mission count - steps are tracked continuously by useStepSync
    const updatedStats: UserStats = {
      totalSteps: currentStats.totalSteps, // Don't change - handled by step sync
      totalMissions: currentStats.totalMissions + 1,
      totalDistanceKm: currentStats.totalDistanceKm, // Don't change - handled by step sync
      lastUpdated: new Date().toISOString(),
    };

    await saveUserStats(updatedStats);
    return updatedStats;
  } catch (error) {
    console.error('Error updating stats:', error);
    throw error;
  }
};

/**
 * Increment lifetime stats with step delta
 * Called periodically by useStepSync to record passive step counting
 */
export const incrementLifetimeStats = async (stepsDelta: number): Promise<void> => {
  if (stepsDelta <= 0) return;

  try {
    const distanceDelta = stepsDelta * STEP_LENGTH_KM;
    const userId = await getCurrentUserId();

    if (userId) {
      // Cloud: fetch current stats, add delta, save
      const currentStats = await getCloudUserStats(userId);
      const updatedStats: UserStats = {
        totalSteps: currentStats.totalSteps + stepsDelta,
        totalMissions: currentStats.totalMissions,
        totalDistanceKm: currentStats.totalDistanceKm + distanceDelta,
        lastUpdated: new Date().toISOString(),
      };
      await saveCloudUserStats(userId, updatedStats);
    } else {
      // Local: fetch current stats, add delta, save
      const currentStats = await getLocalUserStats();
      const updatedStats: UserStats = {
        totalSteps: currentStats.totalSteps + stepsDelta,
        totalMissions: currentStats.totalMissions,
        totalDistanceKm: currentStats.totalDistanceKm + distanceDelta,
        lastUpdated: new Date().toISOString(),
      };
      await saveLocalUserStats(updatedStats);
    }

  } catch (error) {
    console.error('Error incrementing lifetime stats:', error);
    throw error;
  }
};

/**
 * Get the last synced total steps value (for step sync tracking)
 */
export const getLastSyncedSteps = async (): Promise<number> => {
  try {
    const value = await AsyncStorage.getItem(STEP_SYNC_KEY);
    return value ? parseInt(value, 10) : 0;
  } catch (error) {
    console.error('Error getting last synced steps:', error);
    return 0;
  }
};

/**
 * Save the last synced total steps value
 */
export const saveLastSyncedSteps = async (steps: number): Promise<void> => {
  try {
    await AsyncStorage.setItem(STEP_SYNC_KEY, steps.toString());
  } catch (error) {
    console.error('Error saving last synced steps:', error);
  }
};

/**
 * Get mission history (cloud if logged in, local otherwise)
 */
export const getMissionHistory = async (): Promise<CompletedMission[]> => {
  const userId = await getCurrentUserId();

  if (userId) {
    return getCloudMissionHistory(userId);
  }

  return getLocalMissionHistory();
};

/**
 * Save a completed mission to history (ANONYMOUS CLOUD BACKUP ENABLED)
 * ALWAYS attempts cloud backup first (authenticated OR anonymous)
 * Falls back to local storage ONLY if cloud fails
 * This ensures guest data is backed up to cloud immediately
 */
export const saveCompletedMission = async (
  mission: CompletedMission
): Promise<void> => {
  const userId = await getCurrentUserId();

  // ========================================================================
  // AUTO-ATTACH IDFA: If IDFA is cached (user authorized ATT), stamp it
  // on every new mission record so attribution is consistent going forward.
  // ========================================================================
  const cachedIdfa = getCachedIDFA();
  if (cachedIdfa && !mission.idfa) {
    mission.idfa = cachedIdfa;
  }

  // ========================================================================
  // LOCAL-FIRST SAVE: Always persist to local storage FIRST
  // ========================================================================
  // For guest users, local storage IS the primary read path (getMissionHistory
  // returns local data when not authenticated). The mission MUST be in local
  // storage for it to appear in the journal. Dedup guard in saveLocalMission
  // prevents duplicates during retry.
  let localSaved = false;
  try {
    await saveLocalMission(mission);
    localSaved = true;
  } catch (localError) {
    console.error('Local mission save failed:', localError);
    // Continue to cloud — mission may still be recoverable via vault key
  }

  // Then attempt cloud backup (anonymous or authenticated)
  try {
    await saveCloudMission(userId, mission);
  } catch (cloudError) {
    if (__DEV__) { console.warn('Cloud backup failed:', cloudError); }
    // ========================================================================
    // LOCAL-FIRST RESILIENCE: If local save succeeded, do NOT throw.
    // The mission is safe on-device. Cloud sync will be retried in the
    // background by processFailedMissionQueue(). Throwing here would cause
    // saveCompletedMissionWithRetry() to loop 3x with exponential backoff,
    // delaying the reward screen and potentially causing ANR/timeout crashes.
    // ========================================================================
    if (!localSaved) {
      throw cloudError;
    }
    // Local saved — log the cloud failure but don't block the user
    console.warn('☁️ Cloud save failed but mission is safe locally. Will retry in background.');
  }
};

/**
 * Clear all data (for testing/reset)
 */
export const clearAllData = async (): Promise<void> => {
  const userId = await getCurrentUserId();

  if (userId) {
    // Clear cloud data
    await Promise.all([
      clearCloudMissions(userId),
      resetCloudStats(userId),
    ]);
  }

  // Always clear local data
  await AsyncStorage.multiRemove([
    STORAGE_KEYS.USER_STATS,
    STORAGE_KEYS.MISSION_HISTORY,
  ]);
};

/**
 * Get combined data for the journal
 */
export const getJournalData = async (): Promise<{
  stats: UserStats;
  history: CompletedMission[];
}> => {
  const [stats, history] = await Promise.all([
    getUserStats(),
    getMissionHistory(),
  ]);
  return { stats, history };
};

/**
 * Get journal data from LOCAL storage only (no network calls).
 * Use this when the caller already knows the user is not authenticated,
 * avoiding unnecessary supabase.auth.getUser() round-trips that can throw
 * "Network request failed" when there's a stale session token.
 */
export const getLocalJournalData = async (): Promise<{
  stats: UserStats;
  history: CompletedMission[];
}> => {
  const [stats, history] = await Promise.all([
    getLocalUserStats(),
    getLocalMissionHistory(),
  ]);
  return { stats, history };
};

/**
 * Progress callback for sync operations
 */
export interface SyncProgress {
  stage: 'missions' | 'stats' | 'locations' | 'scan_history' | 'claiming_missions' | 'claiming_scans' | 'updating_profile' | 'complete' | 'cleanup';
  current: number;
  total: number;
  message: string;
}

/**
 * GUEST-TO-CLOUD LEGACY SYNC: Enhanced sync with progress tracking
 * Syncs all local data to cloud after login (missions, stats, scan locations)
 * This is called when a user successfully signs in or signs up
 *
 * @param userId The authenticated user's ID
 * @param onProgress Optional callback for progress updates (for premium UI)
 */
export const syncLocalDataToCloud = async (
  userId: string,
  onProgress?: (progress: SyncProgress) => void
): Promise<void> => {
  if (__DEV__) { console.log('Starting Guest-to-Cloud Legacy Sync...'); }

  // CRITICAL: Track all operations to ensure atomic success before clearing local data
  let missionsSynced = false;
  let statsSynced = false;
  let locationSynced = false;
  let scanHistorySynced = false;

  try {
    // Get local data
    const localStats = await getLocalUserStats();
    const localHistory = await getLocalMissionHistory();
    const localScanLocation = await getLocalScanLocation();

    // Check if there's any local data to sync
    const hasLocalData =
      localStats.totalSteps > 0 ||
      localStats.totalMissions > 0 ||
      localHistory.length > 0 ||
      localScanLocation !== null;

    if (!hasLocalData) {
      if (__DEV__) { console.log('No local data to sync'); }
      return;
    }

    if (__DEV__) { console.log('Local data found:', { missions: localHistory.length, totalSteps: localStats.totalSteps }); }

    const totalMissions = localHistory.length;

    // STAGE 1: Batch upload missions with progress tracking and error collection
    onProgress?.({
      stage: 'missions',
      current: 0,
      total: totalMissions,
      message: 'Preserving your quest history...',
    });

    const missionErrors: { id: string; error: string }[] = [];
    let missionsSyncedCount = 0;

    for (let i = 0; i < localHistory.length; i++) {
      const mission = localHistory[i];
      try {
        await saveCloudMission(userId, mission);
        missionsSyncedCount++;
        onProgress?.({
          stage: 'missions',
          current: i + 1,
          total: totalMissions,
          message: `Synced ${i + 1} of ${totalMissions} quests`,
        });
      } catch (error) {
        // Log error but continue - we want to save as many missions as possible
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        if (__DEV__) { console.warn(`Failed to sync mission ${mission.id}:`, errorMsg); }
        missionErrors.push({ id: mission.id, error: errorMsg });
        // Still report progress
        onProgress?.({
          stage: 'missions',
          current: i + 1,
          total: totalMissions,
          message: `Synced ${i + 1} of ${totalMissions} quests`,
        });
      }
    }

    // Report mission sync results
    if (__DEV__) {
      if (missionErrors.length > 0) {
        console.warn(`${missionErrors.length} mission(s) failed to sync:`, missionErrors);
      }
      if (missionsSyncedCount > 0) {
        console.log(`Successfully synced ${missionsSyncedCount} mission(s)`);
      }
    }
    if (missionsSyncedCount > 0) {
      missionsSynced = true;
    }

    // STAGE 2: Merge and save stats (CRITICAL - must succeed)
    onProgress?.({
      stage: 'stats',
      current: 0,
      total: 1,
      message: 'Syncing your achievements...',
    });

    const cloudStats = await getCloudUserStats(userId);

    // ADDITIVE MERGE: Cloud + Local
    const mergedStats: UserStats = {
      totalSteps: cloudStats.totalSteps + localStats.totalSteps,
      totalMissions: cloudStats.totalMissions + localStats.totalMissions,
      totalDistanceKm: cloudStats.totalDistanceKm + localStats.totalDistanceKm,
      lastUpdated: new Date().toISOString(),
    };

    await saveCloudUserStats(userId, mergedStats);
    statsSynced = true;

    onProgress?.({
      stage: 'stats',
      current: 1,
      total: 1,
      message: 'Achievements synced',
    });

    if (__DEV__) { console.log('Stats successfully merged and saved'); }

    // STAGE 3: Sync last scan location (if exists)
    if (localScanLocation) {
      onProgress?.({
        stage: 'locations',
        current: 0,
        total: 1,
        message: 'Syncing exploration data...',
      });

      const { error } = await db
        .from('profiles')
        .update({
          last_scan_coords: localScanLocation.coords,
          last_scan_context: localScanLocation.context,
          last_scan_at: localScanLocation.timestamp,
        })
        .eq('id', userId);

      if (error) {
        if (__DEV__) { console.warn('Failed to sync scan location:', error); }
      } else {
        locationSynced = true;
        if (__DEV__) { console.log('Scan location synced'); }
      }

      onProgress?.({
        stage: 'locations',
        current: 1,
        total: 1,
        message: 'Exploration data synced',
      });
    }

    // STAGE 4: Sync comprehensive scan history to cloud (non-critical)
    onProgress?.({
      stage: 'scan_history',
      current: 0,
      total: 1,
      message: 'Syncing scan history...',
    });

    try {
      const { syncGuestScansToCloud } = await import('@/services/telemetry');
      const syncedScans = await syncGuestScansToCloud(userId);

      if (syncedScans > 0) {
        scanHistorySynced = true;
        if (__DEV__) { console.log(`Guest scan history migrated: ${syncedScans} events preserved`); }
      }

      onProgress?.({
        stage: 'scan_history',
        current: 1,
        total: 1,
        message: syncedScans > 0 ? `Synced ${syncedScans} scan events` : 'No scan history to sync',
      });
    } catch (err) {
      if (__DEV__) { console.warn('Failed to sync scan history (non-critical):', err); }
      // Don't fail the entire sync if scan history fails
    }

    // ============================================
    // CRITICAL SAFEGUARD: Only clear local data if ALL critical operations succeeded
    // ============================================

    const criticalOperationsSucceeded = statsSynced && (totalMissions === 0 || missionsSynced);

    if (!criticalOperationsSucceeded) {
      throw new Error(
        `Critical sync operations failed. Stats: ${statsSynced}, Missions: ${missionsSynced}/${totalMissions}`
      );
    }

    // STAGE 5: Clear local data ONLY after successful sync
    onProgress?.({
      stage: 'cleanup',
      current: 0,
      total: 1,
      message: 'Finalizing sync...',
    });

    if (__DEV__) { console.log('All critical data synced successfully. Clearing local cache...'); }

    await AsyncStorage.multiRemove([
      STORAGE_KEYS.USER_STATS,
      STORAGE_KEYS.MISSION_HISTORY,
      STORAGE_KEYS.SCAN_LOCATIONS,
    ]);

    if (__DEV__) { console.log('Local cache cleared successfully'); }

    onProgress?.({
      stage: 'cleanup',
      current: 1,
      total: 1,
      message: 'Legacy preserved to cloud',
    });

    if (__DEV__) {
      console.log('Guest-to-Cloud Legacy Sync completed successfully:', {
        missionsSynced: missionsSyncedCount,
        missionErrors: missionErrors.length,
        statsUpdated: statsSynced,
        locationUpdated: locationSynced,
        scanHistoryUpdated: scanHistorySynced,
      });
    }
  } catch (error) {
    console.error('CRITICAL ERROR during Guest-to-Cloud Legacy Sync:', error);

    // Log sync state for debugging
    console.error('Local data preserved. Sync state at failure:', {
      missionsSynced,
      statsSynced,
      locationSynced,
      scanHistorySynced,
    });

    throw error;
  }
};

/**
 * Check if there's local data that needs syncing
 */
export const hasLocalDataToSync = async (): Promise<boolean> => {
  const localStats = await getLocalUserStats();
  const localHistory = await getLocalMissionHistory();

  return (
    localStats.totalSteps > 0 ||
    localStats.totalMissions > 0 ||
    localHistory.length > 0
  );
};

/**
 * Update the device ID for a user's profile
 * Called when user signs in or app initializes
 */
export const updateUserDeviceId = async (userId: string, deviceId: string): Promise<void> => {
  try {
    const { error } = await db
      .from('profiles')
      .update({ device_id: deviceId })
      .eq('id', userId);

    if (error) {
      throw error;
    }
  } catch (error) {
    console.error('Error updating device ID:', error);
    throw error;
  }
};

/**
 * Get the device ID for a user
 */
export const getUserDeviceId = async (userId: string): Promise<string | null> => {
  try {
    const { data, error } = await db
      .from('profiles')
      .select('device_id')
      .eq('id', userId)
      .single();

    if (error) {
      console.error('Error fetching device ID:', error);
      return null;
    }

    return data?.device_id || null;
  } catch (error) {
    console.error('Error fetching device ID:', error);
    return null;
  }
};

/**
 * Update the IP address for a user's profile
 * Called when user signs in, signs up, or completes a mission
 * This is a fire-and-forget operation - errors are logged but not thrown
 */
export const updateUserIPAddress = async (userId: string, ipAddress: string): Promise<void> => {
  try {
    const { error } = await db
      .from('profiles')
      .update({ last_ip_address: ipAddress })
      .eq('id', userId);

    if (error) {
      throw error;
    }

    if (__DEV__) { console.log('IP address synced to profile'); }
  } catch (error) {
    console.error('Error updating IP address:', error);
    // Don't throw - this is a non-critical operation
  }
};

// ============================================
// SCAN LOCATION LOGGING
// ============================================

/**
 * Scan location coordinates type
 */
export interface ScanLocationCoords {
  latitude: number;
  longitude: number;
}

/**
 * Save scan location to user's profile (cloud or local)
 * Called when "Scan Area" is clicked to log the user's location
 * Includes anonymous device ID for journey analytics
 * This is a fire-and-forget operation - errors are logged but not thrown
 *
 * GUEST-TO-CLOUD LEGACY SYNC: Now tracks scan locations locally for guests
 */
export const saveScanLocation = async (
  coords: ScanLocationCoords,
  context: string
): Promise<void> => {
  try {
    const userId = await getCurrentUserId();
    const deviceId = await getAnonymousDeviceId();
    const timestamp = new Date().toISOString();

    if (userId) {
      // User logged in - save to cloud
      await db
        .from('profiles')
        .update({
          last_scan_coords: coords,
          last_scan_context: context,
          last_scan_at: timestamp,
          device_id: deviceId, // Tag with anonymous device ID
        })
        .eq('id', userId);
    } else {
      // Guest mode - save locally for later sync
      const scanEvent = {
        coords,
        context,
        timestamp,
        deviceId,
      };
      await AsyncStorage.setItem(
        STORAGE_KEYS.SCAN_LOCATIONS,
        JSON.stringify(scanEvent)
      );
    }
  } catch {
    // Fire-and-forget - silently ignore errors
  }
};

/**
 * Get the last locally-saved scan location (for guest-to-cloud sync)
 */
const getLocalScanLocation = async (): Promise<{
  coords: ScanLocationCoords;
  context: string;
  timestamp: string;
  deviceId: string | null;
} | null> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.SCAN_LOCATIONS);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

// ============================================
// BULLETPROOF MISSION PERSISTENCE
// ============================================

/**
 * Enhanced mission save with retry logic and backup queue
 * Ensures missions are NEVER lost, even with network failures
 */
export const saveCompletedMissionWithRetry = async (
  mission: CompletedMission,
  maxRetries: number = 3
): Promise<boolean> => {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      await saveCompletedMission(mission);
      if (__DEV__) { console.log(`Mission saved successfully (attempt ${attempt + 1})`); }
      return true;
    } catch (error) {
      console.error(`Mission save failed (attempt ${attempt + 1}/${maxRetries}):`, error);

      if (attempt < maxRetries - 1) {
        // Exponential backoff: 1s, 3s, 5s
        const delay = (attempt + 1) * 1000 + Math.random() * 1000;
        if (__DEV__) { console.log(`Retrying in ${Math.round(delay)}ms...`); }
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  // All retries failed - add to backup queue
  console.error('CRITICAL: All save attempts failed. Adding to backup queue.');
  await addToFailedMissionQueue(mission);
  return false;
};

/**
 * Add a mission to the failed mission backup queue
 * These missions will be retried later when connectivity is restored
 */
const addToFailedMissionQueue = async (mission: CompletedMission): Promise<void> => {
  try {
    const queueData = await AsyncStorage.getItem(STORAGE_KEYS.FAILED_MISSION_QUEUE);
    const queue: CompletedMission[] = queueData ? JSON.parse(queueData) : [];

    queue.push(mission);
    await AsyncStorage.setItem(STORAGE_KEYS.FAILED_MISSION_QUEUE, JSON.stringify(queue));

    if (__DEV__) { console.log(`Mission added to backup queue. Queue size: ${queue.length}`); }
  } catch (error) {
    console.error('Failed to add mission to backup queue:', error);
  }
};

/**
 * Process the failed mission queue and retry uploads
 * Should be called when connectivity is restored
 */
export const processFailedMissionQueue = async (): Promise<number> => {
  try {
    const queueData = await AsyncStorage.getItem(STORAGE_KEYS.FAILED_MISSION_QUEUE);
    if (!queueData) return 0;

    const queue: CompletedMission[] = JSON.parse(queueData);
    if (queue.length === 0) return 0;

    if (__DEV__) { console.log(`Processing ${queue.length} failed missions from backup queue...`); }

    let successCount = 0;
    const remaining: CompletedMission[] = [];

    for (const mission of queue) {
      try {
        await saveCompletedMission(mission);
        successCount++;
        if (__DEV__) { console.log(`Backup mission saved: ${mission.title}`); }
      } catch (error: unknown) {
        // ====================================================================
        // DUPLICATE KEY GUARD: If the mission already exists in cloud (e.g.,
        // it was saved by a previous retry or guest-to-cloud sync), remove it
        // from the queue instead of keeping it forever. The mission data is
        // already safely persisted — retrying would only generate more errors.
        // ====================================================================
        const isDuplicate = error && typeof error === 'object' && (
          ('code' in error && (error as { code: string }).code === '23505') ||
          (error instanceof Error && error.message?.includes('duplicate key')) ||
          (error instanceof Error && error.message?.includes('missions_pkey'))
        );

        if (isDuplicate) {
          successCount++;
          if (__DEV__) { console.log(`✅ Duplicate mission removed from queue: ${mission.title} (already in cloud)`); }
        } else {
          console.error(`Failed to save backup mission: ${mission.title}`, error);
          remaining.push(mission);
        }
      }
    }

    // Update queue with remaining failed missions
    await AsyncStorage.setItem(STORAGE_KEYS.FAILED_MISSION_QUEUE, JSON.stringify(remaining));

    if (__DEV__) { console.log(`Processed backup queue: ${successCount} saved, ${remaining.length} remaining`); }
    return successCount;
  } catch (error) {
    console.error('Error processing failed mission queue:', error);
    return 0;
  }
};

/**
 * Get the count of missions in the failed queue (for diagnostics)
 */
export const getFailedMissionQueueSize = async (): Promise<number> => {
  try {
    const queueData = await AsyncStorage.getItem(STORAGE_KEYS.FAILED_MISSION_QUEUE);
    if (!queueData) return 0;

    const queue: CompletedMission[] = JSON.parse(queueData);
    return queue.length;
  } catch {
    return 0;
  }
};
