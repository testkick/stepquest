/**
 * Passive XP Service
 * Foreground Catch-up system for awarding XP based on steps taken
 * while the app was in the background.
 *
 * Features:
 * - Conversion rate: 100 steps = 1 XP
 * - Distance & calorie tracking from HealthKit/Google Fit
 * - Step counter reset detection (device reboots)
 * - Minimum background time threshold (60s) to avoid quick-switch triggers
 * - Daily activity recording for streak calculations
 * - Cloud sync via Supabase
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from '@/lib/db';

// Storage keys
const STORAGE_KEY_LAST_STEPS = '@passive_xp_last_steps';
const STORAGE_KEY_LAST_SYNC_TIME = '@passive_xp_last_sync';
const STORAGE_KEY_SESSION_START_STEPS = '@passive_xp_session_start';
const STORAGE_KEY_BACKGROUND_TIMESTAMP = '@passive_xp_bg_timestamp';
const STORAGE_KEY_ACCUMULATED_XP = '@passive_xp_accumulated';
const STORAGE_KEY_ACCUMULATED_STEPS = '@passive_xp_accumulated_steps';
const STORAGE_KEY_LAST_AWARD_DATE = '@passive_xp_last_award_date';

// Conversion rate: 100 steps = 1 XP
const STEPS_PER_XP = 100;

// Minimum time in background before triggering summary (60 seconds)
const MIN_BACKGROUND_TIME_MS = 60 * 1000;

// Maximum credible step delta per hour (sanity check: ~12000 steps/hr max)
const MAX_STEPS_PER_HOUR = 12000;

// Step length for distance estimation (meters)
const STEP_LENGTH_METERS = 0.762;

// Calories per step (rough estimate)
const CALORIES_PER_STEP = 0.04;

export interface PassiveXPData {
  stepsWhileAway: number;
  distanceWhileAway: number; // in kilometers
  caloriesWhileAway: number;
  xpEarned: number;
  lastSyncTime: number;
  sessionDuration: number; // in milliseconds
}

export interface HealthSnapshot {
  steps: number;
  distance: number; // km
  calories: number;
}

/**
 * Store current step count and timestamp when app goes to background
 */
export async function storeStepsOnBackground(
  steps: number,
  healthSnapshot?: HealthSnapshot
): Promise<void> {
  try {
    const now = Date.now();
    const pairs: [string, string][] = [
      [STORAGE_KEY_LAST_STEPS, steps.toString()],
      [STORAGE_KEY_LAST_SYNC_TIME, now.toString()],
      [STORAGE_KEY_BACKGROUND_TIMESTAMP, now.toString()],
    ];

    await AsyncStorage.multiSet(pairs);
    console.log('📦 Stored steps on background:', steps, 'at', new Date(now).toLocaleTimeString());
  } catch (error) {
    console.error('❌ Error storing steps:', error);
  }
}

/**
 * Store session start steps when app comes to foreground
 */
export async function storeSessionStartSteps(steps: number): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_SESSION_START_STEPS, steps.toString());
    console.log('📦 Stored session start steps:', steps);
  } catch (error) {
    console.error('❌ Error storing session start steps:', error);
  }
}

/**
 * Get session start steps
 */
export async function getSessionStartSteps(): Promise<number> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY_SESSION_START_STEPS);
    return stored ? parseInt(stored, 10) : 0;
  } catch (error) {
    console.error('❌ Error getting session start steps:', error);
    return 0;
  }
}

/**
 * Detect if the step counter was reset (device reboot, sensor reset)
 * If current steps < stored steps, the counter was likely reset
 */
function detectStepCounterReset(currentSteps: number, lastSteps: number): boolean {
  if (currentSteps < lastSteps) {
    console.warn('⚠️ Step counter reset detected:', {
      current: currentSteps,
      previous: lastSteps,
      delta: currentSteps - lastSteps,
    });
    return true;
  }
  return false;
}

