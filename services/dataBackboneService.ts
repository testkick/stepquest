/**
 * Data Backbone Service
 * Central service for permission persistence, quest logging, heartbeat sync,
 * and unfinished reconnaissance detection.
 *
 * Enhanced with:
 * - Advanced conflict resolution using background-synced data
 * - Precise interrupted journey detection with full mission metadata
 * - Automatic quest segment archiving
 * - SyncEngine integration for resilient cloud writes
 *
 * All database operations go through this service to ensure consistency.
 */

import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ============================================================================
// TYPES
// ============================================================================

export type PermissionType =
  | 'location'
  | 'motion'
  | 'notification'
  | 'health'
  | 'background_location';

export interface PermissionStates {
  location: boolean;
  motion: boolean;
  notification: boolean;
  health: boolean;
  background_location: boolean;
  syncedAt: string | null;
}

export interface OperativeProfile {
  operativeName: string | null;
  fitnessGoals: string | null;
  onboardingCompleted: boolean;
}

export interface QuestLogEntry {
  id?: string;
  userId: string;
  questId: string;
  segmentNumber: number;
  stepsInSegment: number;
  distanceInSegment: number;
  xpEarnedInSegment: number;
  latitude?: number;
  longitude?: number;
  loggedAt?: string;
  status: 'active' | 'completed' | 'interrupted' | 'resumed';
  metadata?: Record<string, unknown>;
}

export interface UnfinishedQuest {
  questId: string;
  lastSegment: number;
  totalSteps: number;
  totalDistance: number;
  lastLatitude?: number;
  lastLongitude?: number;
  lastLoggedAt: string;
  metadata?: Record<string, unknown>;
  /** Recovered mission state for precise resume (from local cache) */
  recoveredState?: {
    missionTitle?: string;
    missionVibe?: string;
    stepTarget?: number;
    stepsCompleted?: number;
    destinationType?: string;
    poiName?: string;
    savedAt?: string;
  } | null;
}

export interface HeartbeatData {
  steps: number;
  distance: number;
  timestamp: string;
}

// Local storage keys for offline persistence
const STORAGE_KEYS = {
  PERMISSION_STATES: '@stepquest/permission_states',
  OPERATIVE_PROFILE: '@stepquest/operative_profile',
  ACTIVE_QUEST_ID: '@stepquest/active_quest_id',
  PENDING_QUEST_LOGS: '@stepquest/pending_quest_logs',
  LAST_HEARTBEAT: '@stepquest/last_heartbeat',
  ACTIVE_MISSION_SNAPSHOT: '@stepquest/active_mission_snapshot',
  LAST_QUEST_SEGMENT_MAP: '@stepquest/last_quest_segment_map',
} as const;

// ============================================================================
// HELPERS
// ============================================================================

const getCurrentUserId = async (): Promise<string | null> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
};

// ============================================================================
// 1. PERMISSION PERSISTENCE
// ============================================================================

/**
 * Sync a single permission state to the database
 * Also caches locally for offline access
 */
export const syncPermissionState = async (
  permissionType: PermissionType,
  granted: boolean
): Promise<void> => {
  // Always save locally first (works for guests too)
  const localStates = await getLocalPermissionStates();
  localStates[permissionType] = granted;
  localStates.syncedAt = new Date().toISOString();
  await AsyncStorage.setItem(
    STORAGE_KEYS.PERMISSION_STATES,
    JSON.stringify(localStates)
  );

  // Try to sync to cloud
  const userId = await getCurrentUserId();
  if (!userId) return;

  try {
    const { error } = await db.rpc('sync_permission_state', {
      p_user_id: userId,
      p_permission_type: permissionType,
      p_granted: granted,
    });

    if (error) {
      console.warn(`⚠️ Failed to sync ${permissionType} permission to cloud:`, error);
    } else {
      console.log(`✅ Permission synced: ${permissionType} = ${granted}`);
    }
  } catch (err) {
    console.warn(`⚠️ Permission sync error for ${permissionType}:`, err);
  }
};

/**
 * Batch sync all permission states at once
 */
export const syncAllPermissions = async (
  states: Partial<Record<PermissionType, boolean>>
): Promise<void> => {
  const promises = Object.entries(states).map(([type, granted]) =>
    syncPermissionState(type as PermissionType, granted)
  );
  await Promise.allSettled(promises);
};

