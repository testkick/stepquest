/**
 * Progression Service
 * Handles XP calculations, leveling, profile management, and quest recording
 */

import { db } from '@/lib/db';
import {
  PlayerProfile,
  QuestRecord,
  XPCalculation,
  LevelUpData,
  StreakData,
  LEVEL_PROGRESSION,
  getXPForLevel,
  getLevelFromXP,
  getLevelTitle,
} from '@/types/progression';
import { CompletedMission, RouteCoordinate } from '@/types/mission';

/**
 * Calculate XP earned from a completed quest
 */
export function calculateQuestXP(
  distanceMeters: number,
  isNewDiscovery: boolean,
  streakDays: number
): XPCalculation {
  const { BASE_XP_PER_QUEST, XP_PER_KM, NEW_DISCOVERY_BONUS } = LEVEL_PROGRESSION;

  // Base XP for completing quest
  const baseXP = BASE_XP_PER_QUEST;

  // Distance bonus (XP per kilometer)
  const distanceKm = distanceMeters / 1000;
  const distanceBonus = Math.floor(distanceKm * XP_PER_KM);

  // Discovery bonus
  const discoveryBonus = isNewDiscovery ? NEW_DISCOVERY_BONUS : 0;

  // Streak bonus calculation
  let streakMultiplier = 1.0;
  if (streakDays >= LEVEL_PROGRESSION.STREAK_BONUS_START) {
    const bonusDays = streakDays - LEVEL_PROGRESSION.STREAK_BONUS_START;
    streakMultiplier = Math.min(
      1.0 + bonusDays * LEVEL_PROGRESSION.STREAK_BONUS_RATE,
      LEVEL_PROGRESSION.STREAK_BONUS_MAX
    );
  }

  const streakBonus = Math.floor((baseXP + distanceBonus + discoveryBonus) * (streakMultiplier - 1));

  const totalXP = baseXP + distanceBonus + discoveryBonus + streakBonus;

  return {
    baseXP,
    distanceBonus,
    discoveryBonus,
    streakBonus,
    totalXP,
    leveledUp: false, // Will be determined after adding to profile
  };
}

/**
 * Check if player leveled up and get level-up data
 */
export function checkLevelUp(
  oldTotalXP: number,
  newTotalXP: number
): LevelUpData | null {
  const oldLevel = getLevelFromXP(oldTotalXP);
  const newLevel = getLevelFromXP(newTotalXP);

  if (newLevel > oldLevel) {
    return {
      oldLevel,
      newLevel,
      newTitle: getLevelTitle(newLevel),
      unlocks: getUnlocksForLevel(newLevel),
      totalXP: newTotalXP,
    };
  }

  return null;
}

/**
 * Get features unlocked at specific level
 */
function getUnlocksForLevel(level: number): string[] {
  const unlocks: string[] = [];

  if (level === 5) unlocks.push('🎯 Quest Difficulty Preferences');
  if (level === 10) unlocks.push('📊 Advanced Statistics');
  if (level === 15) unlocks.push('🗺️ Route History Export');
  if (level === 20) unlocks.push('👥 Friend Leaderboards');
  if (level === 25) unlocks.push('🎨 Custom Avatar Frames');
  if (level === 30) unlocks.push('⚡ Power-Up Quests');
  if (level === 40) unlocks.push('🏆 Achievement Badges');
  if (level === 50) unlocks.push('🌟 Legend Status');
  if (level === 75) unlocks.push('👑 Elite Explorer Perks');
  if (level === 100) unlocks.push('🎊 Max Level Rewards');

  return unlocks;
}

/**
 * Get or create player profile
 */
export async function getOrCreatePlayerProfile(
  userId: string,
  username?: string
): Promise<PlayerProfile | null> {
  try {
    // Try to fetch existing profile
    const { data: existing, error: fetchError } = await db
      .from('player_profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (existing) {
      return mapDatabaseToProfile(existing);
    }

    // Create new profile if doesn't exist (upsert guards against race-condition duplicates)
    if (fetchError?.code === 'PGRST116') {
      const newProfile = {
        id: userId,
        username: username || `Explorer${userId.slice(0, 6)}`,
        level: 1,
        current_xp: 0,
        total_xp: 0,
      };

      const { data: created, error: createError } = await db
        .from('player_profiles')
        .upsert(newProfile, { onConflict: 'id', ignoreDuplicates: false })
        .select()
        .single();

      if (createError) {
        console.error('❌ Failed to create player profile:', createError);
        return null;
      }

      return mapDatabaseToProfile(created);
    }

    console.error('❌ Failed to fetch player profile:', fetchError);
    return null;
  } catch (error) {
    console.error('❌ Error in getOrCreatePlayerProfile:', error);
    return null;
  }
}

/**
 * Map database record to PlayerProfile type
 */
function mapDatabaseToProfile(data: any): PlayerProfile {
  return {
    id: data.id,
    username: data.username,
    level: data.level,
    currentXP: data.current_xp,
    totalXP: data.total_xp,
    createdAt: data.created_at,
    lastActiveAt: data.last_active_at,
    avatarUrl: data.avatar_url,
    title: data.title,
    stats: {
      totalDistance: data.total_distance,
      totalSteps: data.total_steps,
      questsCompleted: data.quests_completed,
      currentStreak: data.current_streak,
      longestStreak: data.longest_streak,
      totalPlayTime: data.total_play_time,
      placesDiscovered: data.places_discovered,
      chillQuestsCompleted: data.chill_quests_completed,
      discoveryQuestsCompleted: data.discovery_quests_completed,
      workoutQuestsCompleted: data.workout_quests_completed,
    },
  };
}

/**
 * Record completed quest and update profile
 */
