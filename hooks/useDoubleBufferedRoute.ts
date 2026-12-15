/**
 * Double-Buffered Route Hook - TRUE OVERLAY SWAP PATTERN
 *
 * Implements a strict "Add First, Remove Second" route swapping system that
 * prevents ANY visual flicker, empty states, or "Null Island" appearances.
 *
 * ARCHITECTURE:
 * - activeBuffer: currently displayed route (foreground, higher z-index)
 * - backgroundBuffer: previous route kept visible during transition (lower z-index)
 * - Add-First-Remove-Second: new route renders ON TOP of old route,
 *   then old route is removed after new route is fully visible
 * - ZERO frames with no overlays: map ALWAYS has at least one route during transitions
 *
 * ═══════════════════════════════════════════════════════════════════════════════
 * CRITICAL MEMORY SAFETY DESIGN — WHY NO MUTATION IN SETSTATE:
 * ═══════════════════════════════════════════════════════════════════════════════
 * react-native-maps native Polyline components hold a direct reference to the
 * coordinate arrays passed as props. If we zero those arrays (arr.length = 0)
 * inside a setState updater, the native bridge reads an empty array from a
 * component it still considers mounted → native crash on first swipe.
 *
 * SAFE PATTERN USED HERE:
 *   const prevCoords = stateRef.current.backgroundBuffer?.coordinates ?? null;
 *   setState(() => ({ ...newState }));   // ← pure, NO side effects
 *   if (prevCoords) scheduleZero(prevCoords);  // post-commit cleanup
 *
 * ANTI-PATTERN THAT CAUSES CRASHES (DO NOT USE):
 *   setState(prev => {
 *     prev.backgroundBuffer.coordinates.length = 0;  // ← MUTATION before commit!
 *     return { ...newState };
 *   });
 *
 * The synchronous state ref (stateRef) mirrors the React state and allows reading
 * the PREVIOUS buffer references before calling setState. This is the key to
 * safe pre-commit capture without the async-updater timing trap.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { useRef, useState, useCallback, useEffect } from 'react';
import { isValidCoordinate } from '@/utils/coordinateValidation';
import { filterAndValidateRoute } from '@/utils/routeValidation';

// ─────────────────────────────────────────────────────────────────────────────
// SAFE ARRAY ZEROING
// ─────────────────────────────────────────────────────────────────────────────
// React (Hermes runtime) and the native bridge may freeze coordinate arrays
// under certain conditions (dev-mode Object.freeze, native bridge immutable
// snapshots, or Hermes internal optimisations for arrays passed across the
// bridge). When this happens `arr.length = 0` throws:
//
//   "Cannot assign to read-only property 'length'"
//
// Wrapping in try/catch is the safest defensive pattern: if the array IS
// mutable we release native memory immediately; if it's frozen, we silently
// skip and let the GC reclaim it when all references are released.
// ─────────────────────────────────────────────────────────────────────────────
function safeZeroArray(arr: unknown[] | null | undefined): void {
  if (!arr || arr.length === 0) return;
  try {
    arr.length = 0;
  } catch {
    // Array is frozen/sealed — memory will be reclaimed by GC.
  }
}

export interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface RouteBuffer {
  id: string;
  coordinates: RouteCoordinate[];
  color: string;
  width: number;
  dashPattern?: number[];
  timestamp: number;
  zIndex: number;
}

interface DoubleBufferedRouteState {
  activeBuffer: RouteBuffer | null;
  backgroundBuffer: RouteBuffer | null;
  isTransitioning: boolean;
}

interface UseDoubleBufferedRouteOptions {
  /** Unique identifier for this route instance (for debugging) */
  routeId: string;
  /** Minimum number of valid coordinates required (default: 2) */
  minCoordinates?: number;
  /** Enable verbose logging (default: false) */
  debug?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Coordinate validation (geospatial firewall)