/**
 * Get permission states from cloud or local cache
 */
export const getPermissionStates = async (): Promise<PermissionStates> => {
  const userId = await getCurrentUserId();

  if (userId) {
    try {
      const { data, error } = await db
        .from('player_profiles')
        .select(
          'location_permission_granted, motion_permission_granted, notification_permission_granted, health_permission_granted, background_location_granted, permissions_synced_at'
        )
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        return {
          location: data.location_permission_granted,
          motion: data.motion_permission_granted,
          notification: data.notification_permission_granted,
          health: data.health_permission_granted,
          background_location: data.background_location_granted,
          syncedAt: data.permissions_synced_at,
        };
      }
    } catch {
      // Fall through to local
    }
  }

  return getLocalPermissionStates();
};

const getLocalPermissionStates = async (): Promise<PermissionStates> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.PERMISSION_STATES);
    if (data) return JSON.parse(data);
  } catch {
    // Ignore
  }
  return {
    location: false,
    motion: false,
    notification: false,
    health: false,
    background_location: false,
    syncedAt: null,
  };
};

// ============================================================================
// 2. OPERATIVE PROFILE
// ============================================================================

/**
 * Save operative name and fitness goals to the database
 */
export const saveOperativeProfile = async (
  operativeName: string,
  fitnessGoals: string
): Promise<boolean> => {
  // Save locally first
  const profile: OperativeProfile = {
    operativeName,
    fitnessGoals,
    onboardingCompleted: true,
  };
  await AsyncStorage.setItem(
    STORAGE_KEYS.OPERATIVE_PROFILE,
    JSON.stringify(profile)
  );

  const userId = await getCurrentUserId();
  if (!userId) return true; // Local save is sufficient for guests

  try {
    const { error } = await db
      .from('player_profiles')
      .update({
        operative_name: operativeName,
        fitness_goals: fitnessGoals,
        onboarding_completed: true,
        last_active_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.warn('⚠️ Failed to save operative profile to cloud:', error);
      return false;
    }

    console.log('✅ Operative profile synced to cloud');
    return true;
  } catch (err) {
    console.warn('⚠️ Operative profile sync error:', err);
    return false;
  }
};

/**
 * Copy this device's onboarding (name, goals, completed flag) into the signed-in
 * account. Used right after a guest signs up so they skip onboarding.
 * Returns true when the device had completed onboarding.
 */
export const pushLocalOperativeProfile = async (): Promise<boolean> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.OPERATIVE_PROFILE);
    const local: OperativeProfile | null = raw ? JSON.parse(raw) : null;
    if (!local?.onboardingCompleted) return false;
    await saveOperativeProfile(local.operativeName ?? '', local.fitnessGoals ?? '');
    return true;
  } catch (err) {
    console.warn('⚠️ Could not carry local onboarding into account:', err);
    return false;
  }
};

/**
 * Get operative profile from cloud or local cache.
 *
 * Priority order:
 *  1. Cloud row with non-null values (verified users with synced profile)
 *  2. Cloud row values merged with local fallback for null fields
 *     (handles unverified users whose profile update was blocked by RLS —
 *      the row exists but operative_name / fitness_goals may be null)
 *  3. Local AsyncStorage cache (guests, offline, or pre-verification state)
 */
export const getOperativeProfile = async (): Promise<OperativeProfile> => {
  // Read local cache first — used as a fallback baseline throughout
  let localProfile: OperativeProfile | null = null;
  try {
    const local = await AsyncStorage.getItem(STORAGE_KEYS.OPERATIVE_PROFILE);
    if (local) localProfile = JSON.parse(local);
  } catch {
    // Ignore
  }

  const userId = await getCurrentUserId();

  if (userId) {
    try {
      const { data, error } = await db
        .from('player_profiles')
        .select('operative_name, fitness_goals, onboarding_completed')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        // Cloud row exists — merge with local cache for any null fields.
        // This is the key fix for unverified users: their player_profiles row
        // may exist (created by trigger) but have null name/goals if the
        // profile UPDATE was blocked before email confirmation.
        // Onboarding done on this device counts even if the account row is
        // new (e.g. a guest who just signed up): either source being true wins.
        const onboardingCompleted =
          data.onboarding_completed === true || localProfile?.onboardingCompleted === true;
        if (onboardingCompleted && data.onboarding_completed !== true) {
          // Carry the device's onboarding into the new account (fire and forget)
          pushLocalOperativeProfile().catch(() => {});
        }
        return {
          operativeName: data.operative_name ?? localProfile?.operativeName ?? null,
          fitnessGoals: data.fitness_goals ?? localProfile?.fitnessGoals ?? null,
          onboardingCompleted,
        };
      }
    } catch {
      // Fall through to local
    }
  }

  return localProfile ?? { operativeName: null, fitnessGoals: null, onboardingCompleted: false };
};

