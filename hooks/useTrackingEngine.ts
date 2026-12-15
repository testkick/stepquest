/**
 * ============================================================================
 * 🎯 TRACKING ENGINE HOOK – Resilient Location Tracking with Signal Management
 * ============================================================================
 *
 * Unified hook that integrates:
 * - Network transition handling (Wi-Fi → Mobile Data resilience)
 * - Ghost coordinate filtering
 * - Signal quality monitoring
 * - Zoom lock management during active movement
 * - Background resource throttling
 * - Signal event emission for journal narratives
 *
 * This is a HIGHER-LEVEL hook that wraps the existing useStickyLocation
 * and adds the resilience layer on top.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AppState } from 'react-native';
import {
  networkTransitionHandler,
  SignalEvent,
  type SignalEventCallback,
} from '@/utils/networkTransitionHandler';
import { activePathSimplifier, BackgroundPathSimplifier } from '@/utils/backgroundPathSimplifier';
import { generateSignalNarrative, resetNarrativeSession } from '@/services/signalNarrativeService';
import { generateStabilizationReport, resetStabilizationSession } from '@/services/stabilizationReportService';
import type { SignalQuality } from '@/components/VacuumTubeIndicator';
import type { CompassMode } from '@/components/BrassCompass';
import type { DampeningReport } from '@/utils/inertialDampening';

// ============================================================================
// TYPES
// ============================================================================

export interface TrackingEngineState {
  /** Current GPS signal quality for vacuum tube indicator */
  signalQuality: SignalQuality;
  /** Whether currently in a network transition */
  isNetworkTransitioning: boolean;
  /** Current GPS accuracy in meters */
  gpsAccuracy: number | null;
  /** Whether the user is actively moving */
  isMoving: boolean;
  /** Whether zoom should be locked (during active movement) */
  isZoomLocked: boolean;
  /** Whether the map is off-center from user position */
  isMapOffCenter: boolean;
  /** Current compass mode */
  compassMode: CompassMode;
  /** Signal events for journal integration */
  lastSignalEvent: SignalEvent | null;
  /** Generated narrative for the last signal event */
  lastSignalNarrative: string | null;
  /** Background path simplifier stats */
  pathStats: {
    totalPoints: number;
    isProcessing: boolean;
  };
  /** Latest stabilization report narrative (for journal) */
  lastStabilizationReport: string | null;
}

export interface TrackingEngineActions {
  /** Toggle compass mode (north-up / follow-heading) */
  toggleCompassMode: () => void;
  /** Set compass mode explicitly */
  setCompassMode: (mode: CompassMode) => void;
  /** Mark map as off-center (user panned away) */
  setMapOffCenter: (offCenter: boolean) => void;
  /** Add a walked route point (handles background simplification) */
  addWalkedPoint: (lat: number, lon: number, timestamp?: number) => void;
  /** Get the current simplified walked path */
  getSimplifiedWalkedPath: () => { latitude: number; longitude: number }[];
  /** Reset tracking engine (e.g., new mission start) */
  resetEngine: () => void;
  /** Register a signal event callback */
  onSignalEvent: (callback: SignalEventCallback) => () => void;
  /** Process dampening reports (generates AI narrative for journal) */
  processStabilizationReports: (reports: DampeningReport[]) => void;
}

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Time after last movement to unlock zoom (ms) */
const ZOOM_LOCK_COOLDOWN = 3_000;

/** Minimum speed (m/s) to consider "actively moving" */
const MOVEMENT_SPEED_THRESHOLD = 0.5;

/** Background resource throttle interval during active movement (ms) */
const BG_THROTTLE_INTERVAL = 2_000;

// ============================================================================
// HOOK
// ============================================================================

