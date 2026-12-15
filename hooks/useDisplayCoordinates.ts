/**
 * ========================================================================
 * 🎯 UBER-STYLE DISPLAY COORDINATE LAYER
 * ========================================================================
 *
 * This hook implements a "Display Layer" pattern for map coordinates that
 * provides buttery-smooth, glitch-free marker transitions like Uber.
 *
 * KEY CONCEPTS:
 * 1. HANDSHAKE SETTLEMENT: Coordinates only become "committed" after passing
 *    validation for 2+ consecutive frames (16ms minimum).
 * 2. VISUAL SNAPSHOTTING: During swipes/transitions, markers freeze at last
 *    valid position until new coordinates are fully computed and verified.
 * 3. ASYNC GUARD: The native map bridge never sees transient/invalid coordinates.
 * 4. TRANSITION MASKING: Destination markers hide during swipes until settled.
 *
 * The native map <Marker> components should ONLY receive coordinates from
 * this layer's "committed" state - never directly from async computations.
 *
 * PERFORMANCE FIX v2:
 * - Settlement loop pauses when there's no active pending work (instead of
 *   running at 60fps continuously). Prevents wasted CPU and potential for
 *   cascading re-renders from 60fps functional setState calls.
 * - Transitioning state tracked in refs to avoid calling setState on every
 *   animation frame. Only calls setState when state ACTUALLY changes.
 */

import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { isNearNullIsland } from '@/utils/coordinateFirewall';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface DisplayCoordinateState {
  // The coordinate the map should actually display (committed/verified)
  committed: LatLng | null;
  // Whether the coordinate is in a transition state (don't show destination markers)
  isTransitioning: boolean;
  // Whether the coordinate has been verified for display
  isVerified: boolean;
  // Frame count since last coordinate change (for settlement detection)
  settlementFrames: number;
}

interface PendingCoordinate {
  coord: LatLng;
  timestamp: number;
  frameCount: number;
}

// Settlement requirements
const MIN_SETTLEMENT_FRAMES = 2; // Must be stable for 2+ frames
const MIN_SETTLEMENT_TIME_MS = 32; // ~2 frames at 60fps
const SWIPE_DEBOUNCE_MS = 150; // Debounce during active swiping
// How often the loop checks for work when there's no active pending (saves CPU)
const IDLE_POLL_INTERVAL_MS = 100;

/**
 * Fast coordinate validation - returns false for any suspicious coordinate
 */
function isCoordinateValid(coord: LatLng | null | undefined): coord is LatLng {
  if (!coord) return false;
  if (isNearNullIsland(coord)) return false;
  if (!Number.isFinite(coord.latitude) || !Number.isFinite(coord.longitude)) return false;
  return true;
}

/**
 * Check if two coordinates are effectively the same (within ~1 meter)
 */
function coordinatesMatch(a: LatLng | null, b: LatLng | null): boolean {
  if (!a || !b) return a === b;
  const EPSILON = 0.00001; // ~1 meter
  return (
    Math.abs(a.latitude - b.latitude) < EPSILON &&
    Math.abs(a.longitude - b.longitude) < EPSILON
  );
}

export interface UseDisplayCoordinatesOptions {
  // Whether a swipe gesture is currently in progress
  isSwipeInProgress?: boolean;
  // Whether async computation is happening (route finding, etc.)
  isComputing?: boolean;
  // Whether we're in a selecting/carousel state
  isSelecting?: boolean;
}

export interface UseDisplayCoordinatesReturn {
  // User location state
  userCoordinate: DisplayCoordinateState;
  // Destination marker state
  destinationCoordinate: DisplayCoordinateState;

  // Update functions (these queue coordinates for settlement)
  updateUserCoordinate: (coord: LatLng | null) => void;
  updateDestinationCoordinate: (coord: LatLng | null) => void;

  // Force snapshot current state (use during swipe start)
  snapshotCurrentState: () => void;

  // Clear destination (use when changing missions)
  clearDestination: () => void;

  // Check if destination should be visible
  shouldShowDestination: boolean;
}