// ============================================================================
// 3. QUEST LOG JOURNALING (Enhanced with background archiving)
// ============================================================================

/**
 * Log a quest segment to the database
 * Automatically queues locally if offline and archives via background sync
 */
export const logQuestSegment = async (entry: Omit<QuestLogEntry, 'id'>): Promise<boolean> => {
  const userId = await getCurrentUserId();

  // Always track segment progress locally for conflict resolution
  await trackSegmentProgress(entry.questId, entry.segmentNumber, entry.stepsInSegment);

  if (!userId) {
    // Queue locally for later sync
    await queuePendingQuestLog(entry);
    return true;
  }

  try {
    const { error } = await db.from('quest_logs').insert({
      user_id: userId,
      quest_id: entry.questId,
      segment_number: entry.segmentNumber,
      steps_in_segment: entry.stepsInSegment,
      distance_in_segment: entry.distanceInSegment,
      xp_earned_in_segment: entry.xpEarnedInSegment,
      latitude: entry.latitude,
      longitude: entry.longitude,
      status: entry.status,
      metadata: entry.metadata || {},
    });

    if (error) {
      console.warn('⚠️ Quest log insert failed, queuing locally:', error);
      await queuePendingQuestLog(entry);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('⚠️ Quest log error, queuing locally:', err);
    await queuePendingQuestLog(entry);
    return false;
  }
};

/**
 * Track segment progress locally for precise conflict resolution
 */
const trackSegmentProgress = async (
  questId: string,
  segmentNumber: number,
  stepsInSegment: number
): Promise<void> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.LAST_QUEST_SEGMENT_MAP);
    const map: Record<string, { lastSegment: number; totalSteps: number; updatedAt: string }> =
      data ? JSON.parse(data) : {};

    const existing = map[questId];
    map[questId] = {
      lastSegment: Math.max(segmentNumber, existing?.lastSegment ?? 0),
      totalSteps: (existing?.totalSteps ?? 0) + stepsInSegment,
      updatedAt: new Date().toISOString(),
    };

    await AsyncStorage.setItem(STORAGE_KEYS.LAST_QUEST_SEGMENT_MAP, JSON.stringify(map));
  } catch {
    // Non-critical
  }
};

/**
 * Mark all active segments for a quest as completed
 */
export const completeQuestLog = async (questId: string): Promise<void> => {
  // Clear the local active quest marker
  await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_QUEST_ID);
  await clearMissionSnapshot();

  const userId = await getCurrentUserId();
  if (!userId) return;

  try {
    await db
      .from('quest_logs')
      .update({ status: 'completed' })
      .eq('user_id', userId)
      .eq('quest_id', questId)
      .eq('status', 'active');
  } catch (err) {
    console.warn('⚠️ Failed to complete quest log:', err);
  }
};

/**
 * Mark all active segments for a quest as interrupted
 * Also saves a snapshot of the mission state for precise recovery
 */
export const interruptQuestLog = async (
  questId: string,
  missionSnapshot?: {
    title?: string;
    vibe?: string;
    stepTarget?: number;
    currentSteps?: number;
    destinationType?: string;
    poiName?: string;
    latitude?: number;
    longitude?: number;
  }
): Promise<void> => {
  const userId = await getCurrentUserId();

  // Save locally for crash recovery
  await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_QUEST_ID, questId);

  // Save mission snapshot for precise resume
  if (missionSnapshot) {
    await saveMissionSnapshot(questId, missionSnapshot);
  }

  if (!userId) return;

  try {
    await db
      .from('quest_logs')
      .update({ status: 'interrupted' })
      .eq('user_id', userId)
      .eq('quest_id', questId)
      .eq('status', 'active');
  } catch (err) {
    console.warn('⚠️ Failed to interrupt quest log:', err);
  }
};

