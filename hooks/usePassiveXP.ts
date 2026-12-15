/**
 * usePassiveXP Hook
 * Manages the Foreground Catch-up system for passive XP
 *
 * Core responsibilities:
 * - Detect app state transitions (background -> foreground)
 * - Calculate steps/distance/calories taken while app was backgrounded
 * - Award XP (100 steps = 1 XP) and trigger Activity Summary overlay
 * - Handle edge cases: device reboots, long inactivity, quick app switches
 * - Sync accumulated offline XP when connectivity is restored
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import {
  calculatePassiveXP,
  awardPassiveXP,
  storeStepsOnBackground,
  storeSessionStartSteps,
  getSessionStartSteps,
  calculateLiveXP,
  syncAccumulatedXP,
  PassiveXPData,
  HealthSnapshot,
} from '@/services/passiveXPService';

interface UsePassiveXPResult {
  // Recon Summary data
  showReconSummary: boolean;
  reconData: PassiveXPData | null;
  didLevelUp: boolean;
  oldLevel: number;
  newLevel: number;
  dismissReconSummary: () => void;

  // Live XP tracking
  liveXPGained: number;
  isTracking: boolean;

  // Manual refresh
  refreshProfile: () => void;
}

export function usePassiveXP(
  currentSteps: number,
  isStepsAvailable: boolean,
  onProfileUpdate?: () => void,
  healthSnapshot?: HealthSnapshot | null
): UsePassiveXPResult {
  const { user } = useAuth();

  const [showReconSummary, setShowReconSummary] = useState(false);
  const [reconData, setReconData] = useState<PassiveXPData | null>(null);
  const [didLevelUp, setDidLevelUp] = useState(false);
  const [oldLevel, setOldLevel] = useState(1);
  const [newLevel, setNewLevel] = useState(1);
  const [liveXPGained, setLiveXPGained] = useState(0);
  const [isTracking, setIsTracking] = useState(true);

  const appState = useRef(AppState.currentState);
  const sessionStartStepsRef = useRef<number>(0);
  const hasProcessedInitialRef = useRef(false);
  const isProcessingRef = useRef(false);
  const lastForegroundTimeRef = useRef<number>(Date.now());

  // Store the latest values in refs to avoid stale closures
  const currentStepsRef = useRef(currentSteps);
  const healthSnapshotRef = useRef(healthSnapshot);
  const userRef = useRef(user);
  const isStepsAvailableRef = useRef(isStepsAvailable);

  // Keep refs in sync
  useEffect(() => {
    currentStepsRef.current = currentSteps;
  }, [currentSteps]);

  useEffect(() => {
    healthSnapshotRef.current = healthSnapshot;
  }, [healthSnapshot]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    isStepsAvailableRef.current = isStepsAvailable;
  }, [isStepsAvailable]);

  /**
   * Process passive XP when app comes to foreground
   * Uses refs to always get latest values (avoiding stale closure issues)
   */
  const processPassiveXP = useCallback(async () => {
    const currentUser = userRef.current;
    const stepsAvailable = isStepsAvailableRef.current;
    const steps = currentStepsRef.current;
    const health = healthSnapshotRef.current;

    if (!currentUser || !stepsAvailable || isProcessingRef.current) {
      console.log('⏭️ Skipping passive XP processing:', {
        hasUser: !!currentUser,
        stepsAvailable,
        isProcessing: isProcessingRef.current,
      });
      return;
    }

    isProcessingRef.current = true;

    try {
      console.log('🔍 Processing passive XP with steps:', steps);

      // First, try to sync any accumulated offline XP
      if (currentUser) {
        await syncAccumulatedXP(currentUser.id);
      }

      // Calculate passive XP with health snapshot for distance/calories
      const passiveData = await calculatePassiveXP(
        steps,
        health || undefined
      );

      if (passiveData && passiveData.xpEarned > 0) {
        console.log('🎯 Passive XP earned:', {
          xp: passiveData.xpEarned,
          steps: passiveData.stepsWhileAway,
          distance: passiveData.distanceWhileAway.toFixed(2),
          calories: passiveData.caloriesWhileAway,
        });

        // Award XP to profile
        const result = await awardPassiveXP(
          currentUser.id,
          passiveData.xpEarned,
          passiveData.stepsWhileAway,
          passiveData.distanceWhileAway
        );

        if (result.success) {
          // Check if leveled up
          const leveled = result.newLevel !== undefined &&
            result.oldLevel !== undefined &&
            result.newLevel > result.oldLevel;

          setReconData(passiveData);
          setDidLevelUp(leveled || false);
          setOldLevel(result.oldLevel || 1);
          setNewLevel(result.newLevel || 1);
          setShowReconSummary(true);

          // Trigger profile refresh callback
          if (onProfileUpdate) {
            onProfileUpdate();
          }
        } else {
          // Award failed but data is cached locally - still show summary
          // so user knows their activity was tracked
          if (passiveData.stepsWhileAway > 0) {
            setReconData(passiveData);
            setDidLevelUp(false);
            setShowReconSummary(true);
          }
        }
      } else if (passiveData && passiveData.stepsWhileAway > 0 && passiveData.xpEarned === 0) {
        // Steps taken but not enough for XP (< 100 steps)
        console.log('📱 Steps taken but < 100, no XP awarded:', passiveData.stepsWhileAway);
      } else {
        console.log('📱 No passive XP to award (first launch or no steps)');
      }

      // Store current steps as session start for live tracking
      await storeSessionStartSteps(steps);
      sessionStartStepsRef.current = steps;
    } catch (error) {
      console.error('❌ Error processing passive XP:', error);
    } finally {
      isProcessingRef.current = false;
    }
  }, [onProfileUpdate]);

  /**
   * Track live XP during current session
   */
  useEffect(() => {
    if (!isStepsAvailable || !isTracking) {
      return;
    }

    const sessionStart = sessionStartStepsRef.current;
    if (sessionStart > 0 && currentSteps > sessionStart) {
      const stepsDelta = currentSteps - sessionStart;
      const xpGained = calculateLiveXP(stepsDelta);
      setLiveXPGained(xpGained);
    }
  }, [currentSteps, isStepsAvailable, isTracking]);

  /**
   * Handle app state changes (foreground/background)
   * This is the core "Recon Active" state manager
   */
  useEffect(() => {
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      const previousState = appState.current;
      console.log('📱 App state transition:', previousState, '->', nextAppState);

      // Going to background - store current state
      if (previousState === 'active' && nextAppState.match(/inactive|background/)) {
        console.log('📦 App going to background, storing state...');
        const steps = currentStepsRef.current;
        const health = healthSnapshotRef.current;

        await storeStepsOnBackground(
          steps,
          health || undefined
        );
        setIsTracking(false);
      }

      // Coming to foreground - process passive XP
      if (previousState.match(/inactive|background/) && nextAppState === 'active') {
        console.log('🔆 App returning to foreground');
        setIsTracking(true);
        lastForegroundTimeRef.current = Date.now();

        // Small delay to allow pedometer/health data to refresh
        // This ensures we have the latest step count before calculating
        setTimeout(async () => {
          await processPassiveXP();
        }, 500);
      }

      appState.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, [processPassiveXP]);

  /**
   * Initial mount - check for passive XP from previous session
   * This handles the case where the app was killed and restarted
   */
  useEffect(() => {
    const initializePassiveXP = async () => {
      if (!user || !isStepsAvailable || hasProcessedInitialRef.current) {
        return;
      }

      hasProcessedInitialRef.current = true;

      // Get session start steps from storage
      const storedSessionStart = await getSessionStartSteps();
      sessionStartStepsRef.current = storedSessionStart || currentSteps;

      // Process passive XP on initial mount (catches app-kill scenario)
      await processPassiveXP();
    };

    initializePassiveXP();
    // Only run on initial mount when user and steps become available
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isStepsAvailable]);

  /**
   * Dismiss recon summary overlay
   */
  const dismissReconSummary = useCallback(() => {
    setShowReconSummary(false);
    setReconData(null);
    setDidLevelUp(false);
  }, []);

  /**
   * Manual profile refresh trigger
   */
  const refreshProfile = useCallback(() => {
    if (onProfileUpdate) {
      onProfileUpdate();
    }
  }, [onProfileUpdate]);

  return {
    showReconSummary,
    reconData,
    didLevelUp,
    oldLevel,
    newLevel,
    dismissReconSummary,
    liveXPGained,
    isTracking,
    refreshProfile,
  };
}

export default usePassiveXP;
