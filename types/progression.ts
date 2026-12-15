/**
 * Player Progression System Types
 * Comprehensive RPG-style progression for Stepquest Heroes
 */

/**
 * User profile with cloud-synced progression data
 */
export interface PlayerProfile {
  id: string; // Supabase user ID
  username: string;
  level: number; // 1-100
  currentXP: number;
  totalXP: number;
  createdAt: string;
  lastActiveAt: string;

  // Cumulative statistics
  stats: PlayerStats;

  // Cosmetic preferences
  avatarUrl?: string;
  title?: string; // e.g., "Urban Explorer", "Quest Master"
}

/**
 * Cumulative player statistics
 */
export interface PlayerStats {
  totalDistance: number; // in meters
  totalSteps: number;
  questsCompleted: number;
  currentStreak: number; // consecutive days
  longestStreak: number;
  totalPlayTime: number; // in minutes
  placesDiscovered: number;

  // Quest type breakdown
  chillQuestsCompleted: number;
  discoveryQuestsCompleted: number;
  workoutQuestsCompleted: number;
}

/**
 * XP calculation configuration
 */
export interface XPReward {
  baseXP: number;
  distanceBonus: number; // XP per km
  discoveryBonus: number; // XP for new places
  streakMultiplier: number; // e.g., 1.2x for 7-day streak
}

/**
 * Level progression data
 */
export interface LevelData {
  level: number;
  xpRequired: number; // Total XP needed to reach this level
  xpForNextLevel: number; // XP needed for next level
  title: string; // Level-based title
  unlocks?: string[]; // Features unlocked at this level
}

/**
 * Completed quest record for history
 */
export interface QuestRecord {
  id: string;
  userId: string;
  questId: string;
  title: string;
  description: string;
  vibe: 'chill' | 'discovery' | 'workout';

  // Performance data
  completedAt: string;
  durationMinutes: number;
  distance: number; // in meters
  steps: number;

  // Rewards
  xpEarned: number;
  levelBefore: number;
  levelAfter: number;

  // Route data
  routeGeoJSON: string; // Stringified GeoJSON LineString
  startLocation: { lat: number; lng: number };
  endLocation: { lat: number; lng: number };

  // Discoveries
  placeDiscovered?: string;
  placeRating?: number;
  isNewDiscovery: boolean;

  // AI narrative
  missionBriefing?: string;
  completionStory?: string;
}

/**
 * Level-up celebration data
 */
export interface LevelUpData {
  oldLevel: number;
  newLevel: number;
  newTitle: string;
  unlocks: string[];
  totalXP: number;
}

/**
 * XP calculation result
 */
export interface XPCalculation {
  baseXP: number;
  distanceBonus: number;
  discoveryBonus: number;
  streakBonus: number;
  totalXP: number;
  leveledUp: boolean;
  newLevel?: number;
  levelUpData?: LevelUpData;
}

/**
 * Daily streak data
 */
export interface StreakData {
  currentStreak: number;
  lastActiveDate: string; // ISO date string
  streakActive: boolean;
  multiplier: number; // XP multiplier based on streak
}

/**
 * Level progression formula constants
 */
export const LEVEL_PROGRESSION = {
  MAX_LEVEL: 100,
  BASE_XP_PER_LEVEL: 100,
  XP_GROWTH_RATE: 1.15, // Exponential growth factor

  // XP rewards
  BASE_XP_PER_QUEST: 50,
  XP_PER_KM: 25,
  NEW_DISCOVERY_BONUS: 100,

  // Streak bonuses
  STREAK_BONUS_START: 3, // Days to start getting bonus
  STREAK_BONUS_RATE: 0.05, // +5% per day after threshold
  STREAK_BONUS_MAX: 2.0, // Max 2x multiplier
};

/**
 * Calculate XP required for a specific level
 */
export function getXPForLevel(level: number): number {
  if (level <= 1) return 0;

  const { BASE_XP_PER_LEVEL, XP_GROWTH_RATE } = LEVEL_PROGRESSION;
  let totalXP = 0;

  for (let i = 2; i <= level; i++) {
    totalXP += Math.floor(BASE_XP_PER_LEVEL * Math.pow(XP_GROWTH_RATE, i - 2));
  }

  return totalXP;
}

/**
 * Calculate level from total XP
 */
export function getLevelFromXP(totalXP: number): number {
  let level = 1;

  while (level < LEVEL_PROGRESSION.MAX_LEVEL) {
    const xpForNext = getXPForLevel(level + 1);
    if (totalXP < xpForNext) break;
    level++;
  }

  return level;
}

/**
 * Get level title based on level number
 */
export function getLevelTitle(level: number): string {
  if (level >= 90) return '🌟 Legendary Explorer';
  if (level >= 80) return '👑 Master Navigator';
  if (level >= 70) return '🎖️ Elite Pathfinder';
  if (level >= 60) return '🏆 Expert Adventurer';
  if (level >= 50) return '⭐ Seasoned Wanderer';
  if (level >= 40) return '🗺️ Skilled Cartographer';
  if (level >= 30) return '🧭 Dedicated Explorer';
  if (level >= 20) return '🚶 Urban Ranger';
  if (level >= 10) return '👟 Street Scout';
  return '🌱 Novice Adventurer';
}

/**
 * RPG Theme Colors (Modern RPG Aesthetic)
 */
export const RPGTheme = {
  // Core RPG colors
  midnight: '#0A0E27', // Deep space blue
  electric: '#00D4FF', // Electric cyan
  xpGold: '#FFD700', // Experience gold
  levelPurple: '#A855F7', // Level-up purple
  tactical: '#00FFB3', // Tactical green/teal accent

  // UI elements
  glass: 'rgba(10, 14, 39, 0.7)', // Glassmorphic background
  glassLight: 'rgba(255, 255, 255, 0.1)',
  glassBorder: 'rgba(0, 212, 255, 0.3)',
  tacticalGlass: 'rgba(10, 14, 39, 0.85)', // Tactical glassmorphic background
  tacticalBorder: 'rgba(0, 255, 179, 0.25)', // Tactical border

  // Status colors
  success: '#10B981', // Emerald green
  warning: '#F59E0B', // Amber
  danger: '#EF4444', // Red
  info: '#3B82F6', // Blue

  // Glow effects
  xpGlow: 'rgba(255, 215, 0, 0.5)',
  levelGlow: 'rgba(168, 85, 247, 0.5)',
  electricGlow: 'rgba(0, 212, 255, 0.5)',
  tacticalGlow: 'rgba(0, 255, 179, 0.4)', // Tactical glow
};