/**
 * Queue a quest log entry locally for later sync
 */
const queuePendingQuestLog = async (entry: Omit<QuestLogEntry, 'id'>): Promise<void> => {
  try {
    const existing = await AsyncStorage.getItem(STORAGE_KEYS.PENDING_QUEST_LOGS);
    const queue: Omit<QuestLogEntry, 'id'>[] = existing ? JSON.parse(existing) : [];
    queue.push({ ...entry, loggedAt: new Date().toISOString() });
    await AsyncStorage.setItem(STORAGE_KEYS.PENDING_QUEST_LOGS, JSON.stringify(queue));
  } catch {
    // Silent fail
  }
};

/**
 * Process any pending quest logs (called when connectivity is restored)
 */
export const processPendingQuestLogs = async (): Promise<number> => {
  const userId = await getCurrentUserId();
  if (!userId) return 0;

  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.PENDING_QUEST_LOGS);
    if (!data) return 0;

    const queue: Omit<QuestLogEntry, 'id'>[] = JSON.parse(data);
    if (queue.length === 0) return 0;

    let synced = 0;
    const remaining: Omit<QuestLogEntry, 'id'>[] = [];

    for (const entry of queue) {
      try {
        const { error } = await db.from('quest_logs').insert({
          user_id: userId,
          quest_id: entry.questId,
          segment_number: entry.segmentNumber,
          steps_in_segment: entry.stepsInSegment,
          distance_in_segment: entry.distanceInSegment,
          xp_earned_in_segment: entry.xpEarnedInSegment,
          latitude: entry.latitude,
          longitude: entry.longitude,
          status: entry.status,
          metadata: entry.metadata || {},
          logged_at: entry.loggedAt,
        });

        if (!error) synced++;
        else remaining.push(entry);
      } catch {
        remaining.push(entry);
      }
    }

    await AsyncStorage.setItem(
      STORAGE_KEYS.PENDING_QUEST_LOGS,
      JSON.stringify(remaining)
    );

    if (synced > 0) {
      console.log(`✅ Processed ${synced} pending quest logs`);
    }
    return synced;
  } catch {
    return 0;
  }
};

// ============================================================================
// 3.5 MISSION SNAPSHOT (for precise crash recovery)
// ============================================================================

/**
 * Save a snapshot of the active mission for precise recovery
 */
const saveMissionSnapshot = async (
  questId: string,
  snapshot: {
    title?: string;
    vibe?: string;
    stepTarget?: number;
    currentSteps?: number;
    destinationType?: string;
    poiName?: string;
    latitude?: number;
    longitude?: number;
  }
): Promise<void> => {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEYS.ACTIVE_MISSION_SNAPSHOT,
      JSON.stringify({
        questId,
        ...snapshot,
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Non-critical
  }
};

/**
 * Get the saved mission snapshot
 */
export const getMissionSnapshot = async (): Promise<{
  questId: string;
  title?: string;
  vibe?: string;
  stepTarget?: number;
  currentSteps?: number;
  destinationType?: string;
  poiName?: string;
  latitude?: number;
  longitude?: number;
  savedAt?: string;
} | null> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_MISSION_SNAPSHOT);
    if (!data) return null;
    return JSON.parse(data);
  } catch {
    return null;
  }
};

/**
 * Clear the mission snapshot
 */
const clearMissionSnapshot = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_MISSION_SNAPSHOT);
  } catch {
    // Non-critical
  }
};

/**
 * Periodically save the active mission state for crash recovery
 * Call this during active missions (e.g., every segment log)
 */
