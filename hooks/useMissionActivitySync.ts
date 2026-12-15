/**
 * Mission Activity Sync Hook
 * Integrates active mission tracking with the unified activity sync manager
 * Ensures mission steps are properly tracked without double-counting
 */

import { useEffect, useRef } from 'react';
import { activitySyncManager } from '@/services/activitySyncManager';
import { ActiveMission } from '@/types/mission';
import { CompletedMission } from '@/services/storage';

interface UseMissionActivitySyncOptions {
  activeMission: ActiveMission | null;
  isCompleted: boolean;
}

/**
 * Hook to sync active mission progress with the activity manager
 * This ensures live mission tracking is reflected in the unified snapshot
 */
export const useMissionActivitySync = (options: UseMissionActivitySyncOptions): void => {
  const { activeMission, isCompleted } = options;

  const lastSyncedStepsRef = useRef(0);
  const completedMissionRef = useRef<string | null>(null);

  /**
   * Sync active mission progress
   */
  useEffect(() => {
    if (!activeMission || isCompleted) return;

    const stepsInMission = activeMission.currentSteps - activeMission.stepsAtStart;

    // Only update if steps changed significantly
    if (Math.abs(stepsInMission - lastSyncedStepsRef.current) >= 5) {
      const STEP_LENGTH_KM = 0.000762;
      const distanceInMission = stepsInMission * STEP_LENGTH_KM;

      // Update activity sync manager with current mission progress
      activitySyncManager.updateActiveMission(stepsInMission, distanceInMission);

      lastSyncedStepsRef.current = stepsInMission;

      console.log('🎯 [MissionSync] Updated active mission:', {
        stepsInMission,
        distanceKm: distanceInMission.toFixed(2),
      });
    }
  }, [activeMission, isCompleted]);

  /**
   * Reset tracking when mission ends
   */
  useEffect(() => {
    if (!activeMission) {
      // Mission ended, reset active tracking
      activitySyncManager.updateActiveMission(0, 0);
      lastSyncedStepsRef.current = 0;
    }
  }, [activeMission]);

  /**
   * Register completed mission
   * This is called from outside when mission completion is finalized
   */
  useEffect(() => {
    // We'll handle mission registration externally via the completeMission callback
    // This is just for cleanup
    return () => {
      if (activeMission && isCompleted) {
        // Clear active mission on unmount if completed
        activitySyncManager.updateActiveMission(0, 0);
      }
    };
  }, [activeMission, isCompleted]);
};

/**
 * Register a completed mission with the activity sync manager
 * Call this from the mission completion handler
 */
export const registerCompletedMissionWithSync = async (
  mission: CompletedMission
): Promise<void> => {
  try {
    console.log('📝 [MissionSync] Registering completed mission with sync manager');
    await activitySyncManager.registerCompletedMission(mission);
    console.log('✅ [MissionSync] Mission registered successfully');
  } catch (error) {
    console.error('❌ [MissionSync] Failed to register mission:', error);
    // Don't throw - this is non-critical
  }
};

export default useMissionActivitySync;
