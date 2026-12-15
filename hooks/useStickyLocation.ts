/**
 * useStickyLocation Hook
 *
 * Enhanced location hook with Sticky Map Persistence integration.
 * Provides rock-solid GPS tracking with strict gating against (0,0) coordinates.
 *
 * Features:
 * - Strict logic gate: ONLY accepts non-zero, validated coordinates
 * - Automatic persistence across app restarts
 * - Default fallback to last known position
 * - Zero-tolerance for invalid coordinates
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import * as Location from 'expo-location';
import {
  StickyMapPersistence,
  updateStickyPosition,
  getStickyPosition,
  getStickyPositionSync,
  type StickyPosition,
} from '@/services/stickyMapPersistence';
import { GeospatialIntegrity } from '@/services/geospatialIntegrity';

export interface LocationData {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp?: number;
  isSignificantMovement?: boolean;
}

export interface UseStickyLocationReturn {
  location: LocationData | null;
  stickyPosition: StickyPosition | null;
  isLoading: boolean;
  errorMsg: string | null;
  isUsingDefault: boolean;
  /** Re-initialize location tracking (call after permission is granted) */
  retry: () => void;
}

const LOCATION_UPDATE_INTERVAL = 1000; // ms
const SIGNIFICANT_MOVEMENT_THRESHOLD = 10; // meters

/**
 * Calculate distance between two coordinates (Haversine formula)
 */
function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

export function useStickyLocation(): UseStickyLocationReturn {
  const [location, setLocation] = useState<LocationData | null>(null);
  const [stickyPosition, setStickyPosition] = useState<StickyPosition | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUsingDefault, setIsUsingDefault] = useState(false);

  // Retry key: incrementing this triggers re-initialization of location tracking
  const [retryKey, setRetryKey] = useState(0);

  const retry = useCallback(() => {
    console.log('🔄 STICKY LOCATION: Retry triggered — re-initializing location tracking');
    setRetryKey(prev => prev + 1);
  }, []);

  const lastLocationRef = useRef<LocationData | null>(null);
  const locationSubscriptionRef = useRef<Location.LocationSubscription | null>(null);

  // Initialize Sticky Map Persistence
  useEffect(() => {
    let mounted = true;

    // Reset state on retry so the UI reflects the re-initialization
    if (retryKey > 0) {
      setErrorMsg(null);
      setIsLoading(true);
    }

    // Clean up any existing subscription before re-initializing
    if (locationSubscriptionRef.current) {
      try {
        locationSubscriptionRef.current.remove();
      } catch {
        // Ignore cleanup errors
      }
      locationSubscriptionRef.current = null;
    }

    const initialize = async () => {
      try {
        console.log('🗺️ STICKY LOCATION: Initializing...');

        // Initialize persistence system
        await StickyMapPersistence.initialize();

        // Get initial sticky position
        const initialSticky = await getStickyPosition();
        if (mounted) {
          setStickyPosition(initialSticky);
          setIsUsingDefault(StickyMapPersistence.isUsingDefaultCity());

          // If sticky position is from default city, set it as initial location
          if (initialSticky.source === 'default') {
            console.log('📍 STICKY LOCATION: Using default city as initial location');
            setLocation({
              latitude: initialSticky.latitude,
              longitude: initialSticky.longitude,
              accuracy: initialSticky.accuracy,
              altitude: initialSticky.altitude,
              heading: initialSticky.heading,
              speed: initialSticky.speed,
              timestamp: initialSticky.timestamp,
            });
          }

          setIsLoading(false);
        }

        // Start watching location
        const { status } = await Location.getForegroundPermissionsAsync();

        if (status !== 'granted') {
          if (mounted) {
            setErrorMsg('Location permission not granted');
            setIsLoading(false);
          }
          return;
        }

        // Subscribe to location updates
        const subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: LOCATION_UPDATE_INTERVAL,
            distanceInterval: 5, // meters
          },
          async (loc) => {
            if (!mounted) return;

            // ================================================================
            // 🚨 STRICT LOGIC GATE: Zero-Tolerance Validation
            // ================================================================
            const newLocation: LocationData = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy || null,
              altitude: loc.coords.altitude,
              heading: loc.coords.heading,
              speed: loc.coords.speed,
              timestamp: loc.timestamp,
            };

            // GATE 1: Null/undefined check
            if (!newLocation || newLocation.latitude === undefined || newLocation.longitude === undefined) {
              console.warn('🚫 GATE: Location is null or missing coordinates');
              return;
            }

            // GATE 2: Zero coordinate check (CRITICAL)
            if (newLocation.latitude === 0 || newLocation.longitude === 0) {
              console.error('🚫 GATE: ZERO COORDINATE DETECTED - REJECTED', {
                lat: newLocation.latitude,
                lon: newLocation.longitude,
              });
              return;
            }

            // GATE 3: Near-zero epsilon check
            const EPSILON = 0.00001; // ~1.1 meters
            if (Math.abs(newLocation.latitude) < EPSILON || Math.abs(newLocation.longitude) < EPSILON) {
              console.error('🚫 GATE: NEAR-ZERO COORDINATE DETECTED - REJECTED', {
                lat: newLocation.latitude,
                lon: newLocation.longitude,
              });
              return;
            }

            // GATE 4: Geospatial Integrity validation
            const validation = GeospatialIntegrity.validateLocation(newLocation);
            if (!validation.isValid) {
              console.error('🚫 GATE: Geospatial validation failed - REJECTED', validation.reason);
              return;
            }

            // ================================================================
            // ALL GATES PASSED - Process valid location
            // ================================================================

            // Check for significant movement
            if (lastLocationRef.current) {
              const distance = calculateDistance(
                lastLocationRef.current.latitude,
                lastLocationRef.current.longitude,
                newLocation.latitude,
                newLocation.longitude
              );

              newLocation.isSignificantMovement = distance >= SIGNIFICANT_MOVEMENT_THRESHOLD;
            } else {
              newLocation.isSignificantMovement = true; // First location is always significant
            }

            // Update state
            lastLocationRef.current = newLocation;
            setLocation(newLocation);
            setErrorMsg(null);

            // Update sticky map persistence
            const updated = await updateStickyPosition(newLocation);
            if (updated) {
              // Refresh sticky position state
              const updatedSticky = getStickyPositionSync();
              if (updatedSticky) {
                setStickyPosition(updatedSticky);
                setIsUsingDefault(false);
              }
            }
          }
        );

        if (mounted) {
          locationSubscriptionRef.current = subscription;
        }
      } catch (error) {
        console.error('🚨 STICKY LOCATION: Initialization error:', error);
        if (mounted) {
          setErrorMsg('Failed to initialize location services');
          setIsLoading(false);
        }
      }
    };

    initialize();

    return () => {
      mounted = false;
      if (locationSubscriptionRef.current) {
        try {
          locationSubscriptionRef.current.remove();
        } catch {
          // Ignore cleanup errors (expo-location v19.x bug)
        }
        locationSubscriptionRef.current = null;
      }
    };
  }, [retryKey]);

  return {
    location,
    stickyPosition,
    isLoading,
    errorMsg,
    isUsingDefault,
    retry,
  };
}
