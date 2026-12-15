/**
 * ============================================================================
 * ⚙️ INERTIAL DAMPENING HOOK — Uber-Smooth Movement & Camera Stability
 * ============================================================================
 *
 * React hook that wraps the Inertial Dampening Engine and provides:
 * - 60fps Magnetic Glide position (smoothed marker coordinates)
 * - Flight Controller jitter scrubbing
 * - Stability Gates for camera zoom/altitude
 * - 2-second heading average for Follow Heading mode
 * - Anchor Logic for network hand-offs
 * - Stabilization active state (for visual indicators)
 *
 * This hook sits between the tracking engine and the UI layer.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  FlightController,
  StabilityGates,
  HeadingAverager,
  AnchorController,
  CinematicSpringConfig,
  getAdaptiveLerpFactor,
  lerpCoordinate,
  hasConverged,
  type DampenedCoordinate,
  type StabilityGateState,
  type CameraState,
  type AnchorState,
  type VelocityVector,
  type DampeningReport,
} from '@/utils/inertialDampening';
import { calculateDistance } from '@/utils/locationSmoothing';

// ============================================================================
// TYPES
// ============================================================================

export interface InertialDampeningState {
  /** Smoothed coordinate for marker display (60fps interpolated) */
  glideCoordinate: { latitude: number; longitude: number } | null;
  /** Averaged heading for camera rotation (2-second window) */
  averagedHeading: number;
  /** Raw heading stability (0-1) */
  headingStability: number;
  /** Whether the dampening system is actively smoothing */
  isStabilizing: boolean;
  /** Whether jitter was scrubbed on the last update */
  isJitterScrubbed: boolean;
  /** Current stability gate state */
  stabilityGate: StabilityGateState;
  /** Current anchor state */
  anchor: AnchorState;
  /** Current velocity vector */
  velocity: VelocityVector;
  /** Whether signal is considered stable (high quality, no transition) */
  isSignalStable: boolean;
  /** Cinematic camera duration based on current movement */
  cameraDuration: number;
  /** Recommended camera pitch for current speed */
  cameraPitch: number;
  /** Recommended camera zoom for current speed */
  cameraZoom: number;
  /** Pending reports (for journal integration) */
  pendingReports: DampeningReport[];
  /**
   * Real-time interpolated zoom/pitch values based on Date.now().
   * Unlike cameraPitch/cameraZoom which are only refreshed on GPS ticks,
   * this getter recomputes the cinematic glide progress every call.
   * Use this for camera effects that fire between GPS updates to prevent
   * step-wise jumps (the "popping" artifact).
   */
  getRealTimeCamera: () => { zoom: number; pitch: number; isTransitioning: boolean };
}

interface UseInertialDampeningOptions {
  /** Whether the system is active (typically during missions) */
  enabled?: boolean;
  /** Whether a network transition is in progress */
  isNetworkTransitioning?: boolean;
}

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Target frame rate for glide animation */
const TARGET_FPS = 30;
/** Frame interval in ms */
const FRAME_INTERVAL = Math.round(1000 / TARGET_FPS);
/** Maximum time between frames before resetting animation */
const MAX_FRAME_GAP = 500;

// ============================================================================
// HOOK
// ============================================================================

