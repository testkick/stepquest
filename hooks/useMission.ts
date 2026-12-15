import { useState, useCallback, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Mission, ActiveMission, MissionState, RouteCoordinate } from '@/types/mission';
import { generateMissionsWithRealPOIs, getLocationName } from '@/services/missionGenerator';
import { generateRewardText } from '@/services/rewardGenerator';
import {
  saveCompletedMission,
  saveCompletedMissionWithRetry,
  updateStatsAfterMission,
  saveScanLocation,
  updateUserIPAddress,
  processFailedMissionQueue,
  CompletedMission,
} from '@/services/storage';
import { findPOIInDirection } from '@/services/googlePlaces';
import { getWalkingDirections } from '@/services/googleDirections';
import { calculateDistance as calculateHaversineDistance, calculateRemainingPathDistance } from '@/utils/pathDistance';
import { getPublicIPAddress } from '@/services/ipService';
import { supabase } from '@/lib/supabase';
import { logQuestSearch, logQuestGenerated } from '@/services/cloudLogger';
import { PathStabilizer } from '@/utils/pathStabilization';

// ============================================================================
// ARRIVAL RECOGNITION: Fixed 50m radius, immediate trigger
// ============================================================================
// Simplified from the previous two-ring confidence accumulator system.
// Field testing showed that a single 50m radius with immediate trigger
// is more reliable in urban environments. The previous 40m inner ring
// caused missed arrivals when GPS drifted between 40-50m near the goal.
//
// The stabilization system upstream (Kalman filter, ghost rejection,
// anchor logic) already prevents false positives from GPS jitter.
const ARRIVAL_RADIUS_METERS = 50; // Fixed arrival radius — trigger immediately on entry

// Location context for missions
interface LocationContext {
  latitude: number;
  longitude: number;
}

// Use calculateHaversineDistance from utils/pathDistance.ts
const calculateDistance = calculateHaversineDistance;

/**
 * Project a coordinate at a given distance and bearing from a start point
 * Uses reverse Haversine formula for destination point calculation
 *
 * @param lat Starting latitude in degrees
 * @param lon Starting longitude in degrees
 * @param distance Distance to travel in meters
 * @param bearing Direction in degrees from north (0-360)
 * @returns New coordinate {latitude, longitude}
 */
const projectCoordinate = (
  lat: number,
  lon: number,
  distance: number,
  bearing: number
): { latitude: number; longitude: number } => {
  const R = 6371000; // Earth's radius in meters
  const angularDistance = distance / R;

  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const bearingRad = (bearing * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
      Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRad)
  );

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
    );

  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lon2 * 180) / Math.PI,
  };
};

/**
 * Estimate walking distance in meters based on step count
 * Average stride length: 0.762 meters (2.5 feet) per step
 */
const estimateDistance = (steps: number): number => {
  const AVERAGE_STRIDE_METERS = 0.762;
  return steps * AVERAGE_STRIDE_METERS;
};

interface UseMissionResult {
  state: MissionState;
  missions: Mission[];
  activeMission: ActiveMission | null;
  error: string | null;
  /** Scan for missions with optional location for context-aware generation */
  scanForMissions: (location?: LocationContext) => Promise<void>;
  selectMission: (mission: Mission, currentSteps: number, currentLocation: LocationContext) => Promise<void>;
  updateMissionProgress: (currentSteps: number, currentLocation?: LocationContext) => void;
  /** Add a GPS coordinate to the active mission's route */
  addRoutePoint: (latitude: number, longitude: number) => void;
  completeMission: () => void;
  cancelMission: () => void;
  dismissMissions: () => void;
}

