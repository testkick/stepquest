/**
 * Native Bridge Frame Buffer Hook
 *
 * Provides a 2-frame delay to allow the native map bridge to settle on new coordinates
 * before making markers/polylines visible. This prevents the split-second (0,0) "Null Island"
 * flicker on physical devices.
 *
 * How it works:
 * 1. When coordinates change, immediately hide the component (opacity 0)
 * 2. Wait for 2 animation frames using requestAnimationFrame
 * 3. Re-validate coordinates after native bridge has processed them
 * 4. Show the component if coordinates are still valid
 */

import { useState, useEffect, useRef } from 'react';
import { isValidCoordinate } from '@/utils/coordinateValidation';

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface UseNativeFrameSyncOptions {
  coordinate: Coordinate | null | undefined;
  enabled?: boolean; // Allow disabling for web/non-critical components
  frameDelay?: number; // Number of frames to wait (default: 2)
}

interface UseNativeFrameSyncResult {
  isReady: boolean; // Whether the component should be visible
  stableCoordinate: Coordinate | null; // The last known good coordinate
}

const EPSILON = 0.00001; // ~1.1 meters at equator

/**
 * Check if coordinate is near (0,0) Null Island
 */
const isNullIsland = (coord: Coordinate): boolean => {
  return (
    (coord.latitude === 0 && coord.longitude === 0) ||
    (Math.abs(coord.latitude) < EPSILON && Math.abs(coord.longitude) < EPSILON)
  );
};

export const useNativeFrameSync = ({
  coordinate,
  enabled = true,
  frameDelay = 2,
}: UseNativeFrameSyncOptions): UseNativeFrameSyncResult => {
  const [isReady, setIsReady] = useState(false);
  const [stableCoordinate, setStableCoordinate] = useState<Coordinate | null>(null);
  const frameCountRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastValidCoordinateRef = useRef<Coordinate | null>(null);

  useEffect(() => {
    // If disabled, immediately show component with current coordinate
    if (!enabled) {
      if (coordinate && isValidCoordinate(coordinate) && !isNullIsland(coordinate)) {
        setStableCoordinate(coordinate);
        setIsReady(true);
      } else {
        setIsReady(false);
      }
      return;
    }

    // Cancel any pending frame sync
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    // Reset frame counter
    frameCountRef.current = 0;

    // Validate coordinate immediately
    if (!coordinate || !isValidCoordinate(coordinate) || isNullIsland(coordinate)) {
      console.warn('🎯 Native Frame Sync: Invalid coordinate detected, hiding component:', coordinate);
      setIsReady(false);
      // Keep last valid coordinate for reference stability
      if (lastValidCoordinateRef.current) {
        setStableCoordinate(lastValidCoordinateRef.current);
      }
      return;
    }

    // Hide immediately while native bridge processes
    setIsReady(false);

    // Wait for specified number of frames before showing
    const waitForFrames = () => {
      frameCountRef.current++;

      if (frameCountRef.current < frameDelay) {
        // Keep waiting
        rafIdRef.current = requestAnimationFrame(waitForFrames);
      } else {
        // Frames complete - re-validate coordinate
        if (coordinate && isValidCoordinate(coordinate) && !isNullIsland(coordinate)) {
          console.log(`✅ Native Frame Sync: Coordinate stable after ${frameDelay} frames, showing component:`, {
            lat: coordinate.latitude.toFixed(6),
            lon: coordinate.longitude.toFixed(6),
          });
          lastValidCoordinateRef.current = coordinate;
          setStableCoordinate(coordinate);
          setIsReady(true);
        } else {
          console.warn('🚫 Native Frame Sync: Coordinate became invalid during frame delay, keeping hidden');
          setIsReady(false);
        }
      }
    };

    rafIdRef.current = requestAnimationFrame(waitForFrames);

    // Cleanup on unmount or coordinate change
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, [coordinate, enabled, frameDelay]);

  return {
    isReady,
    stableCoordinate,
  };
};

/**
 * Hook for polyline path synchronization
 * Similar to marker sync but validates entire coordinate arrays
 */
interface UsePolylineFrameSyncOptions {
  coordinates: Coordinate[];
  enabled?: boolean;
  frameDelay?: number;
  minPoints?: number; // Minimum valid points required (default: 2)
}

interface UsePolylineFrameSyncResult {
  isReady: boolean;
  stableCoordinates: Coordinate[];
}

export const usePolylineFrameSync = ({
  coordinates,
  enabled = true,
  frameDelay = 2,
  minPoints = 2,
}: UsePolylineFrameSyncOptions): UsePolylineFrameSyncResult => {
  const [isReady, setIsReady] = useState(false);
  const [stableCoordinates, setStableCoordinates] = useState<Coordinate[]>([]);
  const frameCountRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastValidCoordsRef = useRef<Coordinate[]>([]);

  useEffect(() => {
    // If disabled, immediately use coordinates
    if (!enabled) {
      const validCoords = coordinates.filter(
        (coord) => isValidCoordinate(coord) && !isNullIsland(coord)
      );
      if (validCoords.length >= minPoints) {
        setStableCoordinates(validCoords);
        setIsReady(true);
      } else {
        setIsReady(false);
      }
      return;
    }

    // Cancel any pending frame sync
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    // Reset frame counter
    frameCountRef.current = 0;

    // Validate coordinates immediately
    const validCoords = coordinates.filter(
      (coord) => isValidCoordinate(coord) && !isNullIsland(coord)
    );

    if (validCoords.length < minPoints) {
      console.warn(`🎯 Polyline Frame Sync: Not enough valid coordinates (${validCoords.length}/${minPoints}), hiding`);
      setIsReady(false);
      // Keep last valid path for reference stability
      if (lastValidCoordsRef.current.length >= minPoints) {
        setStableCoordinates(lastValidCoordsRef.current);
      }
      return;
    }

    // Hide immediately while native bridge processes
    setIsReady(false);

    // Wait for specified number of frames before showing
    const waitForFrames = () => {
      frameCountRef.current++;

      if (frameCountRef.current < frameDelay) {
        // Keep waiting
        rafIdRef.current = requestAnimationFrame(waitForFrames);
      } else {
        // Frames complete - re-validate coordinates
        const revalidatedCoords = coordinates.filter(
          (coord) => isValidCoordinate(coord) && !isNullIsland(coord)
        );

        if (revalidatedCoords.length >= minPoints) {
          console.log(`✅ Polyline Frame Sync: Path stable after ${frameDelay} frames, showing ${revalidatedCoords.length} points`);
          lastValidCoordsRef.current = revalidatedCoords;
          setStableCoordinates(revalidatedCoords);
          setIsReady(true);
        } else {
          console.warn('🚫 Polyline Frame Sync: Path became invalid during frame delay, keeping hidden');
          setIsReady(false);
        }
      }
    };

    rafIdRef.current = requestAnimationFrame(waitForFrames);

    // Cleanup on unmount or coordinates change
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, [coordinates, enabled, frameDelay, minPoints]);

  return {
    isReady,
    stableCoordinates,
  };
};