export function useInertialDampening(
  location: {
    latitude: number;
    longitude: number;
    accuracy: number | null;
    speed?: number | null;
    heading?: number | null;
    timestamp?: number;
  } | null,
  options: UseInertialDampeningOptions = {}
): InertialDampeningState {
  const { enabled = true, isNetworkTransitioning = false } = options;

  // ========================================================================
  // ENGINE INSTANCES (stable refs)
  // ========================================================================
  const flightControllerRef = useRef(new FlightController());
  const stabilityGatesRef = useRef(new StabilityGates());
  const headingAveragerRef = useRef(new HeadingAverager());
  const anchorControllerRef = useRef(new AnchorController());

  // ========================================================================
  // STATE
  // ========================================================================
  const [glideCoordinate, setGlideCoordinate] = useState<{ latitude: number; longitude: number } | null>(null);
  const [averagedHeading, setAveragedHeading] = useState<number>(0);
  const [headingStability, setHeadingStability] = useState<number>(1);
  const [isStabilizing, setIsStabilizing] = useState(false);
  const [isJitterScrubbed, setIsJitterScrubbed] = useState(false);
  const [stabilityGate, setStabilityGate] = useState<StabilityGateState>({
    zoomAllowed: false,
    pitchAllowed: false,
    speedTier: 'stationary',
    cameraState: 'STATIONARY',
    recommendedZoom: 17,
    recommendedPitch: 0,
    tierHoldDuration: 0,
    transitionProgress: 0,
  });
  const [anchor, setAnchor] = useState<AnchorState>({
    isAnchored: false,
    anchorCoordinate: null,
    reason: null,
    stableReadingCount: 0,
  });
  const [velocity, setVelocity] = useState<VelocityVector>({
    dlat: 0, dlon: 0, speed: 0, bearing: 0,
  });
  const [pendingReports, setPendingReports] = useState<DampeningReport[]>([]);

  // ========================================================================
  // ANIMATION REFS
  // ========================================================================
  const targetCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const currentCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const animFrameRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const mountedRef = useRef(true);
  /** Stable ref for speed — avoids tearing down/recreating the animation interval on every speed change */
  const speedRef = useRef<number>(0);
  /** Track previous isNetworkTransitioning to detect falling edge (true→false) */
  const prevNetworkTransitioningRef = useRef<boolean>(isNetworkTransitioning);

  // Cleanup
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (animFrameRef.current) {
        clearInterval(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, []);

  // ========================================================================
  // NETWORK TRANSITION FALLING-EDGE: Force-release anchor
  // ========================================================================
  // When isNetworkTransitioning goes from true → false (e.g., after
  // clearStaleTransition or normal recovery), the AnchorController may
  // still be engaged waiting for ANCHOR_RELEASE_COUNT good readings.
  // Force-release it immediately so the marker doesn't stay stuck at the
  // pre-transition position while GPS catches up.
  useEffect(() => {
    const wasTransitioning = prevNetworkTransitioningRef.current;
    prevNetworkTransitioningRef.current = isNetworkTransitioning;

    if (wasTransitioning && !isNetworkTransitioning) {
      if (anchorControllerRef.current.isCurrentlyAnchored()) {
        anchorControllerRef.current.forceRelease();
        // Propagate released state immediately
        setAnchor({
          isAnchored: false,
          anchorCoordinate: null,
          reason: null,
          stableReadingCount: 0,
        });
        // Drain any reports generated by the force-release
        const reports = anchorControllerRef.current.drainReports();
        if (reports.length > 0) {
          setPendingReports(prev => [...prev, ...reports].slice(-20));
        }
        if (__DEV__) {
          console.log('⚓ [InertialDampening] Anchor force-released on network transition clear');
        }
      }
    }
  }, [isNetworkTransitioning]);

  // ========================================================================
  // PROCESS LOCATION UPDATES THROUGH ENGINE
  // ========================================================================
  useEffect(() => {
    if (!location || !enabled) return;

    const now = location.timestamp ?? Date.now();
    const accuracy = location.accuracy ?? 10;
    const speed = location.speed ?? 0;

    // ── 1. Anchor Logic: Network hand-off anchoring ──────────────────────
    const anchorState = anchorControllerRef.current.evaluate(
      location.latitude,
      location.longitude,
      accuracy,
      isNetworkTransitioning,
      now
    );
    setAnchor(anchorState);

    // Get effective coordinate (may be anchored)
    const effectiveCoord = anchorControllerRef.current.getEffectiveCoordinate(
      location.latitude,
      location.longitude
    );

    // ── 2. Flight Controller: Jitter scrubbing + predictive pathing ─────
    const dampened = flightControllerRef.current.process(
      effectiveCoord.latitude,
      effectiveCoord.longitude,
      accuracy,
      speed,
      now
    );

    const vel = flightControllerRef.current.getVelocity();
    setVelocity(vel);
    speedRef.current = vel.speed;
    setIsJitterScrubbed(dampened.isPredicted);

    // ── 3. Stability Gates: Speed-based camera gating ───────────────────
    const gateState = stabilityGatesRef.current.evaluate(speed, now);
    setStabilityGate(gateState);

    // ── 4. Heading Averaging: 2-second directional average ──────────────
    if (location.heading != null && location.heading >= 0) {
      const avgHeading = headingAveragerRef.current.addReading(location.heading, now);
      const stability = headingAveragerRef.current.getStability();
      setAveragedHeading(avgHeading);
      setHeadingStability(stability);
    }

    // ── 5. Update target for Magnetic Glide animation ───────────────────
    const targetCoord = {
      latitude: dampened.latitude,
      longitude: dampened.longitude,
    };
    targetCoordRef.current = targetCoord;

    // Initialize current position on first update
    if (!currentCoordRef.current) {
      currentCoordRef.current = { ...targetCoord };
      setGlideCoordinate({ ...targetCoord });
    }

    // ── 6. Determine stabilization state ────────────────────────────────
    const stabilizing = dampened.isPredicted || anchorState.isAnchored || speed > 0.3;
    setIsStabilizing(stabilizing);

    // ── 7. Collect reports ───────────────────────────────────────────────
    const fcReports = flightControllerRef.current.drainReports();
    const acReports = anchorControllerRef.current.drainReports();
    const allReports = [...fcReports, ...acReports];
    if (allReports.length > 0) {
      setPendingReports(prev => [...prev, ...allReports].slice(-20));
    }

  }, [
    location?.latitude,
    location?.longitude,
    location?.accuracy,
    location?.speed,
    location?.heading,
    location?.timestamp,
    enabled,
    isNetworkTransitioning,
  ]);

  // ========================================================================
  // MAGNETIC GLIDE: 30fps Smooth Position Interpolation
  // ========================================================================
  // NOTE: This effect depends ONLY on `enabled`. Speed is read from speedRef
  // inside the animation callback so that the interval is not torn down and
  // recreated on every GPS update (which caused animation glitches and frame
  // jumps during walking).
  useEffect(() => {
    if (!enabled) return;

    const animate = () => {
      if (!mountedRef.current) return;
      if (!currentCoordRef.current || !targetCoordRef.current) return;

      const now = Date.now();
      const frameDelta = now - lastFrameTimeRef.current;

      // Skip if too close together
      if (frameDelta < FRAME_INTERVAL * 0.8) return;

      // If there's been a large gap (e.g., app was backgrounded), snap to target
      if (frameDelta > MAX_FRAME_GAP) {
        currentCoordRef.current = { ...targetCoordRef.current };
        setGlideCoordinate({ ...currentCoordRef.current });
        lastFrameTimeRef.current = now;
        return;
      }

      lastFrameTimeRef.current = now;

      // Check convergence
      if (hasConverged(currentCoordRef.current, targetCoordRef.current)) {
        currentCoordRef.current = { ...targetCoordRef.current };
        setGlideCoordinate({ ...currentCoordRef.current });
        return;
      }

      // Calculate distance and read speed from stable ref (not state)
      const dist = calculateDistance(
        currentCoordRef.current.latitude,
        currentCoordRef.current.longitude,
        targetCoordRef.current.latitude,
        targetCoordRef.current.longitude
      );
      const lerpFactor = getAdaptiveLerpFactor(dist, speedRef.current);

      // Interpolate
      const interpolated = lerpCoordinate(
        currentCoordRef.current,
        targetCoordRef.current,
        lerpFactor
      );

      currentCoordRef.current = interpolated;
      setGlideCoordinate({ ...interpolated });
    };

    // Start animation interval
    animFrameRef.current = setInterval(animate, FRAME_INTERVAL);
    lastFrameTimeRef.current = Date.now();

    return () => {
      if (animFrameRef.current) {
        clearInterval(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [enabled]);

  // ========================================================================
  // RESET ON DISABLE
  // ========================================================================
  useEffect(() => {
    if (!enabled) {
      flightControllerRef.current.reset();
      stabilityGatesRef.current.reset();
      headingAveragerRef.current.reset();
      anchorControllerRef.current.reset();
      currentCoordRef.current = null;
      targetCoordRef.current = null;
      speedRef.current = 0;
    }
  }, [enabled]);

  // ========================================================================
  // DERIVED VALUES
  // ========================================================================
  const isSignalStable = useMemo(() => {
    return !isNetworkTransitioning &&
           !anchor.isAnchored &&
           (location?.accuracy ?? 100) < 15 &&
           headingStability > 0.7;
  }, [isNetworkTransitioning, anchor.isAnchored, location?.accuracy, headingStability]);

  const cameraDuration = useMemo(() => {
    const speed = velocity.speed;
    if (speed < 0.5) return CinematicSpringConfig.followWalking.nativeDuration;
    if (speed < 2.5) return CinematicSpringConfig.followWalking.nativeDuration;
    return CinematicSpringConfig.followFast.nativeDuration;
  }, [velocity.speed]);

  const cameraPitch = stabilityGate.recommendedPitch;
  const cameraZoom = stabilityGate.recommendedZoom;

  // ========================================================================
  // REAL-TIME CAMERA GETTER — frame-accurate interpolation
  // ========================================================================
  // Returns current zoom/pitch computed from Date.now() instead of the stale
  // snapshot from the last GPS tick. This eliminates the "step-wise popping"
  // artifact that occurred when the heading-only camera effect read cached
  // values that jumped on each GPS update instead of gliding continuously.
  const getRealTimeCamera = useCallback(() => {
    return stabilityGatesRef.current.getCurrentInterpolatedValues();
  }, []);

  // ========================================================================
  // RETURN
  // ========================================================================
  return useMemo(() => ({
    glideCoordinate,
    averagedHeading,
    headingStability,
    isStabilizing,
    isJitterScrubbed,
    stabilityGate,
    anchor,
    velocity,
    isSignalStable,
    cameraDuration,
    cameraPitch,
    cameraZoom,
    pendingReports,
    getRealTimeCamera,
  }), [
    glideCoordinate,
    averagedHeading,
    headingStability,
    isStabilizing,
    isJitterScrubbed,
    stabilityGate,
    anchor,
    velocity,
    isSignalStable,
    cameraDuration,
    cameraPitch,
    cameraZoom,
    pendingReports,
    getRealTimeCamera,
  ]);
}