export const updateActiveMissionSnapshot = async (
  questId: string,
  currentSteps: number,
  latitude?: number,
  longitude?: number,
  additionalData?: Record<string, unknown>
): Promise<void> => {
  try {
    const existing = await getMissionSnapshot();
    const updated = {
      questId,
      ...(existing || {}),
      currentSteps,
      latitude,
      longitude,
      ...(additionalData || {}),
      savedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(
      STORAGE_KEYS.ACTIVE_MISSION_SNAPSHOT,
      JSON.stringify(updated)
    );
  } catch {
    // Non-critical
  }
};

// ============================================================================
// 4. UNFINISHED RECONNAISSANCE (Advanced Conflict Resolution)
// ============================================================================

/**
 * Check for any interrupted quests using multi-layer detection:
 * 1. Local AsyncStorage active quest marker
 * 2. Local mission snapshot for precise state recovery
 * 3. Local segment progress tracking
 * 4. Cloud quest_logs for server-side interrupted status
 *
 * This ensures even if the app was force-killed, we can recover.
 */
export const checkForUnfinishedQuests = async (): Promise<UnfinishedQuest | null> => {
  const userId = await getCurrentUserId();

  // ========================================================================
  // LAYER 1: Check local active quest marker
  // ========================================================================
  const localQuestId = await AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_QUEST_ID);

  // ========================================================================
  // LAYER 2: Check local mission snapshot for precise recovery
  // ========================================================================
  const missionSnapshot = await getMissionSnapshot();

  // ========================================================================
  // LAYER 3: Check local segment progress
  // ========================================================================
  let localSegmentData: { lastSegment: number; totalSteps: number; updatedAt: string } | null = null;
  const effectiveQuestId = localQuestId || missionSnapshot?.questId;
  if (effectiveQuestId) {
    try {
      const segmentMapData = await AsyncStorage.getItem(STORAGE_KEYS.LAST_QUEST_SEGMENT_MAP);
      if (segmentMapData) {
        const segmentMap = JSON.parse(segmentMapData);
        localSegmentData = segmentMap[effectiveQuestId] || null;
      }
    } catch {
      // Ignore
    }
  }

  // ========================================================================
  // LAYER 4: For guests, use local data only
  // ========================================================================
  if (!userId) {
    if (effectiveQuestId) {
      const recoveredState = missionSnapshot ? {
        missionTitle: missionSnapshot.title,
        missionVibe: missionSnapshot.vibe,
        stepTarget: missionSnapshot.stepTarget,
        stepsCompleted: missionSnapshot.currentSteps,
        destinationType: missionSnapshot.destinationType,
        poiName: missionSnapshot.poiName,
        savedAt: missionSnapshot.savedAt,
      } : null;

      return {
        questId: effectiveQuestId,
        lastSegment: localSegmentData?.lastSegment ?? 0,
        totalSteps: localSegmentData?.totalSteps ?? missionSnapshot?.currentSteps ?? 0,
        totalDistance: 0,
        lastLatitude: missionSnapshot?.latitude,
        lastLongitude: missionSnapshot?.longitude,
        lastLoggedAt: localSegmentData?.updatedAt ?? missionSnapshot?.savedAt ?? new Date().toISOString(),
        recoveredState: recoveredState,
      };
    }
    return null;
  }

  // ========================================================================
  // LAYER 5: Cloud-based detection (for authenticated users)
  // ========================================================================
  try {
    // Query for interrupted quests from DB
    const { data, error } = await db
      .from('quest_logs')
      .select('quest_id, segment_number, steps_in_segment, distance_in_segment, latitude, longitude, logged_at, metadata')
      .eq('user_id', userId)
      .eq('status', 'interrupted')
      .order('logged_at', { ascending: false })
      .limit(10);

    // ========================================================================
    // CONFLICT RESOLUTION: Merge local + cloud data
    // ========================================================================
    if (error || !data || data.length === 0) {
      // No cloud interrupted quests — check local state
      if (effectiveQuestId) {
        const recoveredState = missionSnapshot ? {
          missionTitle: missionSnapshot.title,
          missionVibe: missionSnapshot.vibe,
          stepTarget: missionSnapshot.stepTarget,
          stepsCompleted: missionSnapshot.currentSteps,
          destinationType: missionSnapshot.destinationType,
          poiName: missionSnapshot.poiName,
          savedAt: missionSnapshot.savedAt,
        } : null;

        // Local-only interrupted quest detected (app was force-killed)
        return {
          questId: effectiveQuestId,
          lastSegment: localSegmentData?.lastSegment ?? 0,
          totalSteps: localSegmentData?.totalSteps ?? missionSnapshot?.currentSteps ?? 0,
          totalDistance: 0,
          lastLatitude: missionSnapshot?.latitude,
          lastLongitude: missionSnapshot?.longitude,
          lastLoggedAt: localSegmentData?.updatedAt ?? missionSnapshot?.savedAt ?? new Date().toISOString(),
          recoveredState: recoveredState,
        };
      }

      // No interrupted quests anywhere
      return null;
    }

    // Group cloud data by quest_id and aggregate
    const questMap = new Map<string, UnfinishedQuest>();

    for (const log of data) {
      const existing = questMap.get(log.quest_id);
      if (!existing) {
        questMap.set(log.quest_id, {
          questId: log.quest_id,
          lastSegment: log.segment_number,
          totalSteps: log.steps_in_segment,
          totalDistance: log.distance_in_segment,
          lastLatitude: log.latitude,
          lastLongitude: log.longitude,
          lastLoggedAt: log.logged_at,
          metadata: log.metadata as Record<string, unknown>,
        });
      } else {
        existing.totalSteps += log.steps_in_segment;
        existing.totalDistance += log.distance_in_segment;
        if (log.segment_number > existing.lastSegment) {
          existing.lastSegment = log.segment_number;
          existing.lastLatitude = log.latitude;
          existing.lastLongitude = log.longitude;
          existing.lastLoggedAt = log.logged_at;
        }
      }
    }

    // Get the most recent interrupted quest from cloud
    const cloudQuest = Array.from(questMap.values())[0];
    if (!cloudQuest) return null;

    // ========================================================================
    // MERGE: Enhance cloud data with local snapshot if matching quest
    // ========================================================================
    if (missionSnapshot && missionSnapshot.questId === cloudQuest.questId) {
      cloudQuest.recoveredState = {
        missionTitle: missionSnapshot.title,
        missionVibe: missionSnapshot.vibe,
        stepTarget: missionSnapshot.stepTarget,
        stepsCompleted: missionSnapshot.currentSteps,
        destinationType: missionSnapshot.destinationType,
        poiName: missionSnapshot.poiName,
        savedAt: missionSnapshot.savedAt,
      };

      // Use the more recent data between local and cloud
      if (localSegmentData) {
        cloudQuest.totalSteps = Math.max(cloudQuest.totalSteps, localSegmentData.totalSteps);
        cloudQuest.lastSegment = Math.max(cloudQuest.lastSegment, localSegmentData.lastSegment);
      }

      // Use snapshot coordinates if cloud doesn't have them
      if (!cloudQuest.lastLatitude && missionSnapshot.latitude) {
        cloudQuest.lastLatitude = missionSnapshot.latitude;
        cloudQuest.lastLongitude = missionSnapshot.longitude;
      }
    } else if (missionSnapshot) {
      // Local snapshot is for a different quest — use the more recent one
      const cloudDate = new Date(cloudQuest.lastLoggedAt).getTime();
      const localDate = missionSnapshot.savedAt
        ? new Date(missionSnapshot.savedAt).getTime()
        : 0;

      if (localDate > cloudDate) {
        // Local quest is more recent
        return {
          questId: missionSnapshot.questId,
          lastSegment: localSegmentData?.lastSegment ?? 0,
          totalSteps: localSegmentData?.totalSteps ?? missionSnapshot.currentSteps ?? 0,
          totalDistance: 0,
          lastLatitude: missionSnapshot.latitude,
          lastLongitude: missionSnapshot.longitude,
          lastLoggedAt: missionSnapshot.savedAt ?? new Date().toISOString(),
          recoveredState: {
            missionTitle: missionSnapshot.title,
            missionVibe: missionSnapshot.vibe,
            stepTarget: missionSnapshot.stepTarget,
            stepsCompleted: missionSnapshot.currentSteps,
            destinationType: missionSnapshot.destinationType,
            poiName: missionSnapshot.poiName,
            savedAt: missionSnapshot.savedAt,
          },
        };
      }
    }

    return cloudQuest;
  } catch (err) {
    console.warn('⚠️ Error checking for unfinished quests:', err);

    // Fallback to local data on error
    if (effectiveQuestId) {
      return {
        questId: effectiveQuestId,
        lastSegment: localSegmentData?.lastSegment ?? 0,
        totalSteps: localSegmentData?.totalSteps ?? missionSnapshot?.currentSteps ?? 0,
        totalDistance: 0,
        lastLoggedAt: localSegmentData?.updatedAt ?? new Date().toISOString(),
        recoveredState: missionSnapshot ? {
          missionTitle: missionSnapshot.title,
          missionVibe: missionSnapshot.vibe,
          stepTarget: missionSnapshot.stepTarget,
          stepsCompleted: missionSnapshot.currentSteps,
          destinationType: missionSnapshot.destinationType,
          poiName: missionSnapshot.poiName,
          savedAt: missionSnapshot.savedAt,
        } : null,
      };
    }

    return null;
  }
};