export async function recordCompletedQuest(
  userId: string,
  mission: CompletedMission,
  routeCoordinates: RouteCoordinate[],
  xpEarned: number,
  levelBefore: number,
  levelAfter: number,
  missionBriefing?: string,
  completionStory?: string
): Promise<QuestRecord | null> {
  try {
    // Convert route to GeoJSON LineString
    const routeGeoJSON = {
      type: 'LineString',
      coordinates: routeCoordinates.map(coord => [coord.longitude, coord.latitude]),
    };

    // Get start and end locations
    const startLocation = routeCoordinates.length > 0
      ? { lat: routeCoordinates[0].latitude, lng: routeCoordinates[0].longitude }
      : { lat: 0, lng: 0 };

    const endLocation = routeCoordinates.length > 0
      ? {
          lat: routeCoordinates[routeCoordinates.length - 1].latitude,
          lng: routeCoordinates[routeCoordinates.length - 1].longitude,
        }
      : { lat: 0, lng: 0 };

    // Calculate distance from route
    const distanceMeters = calculateRouteDistance(routeCoordinates);

    const questRecord = {
      user_id: userId,
      quest_id: mission.id,
      title: mission.title,
      description: mission.description,
      vibe: mission.vibe,
      duration_minutes: mission.durationMinutes,
      distance: distanceMeters,
      steps: mission.stepsCompleted,
      xp_earned: xpEarned,
      level_before: levelBefore,
      level_after: levelAfter,
      route_geojson: routeGeoJSON,
      start_location: startLocation,
      end_location: endLocation,
      is_new_discovery: false, // Set based on actual discovery logic
      mission_briefing: missionBriefing,
      completion_story: completionStory,
    };

    const { data, error } = await db
      .from('quest_history')
      .insert(questRecord)
      .select()
      .single();

    if (error) {
      console.error('❌ Failed to record quest:', error);
      return null;
    }

    // Update daily activity
    await db.rpc('upsert_daily_activity', {
      p_user_id: userId,
      p_date: new Date().toISOString().split('T')[0],
      p_quests: 1,
      p_steps: mission.stepsCompleted,
      p_distance: distanceMeters,
      p_xp: xpEarned,
    });

    return data;
  } catch (error) {
    console.error('❌ Error recording quest:', error);
    return null;
  }
}

/**
 * Calculate total distance from route coordinates
 */
function calculateRouteDistance(coordinates: RouteCoordinate[]): number {
  if (coordinates.length < 2) return 0;

  let totalDistance = 0;

  for (let i = 1; i < coordinates.length; i++) {
    const prev = coordinates[i - 1];
    const curr = coordinates[i];
    totalDistance += getDistanceBetweenPoints(
      prev.latitude,
      prev.longitude,
      curr.latitude,
      curr.longitude
    );
  }

  return totalDistance;
}

/**
 * Calculate distance between two GPS points (Haversine formula)
 */
function getDistanceBetweenPoints(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth's radius in meters
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
    Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(degrees: number): number {
  return degrees * (Math.PI / 180);
}

/**
 * Calculate current streak for user
 */
export async function calculateCurrentStreak(userId: string): Promise<StreakData> {
  try {
    const { data, error } = await db.rpc('calculate_streak', {
      p_user_id: userId,
    });

    if (error) {
      console.error('❌ Failed to calculate streak:', error);
      return {
        currentStreak: 0,
        lastActiveDate: new Date().toISOString(),
        streakActive: false,
        multiplier: 1.0,
      };
    }

    const currentStreak = data || 0;
    const streakActive = currentStreak > 0;

    // Calculate multiplier
    let multiplier = 1.0;
    if (currentStreak >= LEVEL_PROGRESSION.STREAK_BONUS_START) {
      const bonusDays = currentStreak - LEVEL_PROGRESSION.STREAK_BONUS_START;
      multiplier = Math.min(
        1.0 + bonusDays * LEVEL_PROGRESSION.STREAK_BONUS_RATE,
        LEVEL_PROGRESSION.STREAK_BONUS_MAX
      );
    }

    return {
      currentStreak,
      lastActiveDate: new Date().toISOString(),
      streakActive,
      multiplier,
    };
  } catch (error) {
    console.error('❌ Error calculating streak:', error);
    return {
      currentStreak: 0,
      lastActiveDate: new Date().toISOString(),
      streakActive: false,
      multiplier: 1.0,
    };
  }
}

/**
 * Fetch quest history for user
 */
export async function fetchQuestHistory(
  userId: string,
  limit: number = 50
): Promise<QuestRecord[]> {
  try {
    const { data, error } = await db
      .from('quest_history')
      .select('*')
      .eq('user_id', userId)
      .order('completed_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('❌ Failed to fetch quest history:', error);
      return [];
    }

    // Map database snake_case to TypeScript camelCase
    return (data || []).map((record: any) => ({
      id: record.id,
      userId: record.user_id,
      questId: record.quest_id,
      title: record.title,
      description: record.description,
      vibe: record.vibe,
      completedAt: record.completed_at,
      durationMinutes: record.duration_minutes,
      distance: record.distance,
      steps: record.steps,
      xpEarned: record.xp_earned,
      levelBefore: record.level_before,
      levelAfter: record.level_after,
      routeGeoJSON: record.route_geojson,
      startLocation: record.start_location,
      endLocation: record.end_location,
      placeDiscovered: record.place_discovered,
      placeRating: record.place_rating,
      isNewDiscovery: record.is_new_discovery,
      missionBriefing: record.mission_briefing,
      completionStory: record.completion_story,
    }));
  } catch (error) {
    console.error('❌ Error fetching quest history:', error);
    return [];
  }
}
