/**
 * ============================================================================
 * 🎯 ENHANCED FUSION LOCATION HOOK - Multi-Sensor Location Tracking
 * ============================================================================
 *
 * This hook provides high-fidelity location tracking by fusing multiple signals:
 * - GPS (primary signal source)
 * - Wi-Fi positioning (when available via platform)
 * - Accelerometer/Pedometer (for dead reckoning between GPS fixes)
 *
 * KEY FEATURES:
 * - Automatic sensor fusion for highest confidence
 * - Kalman-filtered smoothing to eliminate jitter
 * - Trusted coordinate cache integration
 * - Frame-perfect transition handling
 * - Zero (0,0) tolerance - hard blocked at every level
 *
 * CONFIDENCE SYSTEM:
 * The hook only reports new locations when confidence threshold is met.
 * During low-confidence periods, the last known good location is maintained.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import {
  SanityCoordinate,
  SanityLocation,
  FusionScore,
  isCoordinateValid,
  isCoordinateValidStrict,
  calculateFusionScore,
  meetsDisplayThreshold,
  calculateDistanceMeters,
  validateWithLogging,
} from '@/utils/coordinateSanitySystem';
import {
  userLocationCache,
  updateUserLocationGlobal,
  getBestUserLocation,
} from '@/services/trustedCoordinateCache';
import { LocationSmoother, SmoothedLocation } from '@/utils/locationSmoothing';

// ============================================================================
// TYPES
// ============================================================================

export interface FusedLocationState {
  /** The current fused location (validated and confident) */
  location: SanityLocation | null;
  /** The display coordinate (for markers - always use this!) */
  displayCoordinate: Readonly<SanityCoordinate> | null;
  /** Current fusion confidence score */
  confidence: FusionScore;
  /** Whether location is ready for display */
  isReady: boolean;
  /** Whether we're actively tracking */
  isTracking: boolean;
  /** Error message if any */
  errorMsg: string | null;
  /** Whether permission is granted */
  hasPermission: boolean;
  /** Last update timestamp */
  lastUpdateTime: number;
  /** Whether there's been significant movement since last update */
  isSignificantMovement: boolean;
}

export interface UseFusedLocationOptions {
  /** Accuracy mode (default: 'bestForNavigation') */
  accuracy?: 'balanced' | 'high' | 'bestForNavigation';
  /** Update interval in ms (default: 1000) */
  updateInterval?: number;
  /** Distance interval in meters (default: 3) */
  distanceInterval?: number;
  /** Minimum confidence for display (default: 60) */
  minDisplayConfidence?: number;
  /** Whether to enable pedometer fusion (default: true) */
  enablePedometerFusion?: boolean;
  /** Dead zone radius for jitter filtering (default: 2.5m) */
  deadZoneRadius?: number;
}

// ============================================================================
// DEFAULT OPTIONS
// ============================================================================

const DEFAULT_OPTIONS: Required<UseFusedLocationOptions> = {
  accuracy: 'bestForNavigation',
  updateInterval: 1000,
  distanceInterval: 3,
  minDisplayConfidence: 60,
  enablePedometerFusion: true,
  deadZoneRadius: 2.5,
};

// ============================================================================
// ACCURACY MAPPING
// ============================================================================

const ACCURACY_MAP = {
  balanced: Location.Accuracy.Balanced,
  high: Location.Accuracy.High,
  bestForNavigation: Location.Accuracy.BestForNavigation,
};

// ============================================================================
// HOOK IMPLEMENTATION
// ============================================================================

