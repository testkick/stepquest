/**
 * Cloud Logger — Supabase-backed telemetry for quest searches,
 * generated quests, and health metrics.
 *
 * All writes are fire-and-forget: failures are logged but never
 * surface to the user. Every row is tagged with the MAID (Mobile
 * Anonymous ID) so data is attributable even before sign-in.
 *
 * When an authenticated user is available their `user_id` is
 * attached automatically.
 */

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { db } from '@/lib/db';
import { getMAID } from '@/services/maid';
import { getCachedIDFA } from '@/services/idfaService';

// ============================================================================
// Helpers
// ============================================================================

const getCurrentUserId = async (): Promise<string | null> => {
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
};

// ============================================================================
// Quest Search Logging
// ============================================================================

export interface QuestSearchLog {
  latitude: number;
  longitude: number;
  context?: string; // environment type: urban, park, etc.
  vibe?: string; // chill | discovery | workout
  resultsCount?: number;
}

/**
 * Log a quest/area search event to Supabase.
 * Called when the operative triggers "Scan Area" on the map.
 */
export const logQuestSearch = async (entry: QuestSearchLog): Promise<void> => {
  if (!isSupabaseConfigured) return;

  try {
    const [deviceId, userId] = await Promise.all([getMAID(), getCurrentUserId()]);

    const { error } = await db.from('quest_searches').insert({
      user_id: userId,
      device_id: deviceId,
      search_latitude: entry.latitude,
      search_longitude: entry.longitude,
      search_context: entry.context ?? null,
      vibe: entry.vibe ?? null,
      results_count: entry.resultsCount ?? null,
    });

    if (error) {
      console.warn('[CloudLogger] quest_searches insert failed:', error.message);
    }
  } catch (err) {
    console.warn('[CloudLogger] logQuestSearch error:', err);
  }
};

// ============================================================================
// Generated Quest Logging
// ============================================================================

export interface QuestGeneratedLog {
  title: string;
  vibe?: string;
  destinationType?: string;
  poiName?: string;
  poiPlaceId?: string;
  environmentType?: string;
  stepTarget?: number;
  latitude?: number;
  longitude?: number;
}

/**
 * Log a newly-generated quest to Supabase.
 * Called when the AI mission generator produces a mission.
 */
export const logQuestGenerated = async (entry: QuestGeneratedLog): Promise<void> => {
  if (!isSupabaseConfigured) return;

  try {
    const [deviceId, userId] = await Promise.all([getMAID(), getCurrentUserId()]);

    const { error } = await db.from('quest_generated').insert({
      user_id: userId,
      device_id: deviceId,
      quest_title: entry.title,
      quest_vibe: entry.vibe ?? null,
      destination_type: entry.destinationType ?? null,
      poi_name: entry.poiName ?? null,
      poi_place_id: entry.poiPlaceId ?? null,
      environment_type: entry.environmentType ?? null,
      step_target: entry.stepTarget ?? null,
      latitude: entry.latitude ?? null,
      longitude: entry.longitude ?? null,
    });

    if (error) {
      console.warn('[CloudLogger] quest_generated insert failed:', error.message);
    }
  } catch (err) {
    console.warn('[CloudLogger] logQuestGenerated error:', err);
  }
};

// ============================================================================
// Health Metrics Logging
// ============================================================================

export interface HealthMetricsLog {
  steps: number;
  distanceKm: number;
  calories: number;
  metricDate: string; // YYYY-MM-DD
}

/**
 * Upsert today's health metrics to Supabase.
 * Uses ON CONFLICT on (device_id, metric_date) so repeated syncs
 * simply update the row rather than creating duplicates.
 */
export const logHealthMetrics = async (entry: HealthMetricsLog): Promise<void> => {
  if (!isSupabaseConfigured) return;

  try {
    const [deviceId, userId] = await Promise.all([getMAID(), getCurrentUserId()]);

    // Attach cached IDFA if available (primary persistent identifier when authorized)
    const idfa = getCachedIDFA();

    const { error } = await db.from('health_metrics').upsert(
      {
        user_id: userId,
        device_id: deviceId,
        steps: entry.steps,
        distance_km: entry.distanceKm,
        calories: entry.calories,
        metric_date: entry.metricDate,
        synced_at: new Date().toISOString(),
        idfa: idfa || null,
      },
      {
        onConflict: 'device_id,metric_date',
      }
    );

    if (error) {
      console.warn('[CloudLogger] health_metrics upsert failed:', error.message);
    }
  } catch (err) {
    console.warn('[CloudLogger] logHealthMetrics error:', err);
  }
};