export function useDisplayCoordinates(
  options: UseDisplayCoordinatesOptions = {}
): UseDisplayCoordinatesReturn {
  const { isSwipeInProgress = false, isComputing = false, isSelecting = false } = options;

  // ========================================================================
  // COMMITTED STATE: What the map actually displays
  // ========================================================================
  const [userState, setUserState] = useState<DisplayCoordinateState>({
    committed: null,
    isTransitioning: false,
    isVerified: false,
    settlementFrames: 0,
  });

  const [destState, setDestState] = useState<DisplayCoordinateState>({
    committed: null,
    isTransitioning: false,
    isVerified: false,
    settlementFrames: 0,
  });

  // ========================================================================
  // PENDING COORDINATES: Awaiting settlement verification
  // ========================================================================
  const pendingUserRef = useRef<PendingCoordinate | null>(null);
  const pendingDestRef = useRef<PendingCoordinate | null>(null);

  // Last snapshot for visual freezing during transitions
  const userSnapshotRef = useRef<LatLng | null>(null);
  const destSnapshotRef = useRef<LatLng | null>(null);

  // Swipe state tracking
  const lastSwipeTimeRef = useRef<number>(0);
  const swipeActiveRef = useRef<boolean>(false);

  // ========================================================================
  // REF-BASED TRANSITIONING TRACKERS
  // ========================================================================
  // Track the current isTransitioning state in refs so the settlement loop
  // can check whether setState is needed WITHOUT calling setState on every
  // frame. This prevents 60fps functional setState calls when the state
  // hasn't actually changed.
  const userIsTransitioningRef = useRef<boolean>(false);
  const destIsTransitioningRef = useRef<boolean>(false);

  // Signal the loop that there's new pending work to settle
  const loopWakeupRef = useRef<(() => void) | null>(null);

  // ========================================================================
  // PROP REFS: Read props inside the settlement loop WITHOUT re-creating it
  // ========================================================================
  // STABILITY FIX: The previous implementation listed [isSwipeInProgress, isComputing]
  // as effect dependencies, which tore down and recreated the entire settlement loop
  // (including its RAF chain) on every swipe start/end toggle. During rapid carousel
  // swiping this caused RAF IDs to leak and the loop to be in a perpetual setup/teardown
  // cycle — contributing to native bridge congestion. Using refs allows the loop to read
  // the latest prop values without the effect ever being recreated.
  const isSwipeInProgressRef = useRef(isSwipeInProgress);
  isSwipeInProgressRef.current = isSwipeInProgress;
  const isComputingRef = useRef(isComputing);
  isComputingRef.current = isComputing;

  // ========================================================================
  // SETTLEMENT LOOP: Runs efficiently when work is pending
  // ========================================================================
  useEffect(() => {
    let rafId: number | null = null;
    let idleTimerId: ReturnType<typeof setTimeout> | null = null;
    let running = true;

    // Schedule the next loop tick using RAF (active mode) or setTimeout (idle mode)
    const scheduleNext = (hasActivePendingWork: boolean) => {
      if (!running) return;
      if (hasActivePendingWork) {
        // Active: use rAF for frame-accurate settlement timing
        rafId = requestAnimationFrame(settlementLoop);
      } else {
        // Idle: use a slower poll to check for new work without burning CPU
        idleTimerId = setTimeout(() => {
          if (running) {
            rafId = requestAnimationFrame(settlementLoop);
          }
        }, IDLE_POLL_INTERVAL_MS);
      }
    };

    // Expose wakeup function so updateUserCoordinate can restart the loop immediately
    loopWakeupRef.current = () => {
      if (!running) return;
      // Cancel idle timer and immediately schedule a rAF
      if (idleTimerId !== null) {
        clearTimeout(idleTimerId);
        idleTimerId = null;
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(settlementLoop);
      }
    };

    const settlementLoop = () => {
      rafId = null;
      if (!running) return;

      const now = Date.now();
      // Read latest prop values from refs (loop is never recreated)
      const swipeInProgress = isSwipeInProgressRef.current;
      const computing = isComputingRef.current;

      // Track swipe state
      if (swipeInProgress) {
        lastSwipeTimeRef.current = now;
        swipeActiveRef.current = true;
      } else if (now - lastSwipeTimeRef.current > SWIPE_DEBOUNCE_MS) {
        swipeActiveRef.current = false;
      }

      let hasPendingWork = swipeInProgress || swipeActiveRef.current || computing;

      // ========================================================================
      // USER COORDINATE SETTLEMENT
      // ========================================================================
      if (pendingUserRef.current) {
        hasPendingWork = true;

        if (!swipeActiveRef.current && !computing) {
          const pending = pendingUserRef.current;
          pending.frameCount++;

          const timeSinceChange = now - pending.timestamp;
          const hasSettled =
            pending.frameCount >= MIN_SETTLEMENT_FRAMES &&
            timeSinceChange >= MIN_SETTLEMENT_TIME_MS;

          if (hasSettled && isCoordinateValid(pending.coord)) {
            // Coordinate has settled — commit it
            userIsTransitioningRef.current = false;
            setUserState({
              committed: { ...pending.coord },
              isTransitioning: false,
              isVerified: true,
              settlementFrames: pending.frameCount,
            });
            userSnapshotRef.current = { ...pending.coord };
            pendingUserRef.current = null;
            hasPendingWork = !!pendingDestRef.current || swipeActiveRef.current || computing;
          } else if (!userIsTransitioningRef.current) {
            // Not yet settled, but not yet marked as transitioning in state
            userIsTransitioningRef.current = true;
            setUserState(prev => prev.isTransitioning ? prev : ({ ...prev, isTransitioning: true }));
          }
        } else if (!userIsTransitioningRef.current) {
          // Blocked by swipe/computing — mark as transitioning (once)
          userIsTransitioningRef.current = true;
          setUserState(prev => prev.isTransitioning ? prev : ({ ...prev, isTransitioning: true }));
        }
      }

      // ========================================================================
      // DESTINATION COORDINATE SETTLEMENT
      // ========================================================================
      if (pendingDestRef.current) {
        hasPendingWork = true;

        if (!swipeActiveRef.current && !computing) {
          const pending = pendingDestRef.current;
          pending.frameCount++;

          const timeSinceChange = now - pending.timestamp;
          const hasSettled =
            pending.frameCount >= MIN_SETTLEMENT_FRAMES &&
            timeSinceChange >= MIN_SETTLEMENT_TIME_MS;

          if (hasSettled && isCoordinateValid(pending.coord)) {
            // Coordinate has settled — commit it
            destIsTransitioningRef.current = false;
            setDestState({
              committed: { ...pending.coord },
              isTransitioning: false,
              isVerified: true,
              settlementFrames: pending.frameCount,
            });
            destSnapshotRef.current = { ...pending.coord };
            pendingDestRef.current = null;
          } else if (!destIsTransitioningRef.current) {
            destIsTransitioningRef.current = true;
            setDestState(prev => prev.isTransitioning ? prev : ({ ...prev, isTransitioning: true }));
          }
        } else if (!destIsTransitioningRef.current) {
          destIsTransitioningRef.current = true;
          setDestState(prev => prev.isTransitioning ? prev : ({ ...prev, isTransitioning: true }));
        }
      } else if ((computing || swipeActiveRef.current) && !destIsTransitioningRef.current) {
        // No pending dest coordinate, but we're in a compute/swipe state
        // Mark dest as transitioning (once) so it hides during the operation
        destIsTransitioningRef.current = true;
        setDestState(prev => prev.isTransitioning ? prev : ({ ...prev, isTransitioning: true }));
      }

      scheduleNext(hasPendingWork);
    };

    // Start the loop
    rafId = requestAnimationFrame(settlementLoop);

    return () => {
      running = false;
      loopWakeupRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (idleTimerId !== null) clearTimeout(idleTimerId);
    };
  // STABILITY FIX: Empty deps — loop runs once for the component lifetime.
  // Props are read via refs (isSwipeInProgressRef, isComputingRef) which are
  // updated synchronously in the render body. This prevents the loop from
  // being torn down and recreated on every swipe start/end toggle.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ========================================================================
  // UPDATE FUNCTIONS: Queue coordinates for settlement
  // ========================================================================

  const updateUserCoordinate = useCallback((coord: LatLng | null) => {
    if (!coord || !isCoordinateValid(coord)) {
      // Invalid coordinate - don't update, keep last valid
      return;
    }

    // Check if this is actually a new coordinate
    const currentCommitted = userSnapshotRef.current;
    if (coordinatesMatch(currentCommitted, coord)) {
      // Same coordinate - no need to update
      return;
    }

    // Queue for settlement
    pendingUserRef.current = {
      coord: { ...coord },
      timestamp: Date.now(),
      frameCount: 0,
    };

    // Wake up the loop immediately so it doesn't wait for the idle poll
    loopWakeupRef.current?.();
  }, []);

  const updateDestinationCoordinate = useCallback((coord: LatLng | null) => {
    if (!coord) {
      // Clearing destination
      pendingDestRef.current = null;
      destIsTransitioningRef.current = false;
      setDestState({
        committed: null,
        isTransitioning: false,
        isVerified: false,
        settlementFrames: 0,
      });
      destSnapshotRef.current = null;
      return;
    }

    if (!isCoordinateValid(coord)) {
      // Invalid coordinate - don't update, keep last valid (if any)
      console.warn('🚫 DISPLAY LAYER: Invalid destination coordinate rejected');
      return;
    }

    // Check if this is actually a new coordinate
    const currentCommitted = destSnapshotRef.current;
    if (coordinatesMatch(currentCommitted, coord)) {
      // Same coordinate - no need to update
      return;
    }

    // Queue for settlement (mark as transitioning immediately)
    destIsTransitioningRef.current = true;
    pendingDestRef.current = {
      coord: { ...coord },
      timestamp: Date.now(),
      frameCount: 0,
    };
    setDestState(prev => ({ ...prev, isTransitioning: true }));

    // Wake up the loop
    loopWakeupRef.current?.();
  }, []);

  // ========================================================================
  // SNAPSHOT: Freeze current state (call at swipe start)
  // ========================================================================
  const snapshotCurrentState = useCallback(() => {
    // Cancel any pending updates - we're freezing the display
    pendingDestRef.current = null;

    // Mark destination as transitioning (will hide during swipe)
    destIsTransitioningRef.current = true;
    setDestState(prev => ({ ...prev, isTransitioning: true }));

    console.log('📸 DISPLAY LAYER: State snapshotted for swipe transition');
  }, []);

  // ========================================================================
  // CLEAR DESTINATION: Use when changing missions
  // ========================================================================
  const clearDestination = useCallback(() => {
    pendingDestRef.current = null;
    destSnapshotRef.current = null;
    destIsTransitioningRef.current = true;
    setDestState({
      committed: null,
      isTransitioning: true,
      isVerified: false,
      settlementFrames: 0,
    });
  }, []);

  // ========================================================================
  // VISIBILITY LOGIC: Should destination be visible?
  // ========================================================================
  // STABILITY FIX v3: Derive ONLY from props and committed React state.
  // Previously this read `swipeActiveRef.current`, which is updated inside
  // the rAF settlement loop. That ref can change between renders WITHOUT
  // a corresponding setState, causing `shouldShowDestination` (and therefore
  // the useMemo below) to flip-flop when an unrelated re-render happens to
  // coincide with a rAF tick. Using the stable `isSwipeInProgress` prop
  // (derived from React state in the parent) eliminates this jitter source.
  const shouldShowDestination =
    !isSwipeInProgress &&
    !isComputing &&
    destState.isVerified &&
    destState.committed !== null &&
    !destState.isTransitioning;

  // ========================================================================
  // STABILITY FIX: Memoize return value to prevent creating a new object
  // on every render. Without this, any consumer that depends on `displayLayer`
  // in a useCallback/useEffect dep array would see a new reference on EVERY
  // render → recreated callbacks → potential infinite render loop on the
  // first swipe (same pattern as the useDoubleBufferedRoute fix).
  // ========================================================================
  return useMemo(() => ({
    userCoordinate: userState,
    destinationCoordinate: destState,
    updateUserCoordinate,
    updateDestinationCoordinate,
    snapshotCurrentState,
    clearDestination,
    shouldShowDestination,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [
    userState,
    destState,
    // Functions below are stable (useCallback with [] deps) — listed for completeness
    updateUserCoordinate,
    updateDestinationCoordinate,
    snapshotCurrentState,
    clearDestination,
    // shouldShowDestination is derived purely from isSwipeInProgress, isComputing,
    // and destState — all of which are already in deps (destState) or stable props.
    // Including it directly would be harmless but redundant.
    shouldShowDestination,
  ]);
}