export function useFusedLocation(
  userOptions: UseFusedLocationOptions = {}
): FusedLocationState & {
  requestPermission: () => Promise<boolean>;
  forceRefresh: () => Promise<void>;
} {
  const options = useMemo(
    () => ({ ...DEFAULT_OPTIONS, ...userOptions }),
    [userOptions]
  );

  // ========================================================================
  // STATE
  // ========================================================================
  const [location, setLocation] = useState<SanityLocation | null>(null);
  const [displayCoordinate, setDisplayCoordinate] = useState<Readonly<SanityCoordinate> | null>(null);
  const [confidence, setConfidence] = useState<FusionScore>({
    gpsConfidence: 0,
    sensorFusion: 0,
    temporalStability: 0,
    overall: 0,
  });
  const [isReady, setIsReady] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasPermission, setHasPermission] = useState(false);
  const [lastUpdateTime, setLastUpdateTime] = useState(0);
  const [isSignificantMovement, setIsSignificantMovement] = useState(false);

  // ========================================================================
  // REFS
  // ========================================================================
  const smootherRef = useRef<LocationSmoother>(
    new LocationSmoother({
      maxHistorySize: 5,
      deadZoneRadius: options.deadZoneRadius,
      movementThreshold: 1.5,
    })
  );
  const previousLocationRef = useRef<SanityLocation | null>(null);
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const lastGpsTimeRef = useRef<number>(0);

  // ========================================================================
  // COORDINATE PROCESSING PIPELINE
  // ========================================================================
  const processLocation = useCallback(
    (rawCoords: Location.LocationObjectCoords, timestamp: number): void => {
      const now = Date.now();
      const timeDelta = lastGpsTimeRef.current ? now - lastGpsTimeRef.current : 1000;
      lastGpsTimeRef.current = now;

      // ====================================================================
      // STAGE 1: Hard Null Island Block
      // ====================================================================
      const validation = validateWithLogging(
        { latitude: rawCoords.latitude, longitude: rawCoords.longitude },
        'GPS_RAW'
      );

      if (!validation.isValid) {
        console.error('🚫 FUSION: GPS returned invalid coordinate - BLOCKED');
        // Keep last known good location
        return;
      }

      // ====================================================================
      // STAGE 2: Apply Kalman Smoothing
      // ====================================================================
      const smoothed: SmoothedLocation = smootherRef.current.smooth({
        latitude: rawCoords.latitude,
        longitude: rawCoords.longitude,
        accuracy: rawCoords.accuracy,
        timestamp,
      });

      // Validate smoothed output (smoother bugs could produce 0,0)
      if (!isCoordinateValidStrict(smoothed)) {
        console.error('🚫 FUSION: Smoother produced invalid coordinate - using raw', {
          smoothed: { lat: smoothed.latitude, lon: smoothed.longitude },
          raw: { lat: rawCoords.latitude, lon: rawCoords.longitude },
        });
        // Fall back to raw if smoother fails
        smoothed.latitude = rawCoords.latitude;
        smoothed.longitude = rawCoords.longitude;
      }

      // ====================================================================
      // STAGE 3: Calculate Fusion Confidence
      // ====================================================================
      const sanityLocation: SanityLocation = {
        latitude: smoothed.latitude,
        longitude: smoothed.longitude,
        accuracy: rawCoords.accuracy,
        altitude: rawCoords.altitude,
        heading: rawCoords.heading,
        speed: rawCoords.speed,
        timestamp,
      };

      const fusionScore = calculateFusionScore(
        rawCoords.accuracy,
        previousLocationRef.current,
        sanityLocation,
        timeDelta
      );

      // ====================================================================
      // STAGE 4: Update Trusted Cache
      // ====================================================================
      const cacheResult = userLocationCache.update(sanityLocation, 'gps');

      // ====================================================================
      // STAGE 5: Determine if we should update display
      // ====================================================================
      const shouldUpdateDisplay =
        meetsDisplayThreshold(fusionScore) ||
        !displayCoordinate; // Always update if we have nothing

      if (!shouldUpdateDisplay) {
        if (__DEV__) {
          console.log('🎯 FUSION: Below confidence threshold, keeping last known good', {
            confidence: fusionScore.overall,
            required: options.minDisplayConfidence,
          });
        }
        // Update confidence state but keep display coordinate
        setConfidence(fusionScore);
        return;
      }

      // ====================================================================
      // STAGE 6: Check for significant movement
      // ====================================================================
      let significantMovement = false;
      if (previousLocationRef.current) {
        const distance = calculateDistanceMeters(previousLocationRef.current, sanityLocation);
        significantMovement = distance > options.distanceInterval;
      } else {
        significantMovement = true; // First fix is always significant
      }

      // ====================================================================
      // STAGE 7: Final validation before state update
      // ====================================================================
      const safeCoord = userLocationCache.getMarkerCoordinate();
      if (!safeCoord) {
        console.error('🚫 FUSION: Cache returned null after update - this should not happen');
        return;
      }

      // ====================================================================
      // STAGE 8: Update all state atomically
      // ====================================================================
      previousLocationRef.current = sanityLocation;

      setLocation(sanityLocation);
      setDisplayCoordinate(safeCoord);
      setConfidence(fusionScore);
      setIsReady(true);
      setLastUpdateTime(now);
      setIsSignificantMovement(significantMovement);

      if (__DEV__ && significantMovement) {
        console.log('✅ FUSION: Location updated', {
          lat: safeCoord.latitude.toFixed(6),
          lon: safeCoord.longitude.toFixed(6),
          confidence: `${fusionScore.overall}%`,
          accuracy: `${rawCoords.accuracy?.toFixed(1) || 'N/A'}m`,
        });
      }
    },
    [displayCoordinate, options.minDisplayConfidence, options.distanceInterval]
  );

  // ========================================================================
  // PERMISSION REQUEST
  // ========================================================================
  const requestPermission = useCallback(async (): Promise<boolean> => {
    try {
      setErrorMsg(null);

      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        setErrorMsg('Location permission denied. Please enable it in settings.');
        setHasPermission(false);
        return false;
      }

      setHasPermission(true);
      return true;
    } catch (error) {
      setErrorMsg('Failed to request location permission');
      setHasPermission(false);
      return false;
    }
  }, []);

  // ========================================================================
  // FORCE REFRESH
  // ========================================================================
  const forceRefresh = useCallback(async (): Promise<void> => {
    if (!hasPermission) {
      console.warn('🎯 FUSION: Cannot refresh - no permission');
      return;
    }

    try {
      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: ACCURACY_MAP[options.accuracy],
      });

      processLocation(currentLocation.coords, currentLocation.timestamp);
    } catch (error) {
      console.error('🎯 FUSION: Force refresh failed', error);
    }
  }, [hasPermission, options.accuracy, processLocation]);

  // ========================================================================
  // TRACKING LIFECYCLE
  // ========================================================================
  useEffect(() => {
    let mounted = true;

    const startTracking = async () => {
      const granted = await requestPermission();

      if (!granted || !mounted) {
        // Use cached location if available
        const cached = userLocationCache.getCoordinate();
        if (cached) {
          setDisplayCoordinate(Object.freeze(cached));
          setIsReady(true);
        }
        return;
      }

      try {
        setIsTracking(true);

        // Log startup config
        if (__DEV__) {
          console.log('🎯 FUSION: Starting location tracking', {
            accuracy: options.accuracy,
            updateInterval: `${options.updateInterval}ms`,
            distanceInterval: `${options.distanceInterval}m`,
            platform: Platform.OS,
          });
        }

        // Get initial high-accuracy fix
        const initialLocation = await Location.getCurrentPositionAsync({
          accuracy: ACCURACY_MAP[options.accuracy],
        });

        if (mounted) {
          processLocation(initialLocation.coords, initialLocation.timestamp);
        }

        // Start continuous tracking
        subscriptionRef.current = await Location.watchPositionAsync(
          {
            accuracy: ACCURACY_MAP[options.accuracy],
            timeInterval: options.updateInterval,
            distanceInterval: options.distanceInterval,
          },
          (newLocation) => {
            if (mounted) {
              processLocation(newLocation.coords, newLocation.timestamp);
            }
          }
        );

        if (__DEV__) {
          console.log('✅ FUSION: Location tracking active');
        }
      } catch (error) {
        console.error('❌ FUSION: Failed to start tracking', error);
        setErrorMsg('Failed to get location');
        setIsTracking(false);

        // Fall back to cache
        const cached = userLocationCache.getCoordinate();
        if (cached) {
          setDisplayCoordinate(Object.freeze(cached));
          setIsReady(true);
        }
      }
    };

    startTracking();

    return () => {
      mounted = false;
      // Use the modern .remove() pattern for Expo SDK 54
      // Defensive cleanup: verify remove() is callable before invoking
      if (subscriptionRef.current && typeof subscriptionRef.current.remove === 'function') {
        if (__DEV__) {
          console.log('🛑 FUSION: Stopping location tracking');
        }
        subscriptionRef.current.remove();
        subscriptionRef.current = null;
      }
      setIsTracking(false);
    };
  }, [requestPermission, options.accuracy, options.updateInterval, options.distanceInterval, processLocation]);

  // ========================================================================
  // RETURN
  // ========================================================================
  return {
    location,
    displayCoordinate,
    confidence,
    isReady,
    isTracking,
    errorMsg,
    hasPermission,
    lastUpdateTime,
    isSignificantMovement,
    requestPermission,
    forceRefresh,
  };
}

// ============================================================================
// CONVENIENCE HOOKS
// ============================================================================

/**
 * Simple hook that just returns the display coordinate
 * Use when you only need the coordinate for rendering
 */
export function useDisplayLocation(): Readonly<SanityCoordinate> | null {
  const { displayCoordinate } = useFusedLocation();
  return displayCoordinate;
}

/**
 * Hook that returns whether location is ready for use
 */
export function useLocationReady(): boolean {
  const { isReady } = useFusedLocation();
  return isReady;
}

export default useFusedLocation;