export function useTrackingEngine(
  location: { latitude: number; longitude: number; accuracy: number | null; speed?: number | null; timestamp?: number } | null,
  isMissionActive: boolean
): [TrackingEngineState, TrackingEngineActions] {
  // ========================================================================
  // STATE
  // ========================================================================
  const [signalQuality, setSignalQuality] = useState<SignalQuality>('high');
  const [isNetworkTransitioning, setIsNetworkTransitioning] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [isZoomLocked, setIsZoomLocked] = useState(false);
  const [isMapOffCenter, setIsMapOffCenter] = useState(false);
  const [compassMode, setCompassMode] = useState<CompassMode>('north-up');
  const [lastSignalEvent, setLastSignalEvent] = useState<SignalEvent | null>(null);
  const [lastSignalNarrative, setLastSignalNarrative] = useState<string | null>(null);
  const [lastStabilizationReport, setLastStabilizationReport] = useState<string | null>(null);

  // ========================================================================
  // REFS
  // ========================================================================
  const zoomLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMoveTimeRef = useRef<number>(0);
  const pathSimplifierRef = useRef<BackgroundPathSimplifier>(activePathSimplifier);
  const bgThrottleRef = useRef<number>(0);
  const mountedRef = useRef(true);

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (zoomLockTimerRef.current) {
        clearTimeout(zoomLockTimerRef.current);
      }
    };
  }, []);

  // ========================================================================
  // SIGNAL EVENT HANDLING
  // ========================================================================
  useEffect(() => {
    const unsubscribe = networkTransitionHandler.onSignalEvent(async (event: SignalEvent) => {
      if (!mountedRef.current) return;

      setLastSignalEvent(event);

      // Generate narrative asynchronously
      if (isMissionActive) {
        try {
          const narrative = await generateSignalNarrative(event);
          if (mountedRef.current && narrative) {
            setLastSignalNarrative(narrative);
          }
        } catch {
          // Non-critical
        }
      }
    });

    return unsubscribe;
  }, [isMissionActive]);

  // ========================================================================
  // PROCESS LOCATION UPDATES
  // ========================================================================
  useEffect(() => {
    if (!location) {
      setSignalQuality('searching');
      return;
    }

    // Process through network transition handler
    const result = networkTransitionHandler.processReading(
      location.latitude,
      location.longitude,
      location.accuracy,
      location.timestamp ?? Date.now()
    );

    // Update signal quality — batch these setState calls to avoid
    // intermediate renders where isNetworkTransitioning is stale
    const quality = networkTransitionHandler.getSignalQuality();
    const transitioning = networkTransitionHandler.isTransitioning();

    setSignalQuality(quality);
    setIsNetworkTransitioning(transitioning);

    // If processReading returned null, the reading was discarded (ghost
    // coordinate or signal lost). Skip movement detection for this tick
    // to avoid erroneous zoom locks or speed updates from bad data.
    if (result === null) {
      return;
    }

    // Movement detection
    const speed = location.speed ?? 0;
    const isCurrentlyMoving = speed > MOVEMENT_SPEED_THRESHOLD;

    if (isCurrentlyMoving) {
      lastMoveTimeRef.current = Date.now();
      setIsMoving(true);

      // Lock zoom during active movement
      if (isMissionActive) {
        setIsZoomLocked(true);

        // Clear existing cooldown
        if (zoomLockTimerRef.current) {
          clearTimeout(zoomLockTimerRef.current);
        }
      }
    } else {
      // Check if we should unlock zoom after cooldown
      const timeSinceLastMove = Date.now() - lastMoveTimeRef.current;
      if (timeSinceLastMove > ZOOM_LOCK_COOLDOWN) {
        setIsMoving(false);

        if (isZoomLocked) {
          // Delayed zoom unlock for smooth experience
          if (!zoomLockTimerRef.current) {
            zoomLockTimerRef.current = setTimeout(() => {
              if (mountedRef.current) {
                setIsZoomLocked(false);
              }
              zoomLockTimerRef.current = null;
            }, 500);
          }
        }
      }
    }
  }, [location?.latitude, location?.longitude, location?.accuracy, location?.speed, isMissionActive, isZoomLocked]);

  // ========================================================================
  // BACKGROUND RESOURCE THROTTLING
  // ========================================================================
  useEffect(() => {
    if (!isMissionActive || !isMoving) return;

    const now = Date.now();
    if (now - bgThrottleRef.current < BG_THROTTLE_INTERVAL) {
      return; // Throttle background updates
    }
    bgThrottleRef.current = now;
  }, [isMissionActive, isMoving, location?.timestamp]);

  // ========================================================================
  // AUTO-ENABLE FOLLOW HEADING WHEN MISSION STARTS
  // ========================================================================
  useEffect(() => {
    if (isMissionActive) {
      setCompassMode('follow-heading');
    } else {
      setCompassMode('north-up');
    }
  }, [isMissionActive]);

  // ========================================================================
  // RESET ON MISSION START
  // ========================================================================
  useEffect(() => {
    if (isMissionActive) {
      resetNarrativeSession();
      resetStabilizationSession();
      pathSimplifierRef.current.reset();
      networkTransitionHandler.reset();
    }
  }, [isMissionActive]);

  // ========================================================================
  // APP STATE: Throttle when backgrounded & recover on foreground
  // ========================================================================
  const previousAppStateRef = useRef<string>(AppState.currentState);

  useEffect(() => {
    const handleAppState = (nextState: string) => {
      const previousState = previousAppStateRef.current;
      previousAppStateRef.current = nextState;

      if (nextState === 'background' || nextState === 'inactive') {
        // App backgrounded — increase throttling
        bgThrottleRef.current = Date.now();
      }

      // FOREGROUND RECOVERY: When app returns from background, the network
      // may have switched (Wi-Fi → Cellular or vice versa). The network
      // transition handler could be stuck in a stale transition state with
      // no new readings arriving to clear it. Force a recovery check.
      if (nextState === 'active' && (previousState === 'background' || previousState === 'inactive')) {
        if (__DEV__) {
          console.log('📡 [TrackingEngine] App returned to foreground — checking location tracking state');
        }

        // If the handler was stuck in a transition before backgrounding,
        // clear the stale transition state so fresh readings are accepted
        if (networkTransitionHandler.isTransitioning()) {
          if (__DEV__) {
            console.log('📡 [TrackingEngine] Clearing stale network transition after background return');
          }
          // Reset transition state but preserve last good coordinate
          // so the next reading can be evaluated fresh
          networkTransitionHandler.clearStaleTransition();
          setIsNetworkTransitioning(false);
        }

        // Reset throttle to allow immediate location processing
        bgThrottleRef.current = 0;

        // Re-evaluate signal quality with the current state
        const quality = networkTransitionHandler.getSignalQuality();
        setSignalQuality(quality);
      }
    };

    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, []);

  // ========================================================================
  // ACTIONS
  // ========================================================================
  const toggleCompassMode = useCallback(() => {
    setCompassMode(prev => prev === 'north-up' ? 'follow-heading' : 'north-up');
  }, []);

  const setCompassModeAction = useCallback((mode: CompassMode) => {
    setCompassMode(mode);
  }, []);

  const setMapOffCenterAction = useCallback((offCenter: boolean) => {
    setIsMapOffCenter(offCenter);
  }, []);

  const addWalkedPoint = useCallback((lat: number, lon: number, timestamp?: number) => {
    pathSimplifierRef.current.addPoint({
      latitude: lat,
      longitude: lon,
      timestamp: timestamp ?? Date.now(),
    });
  }, []);

  const getSimplifiedWalkedPath = useCallback(() => {
    return pathSimplifierRef.current.getDisplayPath();
  }, []);

  const resetEngine = useCallback(() => {
    pathSimplifierRef.current.reset();
    networkTransitionHandler.reset();
    resetNarrativeSession();
    resetStabilizationSession();
    setLastSignalEvent(null);
    setLastSignalNarrative(null);
    setLastStabilizationReport(null);
    setIsMoving(false);
    setIsZoomLocked(false);
    setIsMapOffCenter(false);
    setCompassMode('north-up');
  }, []);

  const processStabilizationReports = useCallback((reports: DampeningReport[]) => {
    if (!isMissionActive || reports.length === 0) return;
    // Generate AI narrative asynchronously
    generateStabilizationReport(reports).then(narrative => {
      if (mountedRef.current && narrative) {
        setLastStabilizationReport(narrative);
      }
    }).catch(() => { /* Non-critical */ });
  }, [isMissionActive]);

  const onSignalEvent = useCallback((callback: SignalEventCallback) => {
    return networkTransitionHandler.onSignalEvent(callback);
  }, []);

  // ========================================================================
  // MEMOIZE RETURN VALUES
  // ========================================================================
  const pathStats = useMemo(() => {
    const stats = pathSimplifierRef.current.getStats();
    return {
      totalPoints: stats.totalCount,
      isProcessing: stats.isProcessing,
    };
  }, [location?.timestamp]); // Re-evaluate when location updates

  const state: TrackingEngineState = useMemo(() => ({
    signalQuality,
    isNetworkTransitioning,
    gpsAccuracy: location?.accuracy ?? null,
    isMoving,
    isZoomLocked,
    isMapOffCenter,
    compassMode,
    lastSignalEvent,
    lastSignalNarrative,
    pathStats,
    lastStabilizationReport,
  }), [
    signalQuality, isNetworkTransitioning, location?.accuracy,
    isMoving, isZoomLocked, isMapOffCenter, compassMode,
    lastSignalEvent, lastSignalNarrative, pathStats,
    lastStabilizationReport,
  ]);

  const actions: TrackingEngineActions = useMemo(() => ({
    toggleCompassMode,
    setCompassMode: setCompassModeAction,
    setMapOffCenter: setMapOffCenterAction,
    addWalkedPoint,
    getSimplifiedWalkedPath,
    resetEngine,
    onSignalEvent,
    processStabilizationReports,
  }), [
    toggleCompassMode, setCompassModeAction, setMapOffCenterAction,
    addWalkedPoint, getSimplifiedWalkedPath, resetEngine, onSignalEvent,
    processStabilizationReports,
  ]);

  return [state, actions];
}