/**
 * Validate step delta against maximum credible rate
 */
function validateStepDelta(stepDelta: number, durationMs: number): number {
  if (stepDelta <= 0) return 0;

  const hours = durationMs / (1000 * 60 * 60);
  if (hours <= 0) return stepDelta;

  const maxCredibleSteps = Math.ceil(MAX_STEPS_PER_HOUR * hours);

  if (stepDelta > maxCredibleSteps) {
    console.warn('⚠️ Step delta exceeds credible rate, capping:', {
      reported: stepDelta,
      maxCredible: maxCredibleSteps,
      hours: hours.toFixed(1),
    });
    return maxCredibleSteps;
  }

  return stepDelta;
}

/**
 * Calculate passive XP earned while app was in background
 * Includes distance and calorie estimation
 */
export async function calculatePassiveXP(
  currentSteps: number,
  healthSnapshot?: HealthSnapshot
): Promise<PassiveXPData | null> {
  try {
    const keys = await AsyncStorage.multiGet([
      STORAGE_KEY_LAST_STEPS,
      STORAGE_KEY_LAST_SYNC_TIME,
      STORAGE_KEY_BACKGROUND_TIMESTAMP,
    ]);

    const lastSteps = keys[0][1] ? parseInt(keys[0][1], 10) : null;
    const lastSyncTime = keys[1][1] ? parseInt(keys[1][1], 10) : null;
    const bgTimestamp = keys[2][1] ? parseInt(keys[2][1], 10) : null;

    // If no previous data, this is first launch
    if (lastSteps === null || lastSyncTime === null) {
      console.log('📱 First launch - no passive XP to calculate');
      return null;
    }

    const now = Date.now();
    const sessionDuration = now - lastSyncTime;
    const backgroundDuration = bgTimestamp ? now - bgTimestamp : sessionDuration;

    // Minimum background time check - avoid triggering for quick app switches
    if (backgroundDuration < MIN_BACKGROUND_TIME_MS) {
      console.log('⏱️ Background duration too short, skipping:', {
        duration: `${(backgroundDuration / 1000).toFixed(0)}s`,
        minimum: `${(MIN_BACKGROUND_TIME_MS / 1000).toFixed(0)}s`,
      });
      return null;
    }

    // Detect step counter reset (device reboot)
    const isReset = detectStepCounterReset(currentSteps, lastSteps);

    let stepsWhileAway: number;
    if (isReset) {
      // After a reset, currentSteps represents steps since reboot
      // Use currentSteps as the delta (best effort)
      stepsWhileAway = currentSteps;
      console.log('🔄 Using post-reset steps as delta:', stepsWhileAway);
    } else {
      stepsWhileAway = Math.max(0, currentSteps - lastSteps);
    }

    // Validate against maximum credible step rate
    stepsWhileAway = validateStepDelta(stepsWhileAway, backgroundDuration);

    // Calculate distance and calories
    // Prefer health data if available, otherwise estimate from steps
    let distanceWhileAway: number;
    let caloriesWhileAway: number;

    if (healthSnapshot && healthSnapshot.distance > 0) {
      // Use health data for more accurate distance
      distanceWhileAway = healthSnapshot.distance;
      caloriesWhileAway = healthSnapshot.calories;
    } else {
      // Estimate from steps
      distanceWhileAway = (stepsWhileAway * STEP_LENGTH_METERS) / 1000;
      caloriesWhileAway = Math.round(stepsWhileAway * CALORIES_PER_STEP);
    }

    // Calculate XP (100 steps = 1 XP)
    const xpEarned = Math.floor(stepsWhileAway / STEPS_PER_XP);

    console.log('🎯 Passive XP Calculation:', {
      lastSteps,
      currentSteps,
      stepsWhileAway,
      distanceKm: distanceWhileAway.toFixed(2),
      calories: caloriesWhileAway,
      xpEarned,
      awayDuration: `${(backgroundDuration / 60000).toFixed(1)} minutes`,
      wasReset: isReset,
    });

    return {
      stepsWhileAway,
      distanceWhileAway,
      caloriesWhileAway,
      xpEarned,
      lastSyncTime,
      sessionDuration: backgroundDuration,
    };
  } catch (error) {
    console.error('❌ Error calculating passive XP:', error);
    return null;
  }
}

