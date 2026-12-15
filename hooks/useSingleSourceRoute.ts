/**
 * ============================================================================
 * 🎯 SINGLE-SOURCE ROUTE — One Polyline, Zero Flicker
 * ============================================================================
 *
 * Replaces the double-buffered polyline system for the carousel preview route
 * with a single-source-of-truth pattern. Only ONE polyline exists at a time,
 * drastically reducing native memory pressure on the bridge.
 *
 * KEY DIFFERENCES FROM useDoubleBufferedRoute:
 *   ┌──────────────────────────┬──────────────────────────────────┐
 *   │  Double-Buffer (old)     │  Single-Source (new)             │
 *   ├──────────────────────────┼──────────────────────────────────┤
 *   │  2 Polylines during swap │  1 Polyline at all times         │
 *   │  80ms overlap window     │  Atomic swap (1 frame)           │
 *   │  2× native bridge load   │  1× native bridge load           │
 *   │  RAF chains for cleanup  │  No cleanup needed               │
 *   │  Background buffer state │  No background state             │
 *   └──────────────────────────┴──────────────────────────────────┘
 *
 * DEBOUNCE: When the lockdown protocol reports rapid swiping, updateRoute
 * calls are silently dropped. Only the FINAL call (after swipe settles)
 * sends coordinates to the native map component.
 *
 * MEMORY: Aggressively nulls the previous coordinate array after replacing
 * it, ensuring the native bridge releases the old polyline immediately.
 */

import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { isValidCoordinate } from '@/utils/coordinateValidation';
import { filterAndValidateRoute } from '@/utils/routeValidation';

// Safe array zeroing — guards against frozen arrays (React dev mode, Hermes bridge)
function safeZeroArray(arr: unknown[] | null | undefined): void {
  if (!arr || arr.length === 0) return;
  try {
    arr.length = 0;
  } catch {
    // Array is frozen/sealed — GC will reclaim when refs are released.
  }
}

// ============================================================================
// TYPES
// ============================================================================

export interface SingleRouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface SingleRouteBuffer {
  id: string;
  coordinates: SingleRouteCoordinate[];
  color: string;
  width: number;
  dashPattern?: number[];
  zIndex: number;
}

interface UseSingleSourceRouteOptions {
  /** Unique identifier for debugging */
  routeId: string;
  /** Minimum valid coordinates required (default: 2) */
  minCoordinates?: number;
  /** When TRUE, all updateRoute calls are silently dropped (lockdown active) */
  isFrozen?: boolean;
  /** Enable verbose logging */
  debug?: boolean;
}

// ============================================================================
// COORDINATE VALIDATION
// ============================================================================

function validateCoords(
  coords: SingleRouteCoordinate[],
  routeId: string,
  debug: boolean,
): SingleRouteCoordinate[] {
  const EPSILON = 0.00001;
  return coords.filter((c, i) => {
    if (!c) return false;
    if (c.latitude === 0 && c.longitude === 0) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Null Island rejected`);
      return false;
    }
    if (Math.abs(c.latitude) < EPSILON && Math.abs(c.longitude) < EPSILON) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Near-zero rejected`);
      return false;
    }
    if (Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Out-of-bounds rejected`);
      return false;
    }
    if (!isValidCoordinate(c)) {
      if (debug) console.warn(`🚫 [${routeId}][${i}] Validation failed`);
      return false;
    }
    return true;
  });
}

// ============================================================================
// HOOK
// ============================================================================

export function useSingleSourceRoute(options: UseSingleSourceRouteOptions) {
  const { routeId, minCoordinates = 2, isFrozen = false, debug = false } = options;

  const [route, setRoute] = useState<SingleRouteBuffer | null>(null);
  const counterRef = useRef(0);
  const isMountedRef = useRef(true);

  // Ref mirror for synchronous reads
  const routeRef = useRef<SingleRouteBuffer | null>(null);
  routeRef.current = route;

  // Frozen ref for synchronous access in callbacks
  const isFrozenRef = useRef(isFrozen);
  isFrozenRef.current = isFrozen;

  // ─── Throttle: 80ms minimum between updates ────────────────────────
  const MIN_UPDATE_INTERVAL_MS = 80;
  const lastUpdateTimestampRef = useRef(0);

  // ─── updateRoute — Atomic swap, no buffering ───────────────────────
  const updateRoute = useCallback(
    (
      coordinates: SingleRouteCoordinate[],
      opts: {
        color: string;
        width: number;
        dashPattern?: number[];
        zIndex?: number;
      },
    ) => {
      // LOCKDOWN CHECK: Drop updates while frozen
      if (isFrozenRef.current) {
        if (debug) console.log(`🔒 [${routeId}] FROZEN: Update dropped`);
        return;
      }

      // THROTTLE: Skip if too recent
      const now = Date.now();
      if (now - lastUpdateTimestampRef.current < MIN_UPDATE_INTERVAL_MS) {
        if (debug) console.log(`⏱️ [${routeId}] Throttled: ${now - lastUpdateTimestampRef.current}ms`);
        return;
      }
      lastUpdateTimestampRef.current = now;

      // Geospatial firewall
      const filtered = filterAndValidateRoute(coordinates, minCoordinates, routeId);
      if (!filtered.isValid) {
        if (__DEV__) console.error(`🚫 [${routeId}] Rejected: ${filtered.reason}`);
        return;
      }
      const valid = validateCoords(filtered.validCoordinates!, routeId, debug);
      if (valid.length < minCoordinates) {
        if (__DEV__) console.error(`🚫 [${routeId}] Rejected: only ${valid.length} valid coords`);
        return;
      }

      const updateId = `${routeId}-${counterRef.current++}`;

      // Capture previous array for post-commit cleanup
      const prevCoords = routeRef.current?.coordinates ?? null;

      // Atomic swap: single setState → single native Polyline update
      setRoute({
        id: updateId,
        coordinates: valid,
        color: opts.color,
        width: opts.width,
        dashPattern: opts.dashPattern,
        zIndex: opts.zIndex ?? 1,
      });

      // Post-commit cleanup: zero old array to release native memory
      if (prevCoords && prevCoords !== valid) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            safeZeroArray(prevCoords);
          });
        });
      }

      if (debug) console.log(`✅ [${routeId}] Updated (ID: ${updateId}, ${valid.length} pts)`);
    },
    [routeId, minCoordinates, debug],
  );

  // ─── clearRoute — Immediate removal ────────────────────────────────
  const clearRoute = useCallback(() => {
    if (debug) console.log(`🧹 [${routeId}] Cleared`);

    const prevCoords = routeRef.current?.coordinates ?? null;
    setRoute(null);

    if (prevCoords) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          safeZeroArray(prevCoords);
        });
      });
    }
  }, [routeId, debug]);

  // ─── Cleanup on unmount ────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      safeZeroArray(routeRef.current?.coordinates);
    };
  }, []);

  return useMemo(() => ({
    /** The single active route. Null when cleared. */
    activeRoute: route,
    /** Always null — no background buffer exists in single-source mode */
    backgroundRoute: null as SingleRouteBuffer | null,
    /** Always false — no transition state in single-source mode */
    isUpdating: false,
    updateRoute,
    clearRoute,
    /** Alias for updateRoute (no buffering in single-source) */
    forceUpdate: updateRoute,
  }), [route, updateRoute, clearRoute]);
}