// ============================================================================
// Fetch anonymous missions via MAID (for Journal Field Reports)
// ============================================================================

/**
 * Retrieve the last N missions for the current device (via MAID).
 * Used in the Journal for anonymous operatives to show recent Field Reports.
 */
export const getAnonymousMissions = async (
  limit: number = 5
): Promise<
  Array<{
    id: string;
    title: string;
    description: string | null;
    vibe: string;
    step_target: number;
    steps_completed: number;
    reward_text: string | null;
    started_at: string | null;
    completed_at: string;
    duration_minutes: number;
    poi_name: string | null;
    poi_address: string | null;
    destination_type: string | null;
    destination_narrative: string | null;
    environment_type: string | null;
    completion_type: string | null;
    device_id: string | null;
  }>
> => {
  if (!isSupabaseConfigured) return [];

  try {
    const deviceId = await getMAID();

    const { data, error } = await db
      .from('missions')
      .select(
        'id, title, description, vibe, step_target, steps_completed, reward_text, started_at, completed_at, duration_minutes, poi_name, poi_address, destination_type, destination_narrative, environment_type, completion_type, device_id'
      )
      .eq('device_id', deviceId)
      .order('completed_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.warn('[CloudLogger] getAnonymousMissions failed:', error.message);
      return [];
    }

    return data ?? [];
  } catch (err) {
    console.warn('[CloudLogger] getAnonymousMissions error:', err);
    return [];
  }
};

/**
 * Retrieve the full mission history for an authenticated user.
 * Used in the Journal for verified operatives.
 */
export const getAuthenticatedMissions = async (): Promise<
  Array<{
    id: string;
    title: string;
    description: string | null;
    vibe: string;
    step_target: number;
    steps_completed: number;
    reward_text: string | null;
    started_at: string | null;
    completed_at: string;
    duration_minutes: number;
    poi_name: string | null;
    poi_address: string | null;
    destination_type: string | null;
    destination_narrative: string | null;
    environment_type: string | null;
    completion_type: string | null;
    device_id: string | null;
  }>
> => {
  if (!isSupabaseConfigured) return [];

  try {
    const userId = await getCurrentUserId();
    if (!userId) return [];

    const { data, error } = await db
      .from('missions')
      .select(
        'id, title, description, vibe, step_target, steps_completed, reward_text, started_at, completed_at, duration_minutes, poi_name, poi_address, destination_type, destination_narrative, environment_type, completion_type, device_id'
      )
      .eq('user_id', userId)
      .order('completed_at', { ascending: false });

    if (error) {
      console.warn('[CloudLogger] getAuthenticatedMissions failed:', error.message);
      return [];
    }

    return data ?? [];
  } catch (err) {
    console.warn('[CloudLogger] getAuthenticatedMissions error:', err);
    return [];
  }
};

/**
 * Fetch health metric history for a device (anonymous) or user (authenticated).
 */
export const getHealthMetricsHistory = async (
  days: number = 7
): Promise<
  Array<{
    metric_date: string;
    steps: number;
    distance_km: number;
    calories: number;
  }>
> => {
  if (!isSupabaseConfigured) return [];

  try {
    const [deviceId, userId] = await Promise.all([getMAID(), getCurrentUserId()]);
    const sinceDate = new Date();
    sinceDate.setDate(sinceDate.getDate() - days);
    const sinceDateStr = sinceDate.toISOString().split('T')[0];

    let query = db
      .from('health_metrics')
      .select('metric_date, steps, distance_km, calories')
      .gte('metric_date', sinceDateStr)
      .order('metric_date', { ascending: false });

    if (userId) {
      query = query.eq('user_id', userId);
    } else {
      query = query.eq('device_id', deviceId);
    }

    const { data, error } = await query;

    if (error) {
      console.warn('[CloudLogger] getHealthMetricsHistory failed:', error.message);
      return [];
    }

    return data ?? [];
  } catch (err) {
    console.warn('[CloudLogger] getHealthMetricsHistory error:', err);
    return [];
  }
};
