/**
 * ============================================================================
 * 🧲 MAGNETIC GLIDE MARKER — 60fps Fluid Position Animation
 * ============================================================================
 *
 * Wraps the standard map Marker to provide butter-smooth position transitions.
 * Instead of the marker snapping to each GPS ping, it glides toward the target
 * coordinate using adaptive lerp interpolation at ~30fps.
 *
 * The interpolation is isolated inside this component so that only this
 * component re-renders during animation frames — the parent (index.tsx) is
 * unaffected and the child (PremiumUserMarker) is memo'd so it bails out.
 *
 * PERFORMANCE:
 * - Isolated re-renders (only this component, not parent tree)
 * - 30fps target (33ms interval) — sufficient for walking speeds
 * - Adaptive lerp factor: gentle for stationary, responsive for fast movement
 * - Convergence detection: stops animation when within 0.01m of target
 */

import React, { useEffect, useRef, useState, memo } from 'react';
import { Marker } from '@/components/MapLib';
import { calculateDistance } from '@/utils/locationSmoothing';
import {
  getAdaptiveLerpFactor,
  lerpCoordinate,
  hasConverged,
} from '@/utils/inertialDampening';

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Target animation frame rate */
const TARGET_FPS = 30;
/** Frame interval in milliseconds */
const FRAME_INTERVAL = Math.round(1000 / TARGET_FPS);

// ============================================================================
// TYPES
// ============================================================================

interface MagneticGlideMarkerProps {
  /** Target coordinate to glide toward */
  targetCoordinate: { latitude: number; longitude: number };
  /** Whether glide animation is enabled (falls back to snap when false) */
  glideEnabled?: boolean;
  /** Current speed in m/s (for adaptive lerp) */
  speed?: number;
  /** Marker anchor point */
  anchor?: { x: number; y: number };
  /** Whether the marker is flat */
  flat?: boolean;
  /** Whether the marker tracks view changes */
  tracksViewChanges?: boolean;
  /** Children to render inside the marker */
  children: React.ReactNode;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const MagneticGlideMarker = memo<MagneticGlideMarkerProps>(({
  targetCoordinate,
  glideEnabled = true,
  speed = 0,
  anchor = { x: 0.5, y: 0.5 },
  flat = true,
  tracksViewChanges = false,
  children,
}) => {
  // Current display position
  const [displayCoord, setDisplayCoord] = useState(targetCoordinate);
  const currentRef = useRef(targetCoordinate);
  const targetRef = useRef(targetCoordinate);
  const speedRef = useRef(speed);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  // Keep speed ref updated
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  // Track whether we've received a real first coordinate
  const initializedRef = useRef(false);

  // Update target when coordinate changes
  useEffect(() => {
    // Validate incoming coordinate to prevent NaN/Infinity propagation
    if (
      targetCoordinate == null ||
      !isFinite(targetCoordinate.latitude) ||
      !isFinite(targetCoordinate.longitude)
    ) {
      return;
    }

    targetRef.current = targetCoordinate;

    // If glide is disabled, snap immediately
    if (!glideEnabled) {
      currentRef.current = targetCoordinate;
      setDisplayCoord(targetCoordinate);
      return;
    }

    // Initialize on first valid coordinate
    if (!initializedRef.current) {
      initializedRef.current = true;
      currentRef.current = { ...targetCoordinate };
      setDisplayCoord({ ...targetCoordinate });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetCoordinate.latitude, targetCoordinate.longitude, glideEnabled]);

  // ========================================================================
  // GLIDE ANIMATION LOOP
  // ========================================================================
  useEffect(() => {
    if (!glideEnabled) return;

    mountedRef.current = true;

    const animate = () => {
      if (!mountedRef.current) return;

      const current = currentRef.current;
      const target = targetRef.current;
      if (!current || !target) return;

      // Guard against NaN/Infinity coordinates (can happen during GPS fluctuation)
      if (
        !isFinite(current.latitude) || !isFinite(current.longitude) ||
        !isFinite(target.latitude) || !isFinite(target.longitude)
      ) {
        // If target is valid, snap to it; otherwise skip frame
        if (isFinite(target.latitude) && isFinite(target.longitude)) {
          currentRef.current = { ...target };
          setDisplayCoord({ ...target });
        }
        return;
      }

      // Check convergence
      if (hasConverged(current, target)) {
        if (current.latitude !== target.latitude ||
            current.longitude !== target.longitude) {
          currentRef.current = { ...target };
          setDisplayCoord({ ...currentRef.current });
        }
        return;
      }

      // Calculate distance for adaptive lerp
      const dist = calculateDistance(
        current.latitude,
        current.longitude,
        target.latitude,
        target.longitude
      );

      // Guard against impossible distances (teleport / GPS ghost)
      if (!isFinite(dist) || dist > 1000) {
        currentRef.current = { ...target };
        setDisplayCoord({ ...target });
        return;
      }

      const lerpFactor = getAdaptiveLerpFactor(dist, speedRef.current);

      // Interpolate
      const interpolated = lerpCoordinate(
        current,
        target,
        lerpFactor
      );

      currentRef.current = interpolated;
      setDisplayCoord({ ...interpolated });
    };

    intervalRef.current = setInterval(animate, FRAME_INTERVAL);

    return () => {
      mountedRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [glideEnabled]);

  return (
    <Marker
      key="user-location-marker-glide"
      coordinate={displayCoord}
      anchor={anchor}
      flat={flat}
      tracksViewChanges={tracksViewChanges}
    >
      {children}
    </Marker>
  );
}, (prev, next) => {
  // Custom comparison: only re-render when target changes or glide state changes
  // The internal animation updates displayCoord without needing parent re-render
  return (
    prev.targetCoordinate.latitude === next.targetCoordinate.latitude &&
    prev.targetCoordinate.longitude === next.targetCoordinate.longitude &&
    prev.glideEnabled === next.glideEnabled &&
    prev.tracksViewChanges === next.tracksViewChanges &&
    prev.speed === next.speed
  );
});

MagneticGlideMarker.displayName = 'MagneticGlideMarker';