/**
 * Resume an interrupted quest
 */
export const resumeQuestLog = async (questId: string): Promise<void> => {
  const userId = await getCurrentUserId();

  // Set as active quest locally
  await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_QUEST_ID, questId);

  if (!userId) return;

  try {
    // Mark interrupted segments as resumed
    await db
      .from('quest_logs')
      .update({ status: 'resumed' })
      .eq('user_id', userId)
      .eq('quest_id', questId)
      .eq('status', 'interrupted');

    console.log('✅ Quest resumed:', questId);
  } catch (err) {
    console.warn('⚠️ Failed to resume quest:', err);
  }
};

/**
 * Dismiss an interrupted quest (user chose not to resume)
 */
export const dismissUnfinishedQuest = async (questId: string): Promise<void> => {
  const userId = await getCurrentUserId();

  // Clear all local markers
  await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_QUEST_ID);
  await clearMissionSnapshot();

  // Clean up segment tracking for this quest
  try {
    const segmentMapData = await AsyncStorage.getItem(STORAGE_KEYS.LAST_QUEST_SEGMENT_MAP);
    if (segmentMapData) {
      const segmentMap = JSON.parse(segmentMapData);
      delete segmentMap[questId];
      await AsyncStorage.setItem(STORAGE_KEYS.LAST_QUEST_SEGMENT_MAP, JSON.stringify(segmentMap));
    }
  } catch {
    // Non-critical
  }

  if (!userId) return;

  try {
    // Mark as completed (abandoned)
    await db
      .from('quest_logs')
      .update({ status: 'completed', metadata: { abandoned: true } })
      .eq('user_id', userId)
      .eq('quest_id', questId)
      .eq('status', 'interrupted');
  } catch {
    // Non-critical
  }
};