export const useMission = (): UseMissionResult => {
  const [state, setState] = useState<MissionState>('idle');
  const [missions, setMissions] = useState<Mission[]>([]);
  const [activeMission, setActiveMission] = useState<ActiveMission | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Path stabilizer: processes walked coordinates through Douglas-Peucker
  // simplification and vector consistency checks for smooth trail rendering
  const pathStabilizerRef = useRef(new PathStabilizer());

  // Arrival logging ref: tracks the last logged distance so we don't spam
  // console with identical values. Only logs when distance changes significantly.
  const lastLoggedDistanceRef = useRef<number>(-1);

  // Scan for new missions using AI with optional location context
  const scanForMissions = useCallback(async (location?: LocationContext) => {
    if (state === 'scanning' || state === 'active') {
      return;
    }

    try {
      setState('scanning');
      setError(null);

      // COMPREHENSIVE TELEMETRY: Log scan event with full context
      if (location) {
        // Fire-and-forget: Log to comprehensive scan_history table + legacy profile field
        // Uses bulletproof retry logic and offline queueing
        Promise.all([
          // New comprehensive telemetry system (with retry + offline queue)
          (async () => {
            try {
              const { logScanEvent } = await import('@/services/telemetry');
              const contextName = await getLocationName(location);
              await logScanEvent(
                { latitude: location.latitude, longitude: location.longitude },
                contextName,
                null // Accuracy will be added if available from useLocation hook
              );
              console.log('✅ Scan event telemetry logged successfully');
            } catch (err) {
              console.error('❌ Telemetry logging failed:', err);
              console.error('   This is non-critical - scan will continue, data queued for later sync');
              // Note: We don't set an error state here because telemetry is optional
              // The data will be queued and retried automatically
            }
          })(),
          // Legacy scan location logging (last scan only)
          (async () => {
            try {
              const contextName = await getLocationName(location);
              await saveScanLocation(
                { latitude: location.latitude, longitude: location.longitude },
                contextName
              );
            } catch (err) {
              console.warn('Legacy scan location save failed (non-critical):', err);
            }
          })(),
          // Background: Process any failed missions/scans (fire-and-forget)
          (async () => {
            try {
              await processFailedMissionQueue();
            } catch (err) {
              console.warn('Background mission queue processing failed:', err);
            }
          })(),
        ]).catch((err) => {
          console.warn('Scan logging failed (non-critical):', err);
        });

        // Cloud Logger: Log quest search event (fire-and-forget)
        logQuestSearch({
          latitude: location.latitude,
          longitude: location.longitude,
        }).catch(() => { /* silent */ });
      }

      // Pass location to enhanced HIGH-QUALITY DISCOVERY ENGINE
      // This will search for real POIs and generate missions to them
      const generatedMissions = await generateMissionsWithRealPOIs(location);
      setMissions(generatedMissions);
      setState('selecting');

      // Cloud Logger: Log each generated quest (fire-and-forget)
      for (const m of generatedMissions) {
        logQuestGenerated({
          title: m.title,
          vibe: m.vibe,
          destinationType: m.destinationType,
          poiName: m.realPOI?.name,
          poiPlaceId: m.realPOI?.placeId,
          environmentType: m.environmentType,
          stepTarget: m.stepTarget,
          latitude: m.realPOI?.latitude,
          longitude: m.realPOI?.longitude,
        }).catch(() => { /* silent */ });
      }
    } catch (err) {
      console.error('Error scanning for missions:', err);
      setError('Failed to generate missions. Please try again.');
      setState('idle');
    }
  }, [state]);

  // Select a mission and start tracking
  const selectMission = useCallback(async (mission: Mission, currentSteps: number, currentLocation: LocationContext) => {
    try {
      // Set state to 'active' immediately to show loading state
      setState('active');
      setMissions([]);

      let goalCoord: { latitude: number; longitude: number };
      let poiName: string | undefined;
      let poiAddress: string | undefined;
      let streetPath: RouteCoordinate[] | undefined;

      // ENHANCED: Check if mission has real POI data from discovery engine
      if (mission.realPOI) {
        console.log(`🏆 Using real POI from discovery engine: ${mission.realPOI.name}`);
        goalCoord = {
          latitude: mission.realPOI.latitude,
          longitude: mission.realPOI.longitude,
        };
        poiName = mission.realPOI.name;
        poiAddress = mission.realPOI.address;
      } else {
        // Legacy path: Calculate coordinate based on step target and bearing
        console.log('⚠️ No realPOI data, using legacy projection method');
        const estimatedDistanceMeters = estimateDistance(mission.stepTarget);
        goalCoord = projectCoordinate(
          currentLocation.latitude,
          currentLocation.longitude,
          estimatedDistanceMeters,
          mission.targetBearing
        );

        // Try to find a real POI matching the destination type
        console.log(`🔍 Searching for ${mission.destinationType} POI...`);
        const poiResult = await findPOIInDirection(
          currentLocation,
          mission.targetBearing,
          estimatedDistanceMeters,
          mission.destinationType
        );

        if (poiResult.success && poiResult.poi) {
          console.log(`✅ Found POI: ${poiResult.poi.name}`);
          // Snap goal to the actual POI location
          goalCoord = {
            latitude: poiResult.poi.latitude,
            longitude: poiResult.poi.longitude,
          };
          poiName = poiResult.poi.name;
          poiAddress = poiResult.poi.address;
        } else {
          console.log('⚠️ No POI found, using projected coordinate');
        }
      }

      // Create goal coordinate with timestamp
      const goalCoordinate: RouteCoordinate = {
        latitude: goalCoord.latitude,
        longitude: goalCoord.longitude,
        timestamp: Date.now(),
      };

      // Fetch street-following path using Google Directions API
      console.log('🗺️ Fetching walking directions from Google Directions API...');
      console.log(`  Origin: (${currentLocation.latitude.toFixed(6)}, ${currentLocation.longitude.toFixed(6)})`);
      console.log(`  Destination: (${goalCoord.latitude.toFixed(6)}, ${goalCoord.longitude.toFixed(6)})`);

      const directionsResult = await getWalkingDirections(currentLocation, goalCoord);

      if (directionsResult.success && directionsResult.path) {
        console.log(`✅ Got street path with ${directionsResult.path.length} points`);
        console.log(`  Distance: ${directionsResult.distance}m, Duration: ${directionsResult.duration}s`);
        streetPath = directionsResult.path;
      } else {
        console.warn('⚠️ Directions API failed:', directionsResult.error);
        console.warn('  Falling back to straight line path');
        console.warn('  The blue path will be shown as a direct line to the destination');
        // No need to throw - we'll gracefully fall back to straight line
      }

      // Calculate initial distance to goal
      // Use street path distance if available, otherwise straight line
      let distanceToGoal: number;
      if (streetPath && streetPath.length > 0) {
        distanceToGoal = calculateRemainingPathDistance(currentLocation, streetPath);
        console.log(`📏 Initial distance along street path: ${Math.round(distanceToGoal)}m`);
      } else {
        distanceToGoal = calculateDistance(
          currentLocation.latitude,
          currentLocation.longitude,
          goalCoordinate.latitude,
          goalCoordinate.longitude
        );
        console.log(`📏 Initial straight-line distance: ${Math.round(distanceToGoal)}m`);
      }

      const active: ActiveMission = {
        ...mission,
        startedAt: new Date(),
        stepsAtStart: currentSteps,
        currentSteps: currentSteps,
        isCompleted: false,
        rewardText: undefined,
        isGeneratingReward: false,
        routeCoordinates: [], // Initialize empty route
        goalCoordinate,
        distanceToGoal,
        streetPath,
        poiName,
        poiAddress,
        hasArrived: false,
      };

      // Reset path stabilizer for new mission
      pathStabilizerRef.current.reset();

      setActiveMission(active);
      console.log('✅ Mission activated successfully!');
    } catch (error) {
      console.error('❌ Error selecting mission:', error);
      setError('Failed to start mission. Please try again.');
      setState('idle');
    }
  }, []);

  // Update mission progress with current step count and location
  // ============================================================================
  // NO RATE LIMITER: Every valid GPS update is checked for arrival.
  // The bail-out guard (same-reference return) prevents unnecessary re-renders
  // without dropping any proximity checks. This ensures the 50m arrival radius
  // is evaluated on every single location update — critical for reliability
  // in degraded GPS/network conditions.
  // ============================================================================
  const updateMissionProgress = useCallback((currentSteps: number, currentLocation?: LocationContext) => {
    setActiveMission((prev) => {
      if (!prev) return null;

      const stepsInMission = currentSteps - prev.stepsAtStart;

      // Update distance to goal if location is provided
      let distanceToGoal = prev.distanceToGoal;
      let proximityCompleted = prev.hasArrived === true; // Sticky: once arrived, stay arrived
      let completionType = prev.completionType;

      if (currentLocation && prev.goalCoordinate) {
        // ================================================================
        // FIXED 50m ARRIVAL RADIUS — Immediate trigger on entry
        // ================================================================
        // Uses straight-line (haversine) distance for arrival detection.
        // Triggers immediately upon entering the 50m radius.
        // This check is purely local — NO network requests, NO server
        // syncs, NO AI pre-checks. Just a haversine distance calculation.
        const straightLineDistance = calculateDistance(
          currentLocation.latitude,
          currentLocation.longitude,
          prev.goalCoordinate.latitude,
          prev.goalCoordinate.longitude
        );

        // If we have a street path, calculate remaining distance along the path
        // Otherwise, use straight-line distance for display
        if (prev.streetPath && prev.streetPath.length > 0) {
          distanceToGoal = calculateRemainingPathDistance(currentLocation, prev.streetPath);
        } else {
          distanceToGoal = straightLineDistance;
        }

        // ================================================================
        // ARRIVAL CHECK — Pure GPS proximity, no extra guards
        // ================================================================
        // No minimum step count required.
        // No minimum distance walked required.
        // No minimum mission duration required.
        // No confidence accumulator — single reading is sufficient.
        // Just: distance ≤ 50m → arrived. Period.
        const justArrived = straightLineDistance <= ARRIVAL_RADIUS_METERS;
        proximityCompleted = proximityCompleted || justArrived; // Sticky latch

        // ================================================================
        // DIAGNOSTIC LOGGING — Distance-to-destination on every check
        // ================================================================
        // Logs every check where distance is under 200m (approaching zone)
        // or when the distance changes by more than 10m (significant movement).
        // This data is critical for diagnosing missed arrivals in the field.
        const roundedDist = Math.round(straightLineDistance);
        const lastLogged = lastLoggedDistanceRef.current;
        const distanceDelta = Math.abs(roundedDist - lastLogged);

        if (roundedDist <= 200 || distanceDelta >= 10 || justArrived) {
          lastLoggedDistanceRef.current = roundedDist;
          console.log(
            `📍 ARRIVAL CHECK | dist=${roundedDist}m | radius=${ARRIVAL_RADIUS_METERS}m | ` +
            `arrived=${justArrived} | sticky=${proximityCompleted} | ` +
            `user=(${currentLocation.latitude.toFixed(6)},${currentLocation.longitude.toFixed(6)}) | ` +
            `goal=(${prev.goalCoordinate.latitude.toFixed(6)},${prev.goalCoordinate.longitude.toFixed(6)})`
          );
        }

        if (justArrived && !prev.hasArrived) {
          console.log(
            `🎯 *** ARRIVAL TRIGGERED *** | distance=${roundedDist}m ≤ ${ARRIVAL_RADIUS_METERS}m | ` +
            `Displaying DiscoveryCard immediately (local-only, no network dependency)`
          );
        }

        // Set completion type based on how mission was completed
        if (proximityCompleted && !prev.isCompleted) {
          completionType = 'proximity';
        } else if (stepsInMission >= prev.stepTarget && !prev.isCompleted) {
          completionType = 'steps';
        }
      }

      // Mission is completed if either condition is met
      const stepsCompleted = stepsInMission >= prev.stepTarget;
      const isCompleted = stepsCompleted || proximityCompleted;

      // hasArrived drives the DiscoveryCard — purely proximity-based, sticky latch
      const hasArrived = proximityCompleted;

      // ─── BAIL-OUT GUARD ────────────────────────────────────────────────────
      // Return the SAME object reference when nothing meaningful changed.
      // This prevents React from scheduling an unnecessary re-render, which
      // would re-trigger the useEffect that calls us — breaking the render loop.
      //
      // NOTE: 5m threshold for distance noise — GPS oscillation in urban
      // environments can exceed 1m on every tick. 5m is still precise enough
      // for navigation display updates.
      // CRITICAL: hasArrived and isCompleted are checked FIRST — if either
      // changed, we ALWAYS update state regardless of distance delta.
      if (
        hasArrived === prev.hasArrived &&
        isCompleted === prev.isCompleted &&
        completionType === prev.completionType &&
        currentSteps === prev.currentSteps &&
        Math.abs(distanceToGoal - prev.distanceToGoal) < 5 // < 5m delta is GPS noise
      ) {
        return prev; // Same reference → React bails out, zero re-render
      }

      return {
        ...prev,
        currentSteps,
        isCompleted,
        distanceToGoal,
        completionType,
        hasArrived,
      };
    });
  }, []);

  // Add a GPS coordinate to the active mission's route
  // Uses PathStabilizer for Douglas-Peucker simplification + vector consistency checks
  const addRoutePoint = useCallback((latitude: number, longitude: number) => {
    // Only record when mission is active
    if (state !== 'active') {
      return;
    }

    // Process through path stabilization system:
    // 1. Minimum distance gate (4m between points)
    // 2. Vector consistency check (rejects lateral GPS jumps)
    // 3. Periodic Douglas-Peucker simplification (removes micro-zigzags)
    const result = pathStabilizerRef.current.addPoint(latitude, longitude);

    if (!result.accepted) {
      return; // Point filtered out by stabilizer
    }

    // Convert stabilized path to route coordinates
    const stabilizedCoords: RouteCoordinate[] = result.points.map(p => ({
      latitude: p.latitude,
      longitude: p.longitude,
      timestamp: p.timestamp,
    }));

    // Replace entire route with stabilized version (includes RDP simplification)
    setActiveMission((prev) => {
      if (!prev) return null;

      return {
        ...prev,
        routeCoordinates: stabilizedCoords,
      };
    });
  }, [state]);

  // Complete the current mission with Double-Vault save architecture
  // ========================================================================
  // TOP-LEVEL TRY/CATCH: The entire completion flow is wrapped so that no
  // unhandled exception can crash the app during field testing. If anything
  // fails before the UI state transitions, we force-transition to 'completed'
  // with fallback data so the user always sees the Tactical Success screen.
  // ========================================================================
  const completeMission = useCallback(async () => {
    if (!activeMission) return;

    // Snapshot values from activeMission at the START — these are used
    // throughout all phases and must not change if the state mutates.
    const missionSnapshot = { ...activeMission };
    const stepsCompleted = missionSnapshot.currentSteps - missionSnapshot.stepsAtStart;
    const fallbackRewardText = 'Your adventure was a success! Every step brought you closer to mastery.';

    // Ensure UI transitions to 'completed' no matter what happens below.
    // This helper is idempotent — calling it multiple times is safe.
    let uiTransitioned = false;
    const ensureUICompleted = () => {
      if (uiTransitioned) return;
      uiTransitioned = true;
      setActiveMission({
        ...missionSnapshot,
        isCompleted: true,
        isGeneratingReward: true,
        isSavingToVault: true,
      });
      setState('completed');
    };

    try {
      // ========================================================================
      // PHASE 0.5: INSTANT UI TRANSITION — Before any async work
      // ========================================================================
      // ROOT CAUSE FIX: Previously, ensureUICompleted() ran AFTER the IDFA
      // capture (dynamic import + async) and AsyncStorage write. Under device
      // load, this delayed the isCompleted=true state change by 200-500ms,
      // during which the DiscoveryCard was still visible and the JS thread
      // was occupied. Now we transition UI FIRST, then do all async work.
      // The TacticalDebriefPanel shows a loading state while vault saves run.
      ensureUICompleted();

      // ========================================================================
      // PHASE 0: CAPTURE IDFA (non-blocking, best-effort)
      // ========================================================================
      let capturedIdfa: string | null = null;
      try {
        const { getIDFAStatus } = await import('@/services/idfaService');
        const idfaResult = await getIDFAStatus();
        if (idfaResult.success && idfaResult.idfa) {
          capturedIdfa = idfaResult.idfa;
          console.log('📱 IDFA captured for mission attribution');
        }
      } catch (idfaErr) {
        console.warn('⚠️ IDFA capture failed (non-critical):', idfaErr);
      }

      // ========================================================================
      // PHASE 1: DOUBLE-VAULT SAVE — LOCAL FIRST (AsyncStorage)
      // ========================================================================
      let startTime: number;
      try {
        startTime = new Date(missionSnapshot.startedAt).getTime();
      } catch {
        startTime = Date.now() - 600000; // fallback: 10 minutes ago
      }
      const endTime = Date.now();
      const durationMinutes = Math.max(1, Math.round((endTime - startTime) / 60000));

      const completedMission: CompletedMission = {
        id: missionSnapshot.id,
        title: missionSnapshot.title,
        description: missionSnapshot.description,
        vibe: missionSnapshot.vibe,
        stepTarget: missionSnapshot.stepTarget,
        stepsCompleted,
        rewardText: fallbackRewardText,
        startedAt: new Date(missionSnapshot.startedAt).toISOString(),
        completedAt: new Date().toISOString(),
        durationMinutes,
        routeCoordinates: missionSnapshot.routeCoordinates,

        // High-Quality Discovery Engine fields
        poiName: missionSnapshot.poiName,
        poiAddress: missionSnapshot.poiAddress,
        poiRating: missionSnapshot.realPOI?.rating,
        poiReviewCount: missionSnapshot.realPOI?.userRatingsTotal,
        poiIsOpenNow: missionSnapshot.realPOI?.isOpenNow,
        poiPlaceId: missionSnapshot.realPOI?.placeId,
        poiLatitude: missionSnapshot.realPOI?.latitude,
        poiLongitude: missionSnapshot.realPOI?.longitude,

        // AI narrative data
        destinationType: missionSnapshot.destinationType,
        destinationArchetype: missionSnapshot.destinationArchetype,
        destinationNarrative: missionSnapshot.destinationNarrative,

        // Completion metrics
        completionType: missionSnapshot.completionType,
        environmentType: missionSnapshot.environmentType,

        // Tracking attribution
        idfa: capturedIdfa,
      };

      // VAULT 1: Save to local storage IMMEDIATELY — before anything else
      try {
        const VAULT_KEY = `@stepquest/vault_${missionSnapshot.id}`;
        await AsyncStorage.setItem(VAULT_KEY, JSON.stringify(completedMission));
        console.log('🔐 VAULT 1: Mission secured to local storage');
      } catch (vaultErr) {
        console.error('❌ VAULT 1 FAILED (continuing anyway):', vaultErr);
      }

      // UI already transitioned in Phase 0.5 — ensureUICompleted() is idempotent

      // ========================================================================
      // PHASE 2: AI Reward Text (non-blocking, fallback on failure)
      // ========================================================================
      let rewardText = fallbackRewardText;
      try {
        // Race the AI call against a 10-second timeout to prevent indefinite hangs
        const aiPromise = generateRewardText(
          missionSnapshot.title,
          missionSnapshot.vibe,
          stepsCompleted
        );
        const timeoutPromise = new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error('AI reward timeout (10s)')), 10000)
        );
        rewardText = await Promise.race([aiPromise, timeoutPromise]);
        // Update the completed mission object with real AI text
        completedMission.rewardText = rewardText;
      } catch (err) {
        console.warn('⚠️ AI reward generation failed, using fallback text:', err instanceof Error ? err.message : String(err));
        // rewardText keeps fallback — mission is ALREADY saved in vault
      }

      // ========================================================================
      // PHASE 3: VAULT 2 — Cloud + Full Persistence (with retry + timeout)
      // ========================================================================
      // CRASH FIX: Added 12s master timeout. When offline, getCurrentUserId()
      // inside saveCompletedMissionWithRetry calls supabase.auth.getUser(),
      // which makes a fetch that can hang 30-60s on Android before failing.
      // VAULT 1 (local) already secured the data, so cloud save delay should
      // NEVER block the reward screen.
      let missionSaved = false;
      try {
        const vaultResult = await Promise.race([
          saveCompletedMissionWithRetry(completedMission, 3),
          new Promise<false>((resolve) => setTimeout(() => {
            console.warn('⚠️ VAULT 2: Cloud save timed out (12s) — VAULT 1 still holds data');
            resolve(false);
          }, 12000)),
        ]);
        missionSaved = vaultResult;
      } catch (err) {
        console.error('❌ VAULT 2: Cloud save with retry threw unexpectedly:', err);
      }

      if (missionSaved) {
        console.log('🔐 VAULT 2: Mission persisted to cloud + journal');
        try {
          const VAULT_KEY = `@stepquest/vault_${missionSnapshot.id}`;
          const localHistoryRaw = await AsyncStorage.getItem('@stepquest/mission_history');
          const localHistory = localHistoryRaw ? JSON.parse(localHistoryRaw) : [];
          const existsLocally = localHistory.some((m: { id: string }) => m.id === missionSnapshot.id);

          if (existsLocally) {
            await AsyncStorage.removeItem(VAULT_KEY);
            console.log('🔐 Vault 1 cleaned up (mission confirmed in local history)');
          } else {
            console.warn('⚠️ Vault 1 kept — mission not found in local history yet');
          }
        } catch { /* cleanup failure is non-critical */ }
      } else {
        console.warn('⚠️ VAULT 2 failed — Vault 1 (local) still holds the mission data.');
      }

      // ========================================================================
      // PHASE 4: Non-critical post-save operations — TRULY FIRE-AND-FORGET
      // ========================================================================
      // CRASH FIX: These operations were previously awaited SEQUENTIALLY,
      // meaning each network call that hung (especially offline) stacked
      // timeouts — blocking the reward screen for 20-30+ seconds and causing
      // ANR-like behavior that made the user force-quit. Now they run in
      // parallel via Promise.allSettled with a 10-second master timeout.
      // None of these should EVER block the reward screen.
      const phase4Operations = [
        // Update stats (local-first, fast)
        updateStatsAfterMission(stepsCompleted)
          .catch((err: unknown) => console.error('Stats update failed (non-critical):', err)),

        // Process failed mission queue
        processFailedMissionQueue()
          .catch((err: unknown) => console.warn('Background queue processing failed:', err)),

        // Capture and sync IP address — with 3s auth timeout to prevent offline hangs
        (async () => {
          try {
            // Race getUser() against a 3s timeout — when offline, the Supabase
            // fetch can hang for 30s+. We don't need auth for the reward screen.
            const userResult = await Promise.race([
              supabase.auth.getUser(),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
            ]);
            if (userResult && 'data' in userResult && userResult.data?.user) {
              const ipAddress = await getPublicIPAddress();
              if (ipAddress) {
                await updateUserIPAddress(userResult.data.user.id, ipAddress);
              }
            }
          } catch (err) {
            console.warn('Failed to sync IP address on mission completion:', err);
          }
        })(),

        // ROTATION ENGINE: Mark this place as completed in history
        ...(missionSnapshot.realPOI ? [(async () => {
          try {
            const { addToQuestHistory } = await import('@/services/questRotation');
            await addToQuestHistory(missionSnapshot.realPOI!.placeId, true);
            console.log(`✅ Marked ${missionSnapshot.realPOI!.name} as completed in rotation history`);
          } catch (err) {
            console.warn('Failed to update quest rotation history:', err);
          }
        })()] : []),

        // DATA CONSISTENCY: Register completed mission with activity sync manager
        (async () => {
          try {
            const { registerCompletedMissionWithSync } = await import('@/hooks/useMissionActivitySync');
            await registerCompletedMissionWithSync(completedMission);
            console.log('✅ Registered mission with activity sync manager');
          } catch (err) {
            console.warn('Failed to register mission with sync manager:', err);
          }
        })(),
      ];

      // Run all Phase 4 operations in parallel with a 10s master timeout.
      // If any operation hangs (offline network), the timeout ensures we
      // proceed to Phase 5 (reward screen) without delay.
      await Promise.race([
        Promise.allSettled(phase4Operations),
        new Promise<void>((resolve) => setTimeout(resolve, 10000)),
      ]);

      // ========================================================================
      // PHASE 5: Update UI — show reward text (always succeeds)
      // ========================================================================
      setActiveMission((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          rewardText,
          isGeneratingReward: false,
          isSavingToVault: false,
        };
      });
    } catch (fatalError) {
      // ====================================================================
      // FATAL SAFETY NET: If ANY unhandled error escapes the phase-level
      // try/catches, force the UI to 'completed' with fallback data.
      // The user always sees the Tactical Success screen — never a crash.
      // ====================================================================
      console.error('🚨 FATAL: completeMission() crashed unexpectedly:', fatalError instanceof Error ? fatalError.message : String(fatalError));

      // Force UI state to completed so the debrief panel always shows
      ensureUICompleted();

      // Also mark generation as complete so the panel isn't stuck on spinner
      setActiveMission((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          rewardText: fallbackRewardText,
          isGeneratingReward: false,
          isSavingToVault: false,
        };
      });
    }
  }, [activeMission]);

  // Cancel the current mission
  const cancelMission = useCallback(() => {
    pathStabilizerRef.current.reset();
    setActiveMission(null);
    setState('idle');
  }, []);

  // Dismiss mission selection without choosing
  const dismissMissions = useCallback(() => {
    setMissions([]);
    setState('idle');
  }, []);

  return {
    state,
    missions,
    activeMission,
    error,
    scanForMissions,
    selectMission,
    updateMissionProgress,
    addRoutePoint,
    completeMission,
    cancelMission,
    dismissMissions,
  };
};

export default useMission;
