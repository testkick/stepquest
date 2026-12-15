/**
 * useStableMarkerCoordinate Hook
 *
 * Provides an IMMUTABLE coordinate reference for map markers.
 * The key insight: once we have a valid GPS coordinate, the user marker
 * should NEVER change position due to React state transitions.
 *
 * This hook maintains a stable coordinate that:
 * 1. Only updates when we receive a genuinely new, valid GPS position
 * 2. Never accepts (0,0) or invalid coordinates
 * 3. Never loses the last known good position during async operations
 * 4. Is immune to React re-render cycles
 */

import { useRef, useCallback, useMemo } from 'react';

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface StableCoordinateResult {
  /** The current stable coordinate (never null once initialized) */
  coordinate: Coordinate | null;
  /** Update the coordinate if the new value is valid */
  updateCoordinate: (newCoord: Coordinate | null | undefined) => void;
  /** Check if a coordinate is valid without updating */
  isValidCoordinate: (coord: Coordinate | null | undefined) => boolean;
  /** Get the coordinate for marker rendering (with null safety) */
  getMarkerCoordinate: () => Coordinate | null;
}

// Constants
const EPSILON = 0.00001; // ~1.1 meters at equator

/**
 * Fast coordinate validation
 */
const validateCoordinate = (coord: Coordinate | null | undefined): boolean => {
  if (!coord) return false;

  const { latitude, longitude } = coord;

  // Type check
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;

  // NaN check
  if (isNaN(latitude) || isNaN(longitude)) return false;

  // Null Island check
  if (latitude === 0 && longitude === 0) return false;
  if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) return false;

  // Bounds check
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return false;

  // Finite check
  if (!isFinite(latitude) || !isFinite(longitude)) return false;

  return true;
};

/**
 * Check if coordinates are significantly different (> ~5 meters)
 */
const isSignificantChange = (a: Coordinate, b: Coordinate): boolean => {
  const SIGNIFICANT_DELTA = 0.00005; // ~5.5 meters
  return (
    Math.abs(a.latitude - b.latitude) > SIGNIFICANT_DELTA ||
    Math.abs(a.longitude - b.longitude) > SIGNIFICANT_DELTA
  );
};

export const useStableMarkerCoordinate = (
  initialCoordinate?: Coordinate | null
): StableCoordinateResult => {
  // The SINGLE source of truth for marker position
  const stableCoordinateRef = useRef<Coordinate | null>(
    initialCoordinate && validateCoordinate(initialCoordinate)
      ? { ...initialCoordinate }
      : null
  );

  // Memoized validation function
  const isValidCoordinate = useCallback((coord: Coordinate | null | undefined): boolean => {
    return validateCoordinate(coord);
  }, []);

  // Update coordinate only if new value is valid AND significantly different
  const updateCoordinate = useCallback((newCoord: Coordinate | null | undefined): void => {
    if (!validateCoordinate(newCoord)) {
      // Invalid coordinate - keep existing
      return;
    }

    const validNew = newCoord as Coordinate;

    // If we don't have a coordinate yet, accept any valid one
    if (!stableCoordinateRef.current) {
      stableCoordinateRef.current = { ...validNew };
      return;
    }

    // Only update if significantly different
    if (isSignificantChange(stableCoordinateRef.current, validNew)) {
      stableCoordinateRef.current = { ...validNew };
    }
  }, []);

  // Get coordinate for marker (returns a NEW object to prevent mutation)
  const getMarkerCoordinate = useCallback((): Coordinate | null => {
    if (!stableCoordinateRef.current) return null;
    return {
      latitude: stableCoordinateRef.current.latitude,
      longitude: stableCoordinateRef.current.longitude,
    };
  }, []);

  // Return memoized result
  return useMemo(
    () => ({
      coordinate: stableCoordinateRef.current,
      updateCoordinate,
      isValidCoordinate,
      getMarkerCoordinate,
    }),
    [updateCoordinate, isValidCoordinate, getMarkerCoordinate]
  );
};

export default useStableMarkerCoordinate;