/**
 * Award passive XP to player profile and record daily activity
 */
export async function awardPassiveXP(
  userId: string,
  xpEarned: number,
  stepsEarned: number,
  distanceEarned: number = 0
): Promise<{ success: boolean; newLevel?: number; oldLevel?: number }> {
  if (xpEarned <= 0) {
    return { success: true };
  }

  try {
    console.log(`🎁 Awarding ${xpEarned} XP, ${stepsEarned} steps, ${distanceEarned.toFixed(2)}km to user ${userId}`);

    // Fetch current profile
    const { data: profile, error: fetchError } = await db
      .from('player_profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (fetchError || !profile) {
      console.error('❌ Failed to fetch profile for passive XP:', fetchError);
      // Store locally for later sync
      await storeAccumulatedXP(xpEarned, stepsEarned);
      return { success: false };
    }

    const oldTotalXP = profile.total_xp || 0;
    const newTotalXP = oldTotalXP + xpEarned;

    // Calculate levels
    const oldLevel = profile.level || 1;
    const newLevel = getLevelFromXP(newTotalXP);

    // Calculate current XP (XP within current level)
    const xpForCurrentLevel = getXPForLevel(newLevel);
    const currentXP = newTotalXP - xpForCurrentLevel;

    // Update profile
    const { error: updateError } = await db
      .from('player_profiles')
      .update({
        total_xp: newTotalXP,
        current_xp: currentXP,
        level: newLevel,
        total_steps: (profile.total_steps || 0) + stepsEarned,
        total_distance: (profile.total_distance || 0) + (distanceEarned * 1000), // Convert km to meters
        last_active_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (updateError) {
      console.error('❌ Failed to update profile with passive XP:', updateError);
      // Store locally for later sync
      await storeAccumulatedXP(xpEarned, stepsEarned);
      return { success: false };
    }

    // Record in daily activity for streak tracking
    await recordDailyActivity(userId, stepsEarned, distanceEarned * 1000, xpEarned);

    // Clear any accumulated offline XP since we synced successfully
    await clearAccumulatedXP();

    console.log('✅ Passive XP awarded successfully:', {
      oldLevel,
      newLevel,
      oldTotalXP,
      newTotalXP,
      currentXP,
    });

    return {
      success: true,
      oldLevel,
      newLevel,
    };
  } catch (error) {
    console.error('❌ Error awarding passive XP:', error);
    // Store locally for later sync
    await storeAccumulatedXP(xpEarned, stepsEarned);
    return { success: false };
  }
}

/**
 * Record daily activity for streak calculations
 */
async function recordDailyActivity(
  userId: string,
  steps: number,
  distanceMeters: number,
  xpEarned: number
): Promise<void> {
  try {
    const today = new Date().toISOString().split('T')[0];

    const { error } = await db.rpc('upsert_daily_activity', {
      p_user_id: userId,
      p_date: today,
      p_quests: 0,
      p_steps: steps,
      p_distance: distanceMeters,
      p_xp: xpEarned,
    });

    if (error) {
      console.error('❌ Failed to record daily activity:', error);
    } else {
      console.log('📊 Daily activity recorded for passive XP');
    }
  } catch (error) {
    console.error('❌ Error recording daily activity:', error);
  }
}

/**
 * Store accumulated XP locally when cloud sync fails
 * Will be synced on next successful connection
 */
async function storeAccumulatedXP(xp: number, steps: number): Promise<void> {
  try {
    const existingXP = await AsyncStorage.getItem(STORAGE_KEY_ACCUMULATED_XP);
    const existingSteps = await AsyncStorage.getItem(STORAGE_KEY_ACCUMULATED_STEPS);

    const totalXP = (existingXP ? parseInt(existingXP, 10) : 0) + xp;
    const totalSteps = (existingSteps ? parseInt(existingSteps, 10) : 0) + steps;

    await AsyncStorage.multiSet([
      [STORAGE_KEY_ACCUMULATED_XP, totalXP.toString()],
      [STORAGE_KEY_ACCUMULATED_STEPS, totalSteps.toString()],
    ]);

    console.log('💾 Stored accumulated XP locally:', { totalXP, totalSteps });
  } catch (error) {
    console.error('❌ Error storing accumulated XP:', error);
  }
}

/**
 * Clear accumulated XP after successful cloud sync
 */
async function clearAccumulatedXP(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      STORAGE_KEY_ACCUMULATED_XP,
      STORAGE_KEY_ACCUMULATED_STEPS,
    ]);
  } catch (error) {
    console.error('❌ Error clearing accumulated XP:', error);
  }
}

