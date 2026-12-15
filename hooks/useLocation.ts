/**
 * ============================================================================
 * 🎯 HIGH-FIDELITY LOCATION HOOK - Enhanced with Coordinate Sanity System
 * ============================================================================
 *
 * Premium GPS tracking with:
 * - Kalman filtering and intelligent smoothing
 * - Multi-sensor fusion confidence scoring
 * - Trusted coordinate cache integration
 * - Zero (0,0) tolerance at every level
 *
 * This hook is the PRIMARY source of user location in the app.
 * All location data flows through the Coordinate Sanity System.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { LocationSmoother } from '@/utils/locationSmoothing';
import {
  isCoordinateValid,
  isCoordinateValidStrict,
  validateWithLogging,
  calculateFusionScore,
  meetsDisplayThreshold,
  FusionScore,
} from '@/utils/coordinateSanitySystem';
import {
  userLocationCache,
  CachedLocation,
} from '@/services/trustedCoordinateCache';
import {
  virtualExpeditionStore,
  SF_SIMULATION_COORDS,
} from '@/services/virtualExpeditionStore';

// ============================================================================
// TYPES
// ============================================================================

export interface LocationState {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  altitude?: number | null;
  speed?: number | null;
  timestamp?: number;
  // Raw coordinates for debugging/diagnostics
  rawLatitude?: number;
  rawLongitude?: number;
  // Movement detection
  isSignificantMovement?: boolean;
  // Confidence metrics
  confidence?: number;
  fusionScore?: FusionScore;
}

export interface UseLocationResult {
  location: LocationState | null;
  /** For marker rendering - ALWAYS use this for display! */
  displayLocation: Readonly<{ latitude: number; longitude: number }> | null;
  errorMsg: string | null;
  isLoading: boolean;
  isReady: boolean;
  hasPermission: boolean;
  /** Current confidence score (0-100) */
  confidence: number;
  /** Last cache update result */
  cacheStatus: 'empty' | 'valid' | 'stale';
  requestPermission: () => Promise<boolean>;
  /** Force refresh location */
  forceRefresh: () => Promise<void>;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Epsilon for near-zero coordinate detection */
const EPSILON = 0.00001;

/** Default location (used only for preview/demo) */
const DEFAULT_LOCATION: LocationState = {
  latitude: 37.78825, // San Francisco
  longitude: -122.4324,
  accuracy: null,
  heading: null,
};

// ============================================================================
// COORDINATE VALIDATION HELPER
// ============================================================================

/**
 * Ultra-strict coordinate validation with logging
 * Returns null if coordinate should be rejected
 */
function validateCoordinateStrict(
  lat: number,
  lon: number,
  source: string
): { latitude: number; longitude: number } | null {
  // Type validation
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    if (__DEV__) console.error(`🚫 [${source}]: Non-numeric coordinates`, { lat, lon });
    return null;
  }

  // NaN/Infinity check
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    if (__DEV__) console.error(`🚫 [${source}]: NaN/Infinity coordinates`, { lat, lon });
    return null;
  }

  // Exact Null Island
  if (lat === 0 && lon === 0) {
    if (__DEV__) console.error(`🚫 [${source}]: EXACT NULL ISLAND (0,0) BLOCKED!`);
    return null;
  }

  // Near Null Island
  if (Math.abs(lat) < EPSILON && Math.abs(lon) < EPSILON) {
    if (__DEV__) console.error(`🚫 [${source}]: Near Null Island blocked`, { lat, lon });
    return null;
  }

  // Geographic bounds
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    if (__DEV__) console.error(`🚫 [${source}]: Out of bounds`, { lat, lon });
    return null;
  }

  return { latitude: lat, longitude: lon };
}

// ============================================================================
// HOOK IMPLEMENTATION
// ============================================================================

