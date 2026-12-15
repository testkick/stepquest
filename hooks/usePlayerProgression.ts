/**
 * Player Progression Hook
 * Manages player profile, XP, leveling, and quest history
 */

import { useState, useEffect, useCallback } from 'react';
import { PlayerProfile, LevelUpData, QuestRecord, XPCalculation, getXPForLevel, getLevelFromXP } from '@/types/progression';
import { CompletedMission, RouteCoordinate } from '@/types/mission';
import {
  getOrCreatePlayerProfile,
  calculateQuestXP,
  checkLevelUp,
  recordCompletedQuest,
  calculateCurrentStreak,
  fetchQuestHistory,
} from '@/services/progressionService';
import { useAuth } from '@/contexts/AuthContext';

export interface UsePlayerProgressionReturn {
  profile: PlayerProfile | null;
  loading: boolean;
  error: string | null;

  // XP and leveling
  currentLevel: number;
  currentXP: number;
  xpForNextLevel: number;
  xpProgress: number; // Percentage (0-100)

  // Quest recording
  completeQuest: (
    mission: CompletedMission,
    routeCoordinates: RouteCoordinate[],
    missionBriefing?: string
  ) => Promise<LevelUpData | null>;

  // History
  questHistory: QuestRecord[];
  loadHistory: () => Promise<void>;

  // Profile management
  refreshProfile: () => Promise<void>;
}

export function usePlayerProgression(): UsePlayerProgressionReturn {
  const { user } = useAuth();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [questHistory, setQuestHistory] = useState<QuestRecord[]>([]);

  // Load player profile
  const loadProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const loadedProfile = await getOrCreatePlayerProfile(user.id, user.email);

      if (loadedProfile) {
        setProfile(loadedProfile);
      } else {
        setError('Failed to load player profile');
      }
    } catch (err) {
      console.error('❌ Error loading player profile:', err);
      setError('Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Load quest history
  const loadHistory = useCallback(async () => {
    if (!user) return;

    try {
      const history = await fetchQuestHistory(user.id);
      setQuestHistory(history);
    } catch (err) {
      console.error('❌ Error loading quest history:', err);
    }
  }, [user]);

  // Complete a quest and award XP
  const completeQuest = useCallback(
    async (
      mission: CompletedMission,
      routeCoordinates: RouteCoordinate[],
      missionBriefing?: string
    ): Promise<LevelUpData | null> => {
      if (!user || !profile) {
        console.error('❌ Cannot complete quest: No user or profile');
        return null;
      }

      try {
        // Calculate distance from route
        const distanceMeters = routeCoordinates.reduce((total, coord, i) => {
          if (i === 0) return 0;
          const prev = routeCoordinates[i - 1];
          return total + getDistance(prev.latitude, prev.longitude, coord.latitude, coord.longitude);
        }, 0);

        // Get current streak
        const streakData = await calculateCurrentStreak(user.id);

        // Calculate XP earned
        const xpCalc: XPCalculation = calculateQuestXP(
          distanceMeters,
          false, // TODO: Implement discovery detection
          streakData.currentStreak
        );

        console.log('🎯 Quest XP Calculation:', {
          distance: `${(distanceMeters / 1000).toFixed(2)} km`,
          streak: streakData.currentStreak,
          xpEarned: xpCalc.totalXP,
        });

        // Check for level up
        const oldTotalXP = profile.totalXP;
        const newTotalXP = oldTotalXP + xpCalc.totalXP;
        const levelUpData = checkLevelUp(oldTotalXP, newTotalXP);

        const levelBefore = profile.level;
        const levelAfter = levelUpData ? levelUpData.newLevel : levelBefore;

        // Record quest in database
        const questRecord = await recordCompletedQuest(
          user.id,
          mission,
          routeCoordinates,
          xpCalc.totalXP,
          levelBefore,
          levelAfter,
          missionBriefing
        );

        if (!questRecord) {
          console.error('❌ Failed to record quest');
          return null;
        }

        // Update local profile state
        await loadProfile();
        await loadHistory();

        if (levelUpData) {
          console.log('🎊 LEVEL UP!', levelUpData);
          return levelUpData;
        }

        return null;
      } catch (err) {
        console.error('❌ Error completing quest:', err);
        return null;
      }
    },
    [user, profile, loadProfile, loadHistory]
  );

  // Calculate XP progress
  const currentLevel = profile?.level || 1;
  const currentXP = profile?.currentXP || 0;
  const xpForCurrentLevel = getXPForLevel(currentLevel);
  const xpForNextLevel = getXPForLevel(currentLevel + 1);
  const xpNeededForNext = xpForNextLevel - xpForCurrentLevel;
  const xpProgressInLevel = (profile?.totalXP || 0) - xpForCurrentLevel;
  const xpProgress = xpNeededForNext > 0 ? (xpProgressInLevel / xpNeededForNext) * 100 : 0;

  // Load profile on mount and when user changes
  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Load history when profile is loaded
  useEffect(() => {
    if (profile) {
      loadHistory();
    }
  }, [profile, loadHistory]);

  return {
    profile,
    loading,
    error,
    currentLevel,
    currentXP,
    xpForNextLevel: xpNeededForNext,
    xpProgress: Math.min(100, Math.max(0, xpProgress)),
    completeQuest,
    questHistory,
    loadHistory,
    refreshProfile: loadProfile,
  };
}

// Helper: Calculate distance between two GPS points
function getDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // Earth's radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