// ============================================================================
// 5. BACKGROUND HEARTBEAT
// ============================================================================

/**
 * Send a heartbeat to the server with latest step count and distance
 */
export const sendHeartbeat = async (
  steps: number,
  distance: number
): Promise<boolean> => {
  // Save locally
  const heartbeat: HeartbeatData = {
    steps,
    distance,
    timestamp: new Date().toISOString(),
  };
  await AsyncStorage.setItem(STORAGE_KEYS.LAST_HEARTBEAT, JSON.stringify(heartbeat));

  const userId = await getCurrentUserId();
  if (!userId) return true; // Local save is fine for guests

  try {
    const { error } = await db
      .from('player_profiles')
      .update({
        last_heartbeat_at: heartbeat.timestamp,
        last_heartbeat_steps: steps,
        last_heartbeat_distance: distance,
        last_active_at: heartbeat.timestamp,
      })
      .eq('id', userId);

    if (error) {
      console.warn('⚠️ Heartbeat sync failed:', error);
      return false;
    }

    return true;
  } catch {
    return false;
  }
};

/**
 * Get the last heartbeat data
 */
export const getLastHeartbeat = async (): Promise<HeartbeatData | null> => {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEYS.LAST_HEARTBEAT);
    if (data) return JSON.parse(data);
  } catch {
    // Ignore
  }
  return null;
};

// ============================================================================
// 6. CLOUD STATS (for HUD)
// ============================================================================

/**
 * Get player stats from cloud for the stats bar
 * Returns computed level and XP from historical data
 */
export const getCloudPlayerStats = async (): Promise<{
  totalSteps: number;
  totalDistance: number;
  level: number;
  totalXP: number;
  currentXP: number;
  questsCompleted: number;
} | null> => {
  const userId = await getCurrentUserId();
  if (!userId) return null;

  try {
    const { data, error } = await db
      .from('player_profiles')
      .select('total_steps, total_distance, level, total_xp, current_xp, quests_completed')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) return null;

    return {
      totalSteps: Number(data.total_steps) || 0,
      totalDistance: Number(data.total_distance) || 0,
      level: data.level || 1,
      totalXP: data.total_xp || 0,
      currentXP: data.current_xp || 0,
      questsCompleted: data.quests_completed || 0,
    };
  } catch {
    return null;
  }
};