export const useLocation = (): UseLocationResult => {
  // ========================================================================
  // STATE
  // ========================================================================
  const [location, setLocation] = useState<LocationState | null>(null);
  const [displayLocation, setDisplayLocation] = useState<Readonly<{ latitude: number; longitude: number }> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [confidence, setConfidence] = useState(0);
  const [cacheStatus, setCacheStatus] = useState<'empty' | 'valid' | 'stale'>('empty');

  // Virtual Expedition override — when active, return SF simulation coordinates
  const [isVirtualExpedition, setIsVirtualExpedition] = useState(
    () => virtualExpeditionStore.isActive
  );

  // ========================================================================
  // VIRTUAL EXPEDITION SUBSCRIPTION
  // ========================================================================
  // Subscribe to store changes so the hook re-evaluates when the simulation
  // is toggled on/off from account settings without requiring a full remount.
  useEffect(() => {
    const unsubscribe = virtualExpeditionStore.subscribe((active) => {
      setIsVirtualExpedition(active);
    });
    return unsubscribe;
  }, []);

  // ========================================================================
  // REFS
  // ========================================================================
  const smootherRef = useRef<LocationSmoother>(
    new LocationSmoother({
      maxHistorySize: 5,
      deadZoneRadius: 2.5, // 2.5 meters - ignore tiny jitters
      movementThreshold: 1.5, // 1.5 meters - significant movement
    })
  );
  const previousLocationRef = useRef<LocationState | null>(null);
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const lastGpsTimeRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const displayLocationRef = useRef<Readonly<{ latitude: number; longitude: number }> | null>(null);

  // ========================================================================
  // PROCESS LOCATION UPDATE
  // ========================================================================
  const processLocationUpdate = useCallback((
    rawCoords: Location.LocationObjectCoords,
    timestamp: number,
    source: string
  ) => {
    if (!mountedRef.current) return;

    const now = Date.now();
    const timeDelta = lastGpsTimeRef.current ? now - lastGpsTimeRef.current : 1000;
    lastGpsTimeRef.current = now;

    // ====================================================================
    // STAGE 1: Raw coordinate validation (before smoothing)
    // ====================================================================
    const rawValidated = validateCoordinateStrict(
      rawCoords.latitude,
      rawCoords.longitude,
      `${source}_RAW`
    );

    if (!rawValidated) {
      if (__DEV__) console.error(`🚫 [${source}]: Raw GPS coordinate BLOCKED - keeping cached location`);
      // Don't update - keep cached value
      return;
    }

    // ====================================================================
    // STAGE 2: Apply Kalman smoothing
    // ====================================================================
    const smoothed = smootherRef.current.smooth({
      latitude: rawCoords.latitude,
      longitude: rawCoords.longitude,
      accuracy: rawCoords.accuracy,
      timestamp,
    });

    // ====================================================================
    // STAGE 3: Validate smoothed output
    // ====================================================================
    const smoothedValidated = validateCoordinateStrict(
      smoothed.latitude,
      smoothed.longitude,
      `${source}_SMOOTHED`
    );

    // If smoothed is invalid but raw was valid, use raw
    const finalCoord = smoothedValidated || rawValidated;

    if (!finalCoord) {
      if (__DEV__) console.error(`🚫 [${source}]: Both smoothed AND raw coordinates invalid!`);
      return;
    }

    // ====================================================================
    // STAGE 4: Calculate fusion confidence score
    // ====================================================================
    const fusionScore = calculateFusionScore(
      rawCoords.accuracy,
      previousLocationRef.current,
      { latitude: finalCoord.latitude, longitude: finalCoord.longitude },
      timeDelta
    );

    // ====================================================================
    // STAGE 5: Update trusted cache
    // ====================================================================
    const cacheResult = userLocationCache.update(
      {
        latitude: finalCoord.latitude,
        longitude: finalCoord.longitude,
        accuracy: rawCoords.accuracy,
        altitude: rawCoords.altitude,
        heading: rawCoords.heading,
        speed: rawCoords.speed,
        timestamp,
      },
      'gps'
    );

    // Update cache status
    if (cacheResult.updated) {
      setCacheStatus('valid');
    } else if (userLocationCache.hasValidCache()) {
      const age = userLocationCache.getAge();
      setCacheStatus(age && age > 5 * 60 * 1000 ? 'stale' : 'valid');
    }

    // ====================================================================
    // STAGE 6: Determine if we should update DISPLAY location
    // ====================================================================
    // Display location (for marker rendering) is gated by confidence.
    // But the raw `location` state is ALWAYS updated so that mission
    // arrival checks (proximity to destination) run on every valid GPS
    // update — even when confidence is low. This prevents missed arrivals
    // in degraded GPS conditions (urban canyons, varying network).
    const shouldUpdateDisplay = !displayLocationRef.current || meetsDisplayThreshold(fusionScore);

    if (shouldUpdateDisplay) {
      // ====================================================================
      // STAGE 7a: Update display location (confidence is adequate)
      // ====================================================================
      const safeDisplayCoord = userLocationCache.getMarkerCoordinate();

      if (!safeDisplayCoord) {
        // Fallback to direct coordinate if cache somehow fails
        if (isCoordinateValidStrict(finalCoord)) {
          const frozenCoord = Object.freeze(finalCoord);
          displayLocationRef.current = frozenCoord;
          setDisplayLocation(frozenCoord);
        }
      } else {
        displayLocationRef.current = safeDisplayCoord;
        setDisplayLocation(safeDisplayCoord);
      }
    } else {
      if (__DEV__) {
        console.log(`🎯 [${source}]: Display below confidence threshold (${fusionScore.overall}%), keeping display cached — location state still updated for arrival checks`);
      }
    }

    // ====================================================================
    // STAGE 8: ALWAYS update location state (for mission arrival checks)
    // ====================================================================
    // CRITICAL: This must ALWAYS run for every valid GPS coordinate,
    // regardless of confidence. The mission arrival check in useMission's
    // updateMissionProgress() depends on location state changes to fire.
    // Gating this by confidence was causing missed arrivals in degraded GPS.
    const newLocation: LocationState = {
      latitude: finalCoord.latitude,
      longitude: finalCoord.longitude,
      accuracy: rawCoords.accuracy,
      heading: rawCoords.heading,
      altitude: rawCoords.altitude,
      speed: rawCoords.speed,
      timestamp,
      rawLatitude: rawCoords.latitude,
      rawLongitude: rawCoords.longitude,
      isSignificantMovement: smoothedValidated
        ? smoothed.isSignificantMovement
        : true,
      confidence: fusionScore.overall,
      fusionScore,
    };

    previousLocationRef.current = newLocation;
    setLocation(newLocation);
    setConfidence(fusionScore.overall);
    setIsReady(true);

    if (__DEV__ && newLocation.isSignificantMovement) {
      console.log(`✅ [${source}]: Location updated (confidence: ${fusionScore.overall}%)`, {
        lat: finalCoord.latitude.toFixed(6),
        lon: finalCoord.longitude.toFixed(6),
        accuracy: `${rawCoords.accuracy?.toFixed(1) || 'N/A'}m`,
      });
    }
  }, []); // No dependencies - uses refs for mutable state

  // ========================================================================
  // PERMISSION REQUEST
  // ========================================================================
  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        setErrorMsg('Location permission denied. Please enable it in settings.');
        setHasPermission(false);
        setIsLoading(false);
        return false;
      }

      setHasPermission(true);
      return true;
    } catch (error) {
      setErrorMsg('Failed to request location permission');
      setHasPermission(false);
      setIsLoading(false);
      return false;
    }
  }, []);

  // ========================================================================
  // FORCE REFRESH
  // ========================================================================
  const forceRefresh = useCallback(async () => {
    if (!hasPermission) return;

    try {
      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });
      processLocationUpdate(currentLocation.coords, currentLocation.timestamp, 'FORCE_REFRESH');
    } catch (error) {
      console.error('❌ Force refresh failed:', error);
    }
  }, [hasPermission, processLocationUpdate]);

  // ========================================================================
  // LOCATION TRACKING LIFECYCLE
  // ========================================================================
  useEffect(() => {
    mountedRef.current = true;

    const startLocationTracking = async () => {
      const granted = await requestPermission();

      if (!granted) {
        // Use cached location if available, otherwise default
        const cached = userLocationCache.getCoordinate();
        if (cached && isCoordinateValidStrict(cached)) {
          const frozenCached = Object.freeze(cached);
          displayLocationRef.current = frozenCached;
          setDisplayLocation(frozenCached);
          setLocation({
            ...DEFAULT_LOCATION,
            latitude: cached.latitude,
            longitude: cached.longitude,
          });
          setCacheStatus('valid');
          setIsReady(true);
        } else {
          const frozenDefault = Object.freeze({
            latitude: DEFAULT_LOCATION.latitude,
            longitude: DEFAULT_LOCATION.longitude,
          });
          displayLocationRef.current = frozenDefault;
          setLocation(DEFAULT_LOCATION);
          setDisplayLocation(frozenDefault);
        }
        setIsLoading(false);
        return;
      }

      try {
        if (__DEV__) {
          console.log('🎯 Starting Coordinate Sanity System enhanced tracking...');
          console.log(`📱 Platform: ${Platform.OS}`);
        }

        // Get initial high-accuracy fix
        const currentLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });

        if (mountedRef.current) {
          processLocationUpdate(currentLocation.coords, currentLocation.timestamp, 'INITIAL');
        }

        // Subscribe to continuous updates
        subscriptionRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 1000, // Update every 1 second
            distanceInterval: 3, // Update when moved 3 meters
          },
          (newLocation) => {
            if (mountedRef.current) {
              processLocationUpdate(newLocation.coords, newLocation.timestamp, 'WATCH');
            }
          }
        );

        if (__DEV__) console.log('✅ Location tracking active');
      } catch (error) {
        console.error('❌ Failed to get location:', error);
        setErrorMsg('Failed to get location');

        // Fall back to cache or default
        const cached = userLocationCache.getCoordinate();
        if (cached && isCoordinateValidStrict(cached)) {
          const frozenCached = Object.freeze(cached);
          displayLocationRef.current = frozenCached;
          setDisplayLocation(frozenCached);
          setLocation({
            ...DEFAULT_LOCATION,
            latitude: cached.latitude,
            longitude: cached.longitude,
          });
        } else {
          const frozenDefault = Object.freeze({
            latitude: DEFAULT_LOCATION.latitude,
            longitude: DEFAULT_LOCATION.longitude,
          });
          displayLocationRef.current = frozenDefault;
          setDisplayLocation(frozenDefault);
          setLocation(DEFAULT_LOCATION);
        }
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    };

    startLocationTracking();

    return () => {
      mountedRef.current = false;
      // Cleanup location subscription
      // Note: expo-location v19.x has a bug where remove() calls a non-existent
      // removeSubscription method on the EventEmitter. We wrap in try-catch to handle this.
      if (subscriptionRef.current) {
        if (__DEV__) console.log('🛑 Stopping location tracking');
        try {
          subscriptionRef.current.remove();
        } catch (error) {
          // Ignore the removeSubscription error - subscription will be garbage collected
          if (__DEV__) console.log('⚠️ Subscription cleanup warning (expected in expo-location v19):', error);
        }
        subscriptionRef.current = null;
      }
    };
  }, [requestPermission, processLocationUpdate]);

  // ========================================================================
  // VIRTUAL EXPEDITION OVERRIDE
  // ========================================================================
  // When "The San Francisco Simulation" is active, return fixed SF coordinates
  // instead of real GPS. This gives a fully functional exploration experience
  // without requiring the device to physically be in San Francisco.
  if (isVirtualExpedition) {
    const virtualCoord = Object.freeze(SF_SIMULATION_COORDS);
    const virtualLocationState: LocationState = {
      ...SF_SIMULATION_COORDS,
      accuracy: 5,
      heading: 0,
      altitude: 16,
      speed: 0,
      timestamp: Date.now(),
      confidence: 100,
      isSignificantMovement: false,
    };
    return {
      location: virtualLocationState,
      displayLocation: virtualCoord,
      errorMsg: null,
      isLoading: false,
      isReady: true,
      hasPermission: true,
      confidence: 100,
      cacheStatus: 'valid',
      requestPermission: async () => true,
      forceRefresh: async () => {},
    };
  }

  // ========================================================================
  // RETURN
  // ========================================================================
  return {
    location,
    displayLocation,
    errorMsg,
    isLoading,
    isReady,
    hasPermission,
    confidence,
    cacheStatus,
    requestPermission,
    forceRefresh,
  };
};

export default useLocation;