/**
 * Sync any accumulated offline XP to the cloud
 * Call this when the app regains connectivity
 */
export async function syncAccumulatedXP(userId: string): Promise<boolean> {
  try {
    const [xpStr, stepsStr] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEY_ACCUMULATED_XP),
      AsyncStorage.getItem(STORAGE_KEY_ACCUMULATED_STEPS),
    ]);

    const accumulatedXP = xpStr ? parseInt(xpStr, 10) : 0;
    const accumulatedSteps = stepsStr ? parseInt(stepsStr, 10) : 0;

    if (accumulatedXP <= 0 && accumulatedSteps <= 0) {
      return true; // Nothing to sync
    }

    console.log('🔄 Syncing accumulated offline XP:', { accumulatedXP, accumulatedSteps });

    const result = await awardPassiveXP(userId, accumulatedXP, accumulatedSteps);
    return result.success;
  } catch (error) {
    console.error('❌ Error syncing accumulated XP:', error);
    return false;
  }
}

/**
 * Calculate level from total XP (matches progression.ts logic)
 */
function getLevelFromXP(totalXP: number): number {
  const MAX_LEVEL = 100;
  let level = 1;

  while (level < MAX_LEVEL) {
    const xpForNext = getXPForLevel(level + 1);
    if (totalXP < xpForNext) break;
    level++;
  }

  return level;
}

/**
 * Calculate XP required for a specific level (matches progression.ts logic)
 */
function getXPForLevel(level: number): number {
  if (level <= 1) return 0;

  const BASE_XP_PER_LEVEL = 100;
  const XP_GROWTH_RATE = 1.15;
  let totalXP = 0;

  for (let i = 2; i <= level; i++) {
    totalXP += Math.floor(BASE_XP_PER_LEVEL * Math.pow(XP_GROWTH_RATE, i - 2));
  }

  return totalXP;
}

/**
 * Calculate XP from step delta during active session
 */
export function calculateLiveXP(stepsDelta: number): number {
  return Math.floor(stepsDelta / STEPS_PER_XP);
}

/**
 * Clear all passive XP storage (for testing/debugging)
 */
export async function clearPassiveXPStorage(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([
      STORAGE_KEY_LAST_STEPS,
      STORAGE_KEY_LAST_SYNC_TIME,
      STORAGE_KEY_SESSION_START_STEPS,
      STORAGE_KEY_BACKGROUND_TIMESTAMP,
      STORAGE_KEY_ACCUMULATED_XP,
      STORAGE_KEY_ACCUMULATED_STEPS,
      STORAGE_KEY_LAST_AWARD_DATE,
    ]);
    console.log('🧹 Cleared passive XP storage');
  } catch (error) {
    console.error('❌ Error clearing storage:', error);
  }
}