// ─────────────────────────────────────────────────────────────────────────────
function validateCoords(
  coords: RouteCoordinate[],
  routeId: string,
  debug: boolean
): RouteCoordinate[] {
  const EPSILON = 0.00001;
  return coords.filter((c, i) => {
    if (!c) return false;
    if (c.latitude === 0 && c.longitude === 0) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Null Island rejected`);
      return false;
    }
    if (Math.abs(c.latitude) < EPSILON && Math.abs(c.longitude) < EPSILON) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Near-zero rejected`, c);
      return false;
    }
    if (Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180) {
      if (debug) console.error(`🚫 [${routeId}][${i}] Out-of-bounds rejected`, c);
      return false;
    }
    if (!isValidCoordinate(c)) {
      if (debug) console.warn(`🚫 [${routeId}][${i}] Validation failed`);
      return false;
    }
    return true;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────────────────────────────────────
export function useDoubleBufferedRoute(options: UseDoubleBufferedRouteOptions) {
  const { routeId, minCoordinates = 2, debug = false } = options;

  const [state, setState] = useState<DoubleBufferedRouteState>({
    activeBuffer: null,
    backgroundBuffer: null,
    isTransitioning: false,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // SYNCHRONOUS STATE REF
  // ─────────────────────────────────────────────────────────────────────────
  // Mirrors `state` and is updated synchronously in the render body (before any
  // effects). Allows reading the CURRENT buffer references synchronously before
  // calling setState, which is the key to capturing arrays for safe post-commit
  // cleanup without running setState updater functions as side-effecting closures.
  //
  // React guarantees that the assignment `stateRef.current = state` in the render
  // body runs before any child renders or effects. So when updateRoute runs (from
  // an event handler), stateRef.current accurately reflects the rendered state.
  const stateRef = useRef<DoubleBufferedRouteState>(state);
  stateRef.current = state; // Synchronous assignment — always current in render

  const counterRef = useRef(0);

  // ─────────────────────────────────────────────────────────────────────────
  // RAF + Timer refs (for proper cancellation on rapid swipes)
  // ─────────────────────────────────────────────────────────────────────────
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const bgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPending = useCallback(() => {
    if (bgTimerRef.current !== null) {
      clearTimeout(bgTimerRef.current);
      bgTimerRef.current = null;
    }
    if (raf1Ref.current !== null) {
      cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // Post-commit deferred zero — with RAF tracking
  // ─────────────────────────────────────────────────────────────────────────
  // Zeros a coordinate array AFTER React has committed the state update and
  // removed the Polyline from the native tree. The double-RAF ensures we're
  // past the commit phase when the zeroing fires.
  //
  // STABILITY FIX: Track pending zero-RAF IDs so they can be cancelled on
  // unmount. The previous untracked pattern caused RAF callbacks to fire
  // after the component had unmounted, zeroing arrays that were already
  // freed — harmless but wasteful. More importantly, during rapid swiping,
  // dozens of untracked double-RAF chains would stack up in the JS timer
  // queue, adding latency pressure.
  const pendingZeroRafsRef = useRef<Set<number>>(new Set());

  const scheduleZero = useCallback((arr: RouteCoordinate[]) => {
    const outerRafId = requestAnimationFrame(() => {
      pendingZeroRafsRef.current.delete(outerRafId);
      const innerRafId = requestAnimationFrame(() => {
        pendingZeroRafsRef.current.delete(innerRafId);
        safeZeroArray(arr);
      });
      pendingZeroRafsRef.current.add(innerRafId);
    });
    pendingZeroRafsRef.current.add(outerRafId);
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // BRIDGE THROTTLE: Minimum interval between route updates (ms)
  // ─────────────────────────────────────────────────────────────────────────
  // Prevents the native map bridge from being flooded with Polyline
  // coordinate arrays during rapid carousel swiping. Each updateRoute call
  // sends N coordinates across the bridge (via Polyline props). If calls
  // arrive faster than the native side can process them, the command queue
  // overflows and the app crashes. 60ms ≈ ~4 updates/sec — more than
  // enough for smooth visual transitions during carousel browsing.
  const MIN_UPDATE_INTERVAL_MS = 60;
  const lastUpdateTimestampRef = useRef(0);

  // ─────────────────────────────────────────────────────────────────────────
  // updateRoute — TRUE DOUBLE-BUFFER OVERLAY SWAP
  // ─────────────────────────────────────────────────────────────────────────
  const updateRoute = useCallback(
    (
      coordinates: RouteCoordinate[],
      opts: {
        color: string;
        width: number;
        dashPattern?: number[];
        zIndex?: number;
      }
    ) => {
      // ── BRIDGE THROTTLE: Skip if too soon after last update ───────────────
      const now = Date.now();
      if (now - lastUpdateTimestampRef.current < MIN_UPDATE_INTERVAL_MS) {
        if (debug) console.log(`⏱️ [${routeId}] Throttled: ${now - lastUpdateTimestampRef.current}ms since last update`);
        return;
      }
      lastUpdateTimestampRef.current = now;

      const updateId = `${routeId}-${counterRef.current++}`;

      // ── Step 1: Cancel stale async callbacks from prior updateRoute ────────
      cancelPending();

      // ── Step 2: Geospatial firewall ────────────────────────────────────────
      const filtered = filterAndValidateRoute(coordinates, minCoordinates, routeId);
      if (!filtered.isValid) {
        if (__DEV__) console.error(`🚫 [${routeId}] Rejected: ${filtered.reason}`);
        return;
      }
      const valid = validateCoords(filtered.validCoordinates!, routeId, debug);
      if (valid.length < minCoordinates) {
        if (__DEV__)
          console.error(
            `🚫 [${routeId}] Rejected: only ${valid.length} valid coords (need ${minCoordinates})`
          );
        return;
      }

      // ── Step 3: Capture previous buffers SYNCHRONOUSLY via stateRef ───────
      // This is safe because stateRef.current = state runs synchronously in the
      // render body, so by the time any event handler calls updateRoute, the ref
      // reflects the most recently committed state.
      const prevActive = stateRef.current.activeBuffer;
      const prevBg = stateRef.current.backgroundBuffer;

      // ── Step 4: Pure setState — NO side effects, NO mutations ──────────────
      setState(() => ({
        backgroundBuffer: prevActive
          ? { ...prevActive, zIndex: prevActive.zIndex ?? 1 }
          : null,
        activeBuffer: {
          id: updateId,
          coordinates: valid,
          color: opts.color,
          width: opts.width,
          dashPattern: opts.dashPattern,
          timestamp: Date.now(),
          zIndex: (opts.zIndex ?? 1) + 10, // Higher z-index = renders on top
        },
        isTransitioning: true,
      }));

      if (debug) console.log(`🔄 [${routeId}] Swap initiated (ID: ${updateId})`);

      // ── Step 5: Deferred cleanup of orphaned prev background ───────────────
      // If a background buffer was already visible when this update arrived
      // (rapid-swipe), it's immediately evicted (replaced by prevActive).
      // Schedule its zero POST-COMMIT so the native Polyline is already gone.
      if (prevBg?.coordinates && prevBg.coordinates !== prevActive?.coordinates) {
        if (debug) console.log(`♻️ [${routeId}] Orphaned bg zeroed (rapid-swipe)`);
        scheduleZero(prevBg.coordinates);
      }

      // ── Step 6: Remove background after new route renders ─────────────────
      // Two RAFs give the native bridge time to render the new active route.
      // Then a 80ms timer removes the background for a visually seamless swap.
      raf1Ref.current = requestAnimationFrame(() => {
        raf1Ref.current = null;
        raf2Ref.current = requestAnimationFrame(() => {
          raf2Ref.current = null;

          // Capture background synchronously before clearing it
          const bgToRemove = stateRef.current.backgroundBuffer;

          bgTimerRef.current = setTimeout(() => {
            bgTimerRef.current = null;

            setState(prev => ({
              ...prev,
              backgroundBuffer: null,
              isTransitioning: false,
            }));

            // Deferred zero: native Polyline already removed by setState above
            if (bgToRemove?.coordinates) {
              scheduleZero(bgToRemove.coordinates);
            }

            if (debug) console.log(`✅ [${routeId}] Swap complete`);
          }, 80);
        });
      });
    },
    [routeId, minCoordinates, debug, cancelPending, scheduleZero]
  );

  // ─────────────────────────────────────────────────────────────────────────
  // clearRoute
  // ─────────────────────────────────────────────────────────────────────────
  const clearRoute = useCallback(() => {
    if (debug) console.log(`🧹 [${routeId}] clearRoute`);
    cancelPending();

    // Capture BEFORE setState (synchronous via stateRef)
    const activeCoords = stateRef.current.activeBuffer?.coordinates ?? null;
    const bgCoords = stateRef.current.backgroundBuffer?.coordinates ?? null;

    setState(() => ({
      activeBuffer: null,
      backgroundBuffer: null,
      isTransitioning: false,
    }));

    // Deferred zero after React unmounts Polylines
    if (activeCoords) scheduleZero(activeCoords);
    if (bgCoords && bgCoords !== activeCoords) scheduleZero(bgCoords);
  }, [routeId, debug, cancelPending, scheduleZero]);

  // ─────────────────────────────────────────────────────────────────────────
  // forceUpdate — bypass buffering (use sparingly)
  // ─────────────────────────────────────────────────────────────────────────
  const forceUpdate = useCallback(
    (
      coordinates: RouteCoordinate[],
      opts: { color: string; width: number; dashPattern?: number[]; zIndex?: number }
    ) => {
      if (debug) console.warn(`⚠️ [${routeId}] forceUpdate bypassing buffer`);
      cancelPending();

      const filtered = filterAndValidateRoute(coordinates, minCoordinates, routeId);
      if (!filtered.isValid) {
        if (__DEV__) console.error(`🚫 [${routeId}] forceUpdate rejected: ${filtered.reason}`);
        return;
      }
      const valid = validateCoords(filtered.validCoordinates!, routeId, debug);
      if (valid.length < minCoordinates) {
        if (__DEV__) console.error(`🚫 [${routeId}] forceUpdate rejected: insufficient valid coords`);
        return;
      }

      // Capture before overwriting
      const prevActive = stateRef.current.activeBuffer?.coordinates ?? null;
      const prevBg = stateRef.current.backgroundBuffer?.coordinates ?? null;

      setState(() => ({
        activeBuffer: {
          id: `${routeId}-force-${counterRef.current++}`,
          coordinates: valid,
          color: opts.color,
          width: opts.width,
          dashPattern: opts.dashPattern,
          timestamp: Date.now(),
          zIndex: opts.zIndex ?? 1,
        },
        backgroundBuffer: null,
        isTransitioning: false,
      }));

      if (prevActive) scheduleZero(prevActive);
      if (prevBg && prevBg !== prevActive) scheduleZero(prevBg);
    },
    [routeId, minCoordinates, debug, cancelPending, scheduleZero]
  );

  // ─────────────────────────────────────────────────────────────────────────
  // Cleanup on unmount
  // ─────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      cancelPending();
      // Cancel all pending scheduleZero RAF callbacks to prevent post-unmount work
      pendingZeroRafsRef.current.forEach((id) => cancelAnimationFrame(id));
      pendingZeroRafsRef.current.clear();
      // At unmount the native tree is being torn down, so it's safe to zero
      // coordinate arrays immediately (native components are already unmounted).
      // Use safeZeroArray to guard against frozen arrays (React dev mode /
      // Hermes bridge immutability).
      const s = stateRef.current;
      safeZeroArray(s.activeBuffer?.coordinates);
      if (
        s.backgroundBuffer?.coordinates &&
        s.backgroundBuffer.coordinates !== s.activeBuffer?.coordinates
      ) {
        safeZeroArray(s.backgroundBuffer.coordinates);
      }
    };
  }, [cancelPending]);

  return {
    /** Currently visible route (foreground, higher z-index). Always safe to render. */
    activeRoute: state.activeBuffer,
    /** Previous route kept visible during transition (lower z-index). Null when stable. */
    backgroundRoute: state.backgroundBuffer,
    /** True while a transition is in progress. */
    isUpdating: state.isTransitioning,
    updateRoute,
    clearRoute,
    forceUpdate,
  };
}
