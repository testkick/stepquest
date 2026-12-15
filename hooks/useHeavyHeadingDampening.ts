/**
 * ============================================================================
 * ⚙️ HEAVY HEADING DAMPENING — Mechanical Flywheel Camera Bearing
 * ============================================================================
 *
 * Provides a secondary dampening layer on top of the HeadingAverager's
 * 2-second circular mean. Simulates a heavy brass gyroscope with high
 * rotational inertia, creating a weighty, mechanical feel when the map
 * bearing follows the user's walking direction.
 *
 * The dampening uses a critically-damped exponential chase with angular
 * wrap-around handling (0°/360° discontinuity). The result is a smooth,
 * deliberate rotation that feels like turning a heavy ship's wheel —
 * not the twitchy compass needle of raw GPS heading data.
 *
 * CONFIGURATION:
 *   INERTIA_FACTOR  — Higher = heavier, slower to respond (0.01–0.15)
 *   MIN_DELTA_DEG   — Ignore sub-threshold heading jitter
 *   SNAP_THRESHOLD  — Jump directly for very large heading changes (180°+ turns)
 */

import { useRef, useEffect, useState, useCallback } from 'react';

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Base lerp factor per frame — lower = heavier mechanical feel.
 * Raised from 0.04 → 0.08 to ensure the map reliably tracks the
 * user's travel direction without excessive lag. The old value was
 * so sluggish that the heading-up orientation fell behind during
 * turns and never caught up, making it feel broken. */
const INERTIA_FACTOR = 0.08;

/** Ignore heading changes smaller than this (degrees) — prevents micro-jitter.
 * Lowered from 0.5 → 0.3 to reduce the dead zone that prevented
 * the heading from converging to the target. */
const MIN_DELTA_DEG = 0.3;

/** If heading changes by more than this, snap instantly (e.g., U-turn) */
const SNAP_THRESHOLD_DEG = 170;

/** Target frame rate for the dampening loop */
const DAMPENING_FPS = 30;
const FRAME_INTERVAL = Math.round(1000 / DAMPENING_FPS);

/** Convergence threshold — stop chasing when within this many degrees.
 * Lowered from 0.3 → 0.15 so the heading settles precisely on the target
 * rather than resting 0.3° off (which accumulates over many small turns). */
const CONVERGENCE_DEG = 0.15;

// ============================================================================
// ANGULAR MATH
// ============================================================================

/** Shortest angular distance between two headings (-180 to +180) */
function shortestAngularDelta(from: number, to: number): number {
  let delta = ((to - from + 540) % 360) - 180;
  return delta;
}

/** Normalize heading to [0, 360) */
function normalizeHeading(h: number): number {
  return ((h % 360) + 360) % 360;
}

// ============================================================================
// HOOK
// ============================================================================

export interface HeavyHeadingState {
  /** The dampened heading (0-360°) — use this for camera bearing */
  dampenedHeading: number;
  /** Whether the dampening is currently chasing a new target */
  isChasing: boolean;
  /** The raw target heading being chased */
  targetHeading: number;
}

/**
 * Heavy rotational dampening for heading-up navigation.
 *
 * @param targetHeading - The averaged heading from the HeadingAverager (2s avg)
 * @param enabled - Whether the dampening system is active
 * @param headingStability - Heading stability from the HeadingAverager (0-1)
 * @returns HeavyHeadingState with the dampened heading for camera use
 */
export function useHeavyHeadingDampening(
  targetHeading: number,
  enabled: boolean,
  headingStability: number = 1
): HeavyHeadingState {
  const [dampenedHeading, setDampenedHeading] = useState(targetHeading);
  const [isChasing, setIsChasing] = useState(false);

  // Refs for the animation loop (avoids tearing down interval on every render)
  const currentHeadingRef = useRef(targetHeading);
  const targetHeadingRef = useRef(targetHeading);
  const animFrameRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  const lastFrameTimeRef = useRef(Date.now());
  /** Tracks whether we are mid-chase (between starting and convergence).
   *  Used to bypass the MIN_DELTA dead zone during active convergence. */
  const isChasingRef = useRef(false);

  // Sync headingStability to a ref BEFORE the animation effect
  // so the callback always reads the latest value (not a stale closure)
  const stabilityRef = useRef(headingStability);
  stabilityRef.current = headingStability;

  // Keep target ref in sync
  useEffect(() => {
    targetHeadingRef.current = normalizeHeading(targetHeading);
  }, [targetHeading]);

  // Animation loop — runs at 30fps when enabled
  useEffect(() => {
    if (!enabled) {
      // When disabled, snap to target immediately
      currentHeadingRef.current = normalizeHeading(targetHeading);
      setDampenedHeading(normalizeHeading(targetHeading));
      setIsChasing(false);
      isChasingRef.current = false;
      return;
    }

    mountedRef.current = true;

    const animate = () => {
      if (!mountedRef.current) return;

      const now = Date.now();
      const dt = now - lastFrameTimeRef.current;
      if (dt < FRAME_INTERVAL * 0.7) return; // Skip if too close
      lastFrameTimeRef.current = now;

      const current = currentHeadingRef.current;
      const target = targetHeadingRef.current;
      const delta = shortestAngularDelta(current, target);

      // Already converged — no work needed
      if (Math.abs(delta) < CONVERGENCE_DEG) {
        currentHeadingRef.current = target;
        setDampenedHeading(target);
        setIsChasing(false);
        isChasingRef.current = false;
        return;
      }

      // Snap for very large heading changes (U-turns)
      if (Math.abs(delta) > SNAP_THRESHOLD_DEG) {
        currentHeadingRef.current = target;
        setDampenedHeading(target);
        setIsChasing(false);
        isChasingRef.current = false;
        return;
      }

      // Micro-jitter dead zone: only apply when NOT actively chasing.
      // Once a chase is underway, continue all the way to convergence.
      // Previously this filter ran every frame, creating a dead zone
      // between MIN_DELTA_DEG (0.3°) and CONVERGENCE_DEG (0.15°) where
      // the heading would stall — never converging, never updating.
      if (!isChasingRef.current && Math.abs(delta) < MIN_DELTA_DEG) {
        return;
      }

      isChasingRef.current = true;
      setIsChasing(true);

      // ================================================================
      // HEAVY MECHANICAL DAMPENING
      // ================================================================
      // Adaptive inertia based on delta magnitude and stability:
      // - Small corrections (< 15°): use higher inertia for fast lock-on
      // - Large turns (> 45°): use base inertia for smooth sweeps
      // - Stability boost: lighter when unstable (turning) for faster response
      //
      // Frame-time compensation: scale the lerp factor by how many frames
      // have elapsed since the last tick to maintain consistent speed
      // regardless of frame drops.
      const frameScale = Math.min(dt / FRAME_INTERVAL, 3);

      // Magnitude-based boost: small deltas get tracked faster, large sweeps stay cinematic
      const absDelta = Math.abs(delta);
      const magnitudeBoost = absDelta < 15 ? 1.5 : absDelta < 45 ? 1.2 : 1.0;

      // Stability-adaptive: MORE responsive when heading is unstable (turning),
      // slightly heavier when perfectly stable (straight walk — less correction needed)
      const stabilityBoost = 1 + (1 - stabilityRef.current) * 1.5; // 1x–2.5x
      const effectiveInertia = INERTIA_FACTOR * stabilityBoost * magnitudeBoost * frameScale;

      // Clamp to prevent overshooting
      const clampedInertia = Math.min(effectiveInertia, 0.5);

      // Chase the target with minimum angular velocity guarantee.
      // Pure exponential decay (delta * inertia) asymptotically slows to
      // near-zero, which could stall convergence for very small remaining
      // deltas. Enforce a floor so we always reach CONVERGENCE_DEG.
      const rawStep = delta * clampedInertia;
      const MIN_STEP_DEG = 0.05;
      const step = Math.abs(rawStep) >= MIN_STEP_DEG
        ? rawStep
        : Math.sign(delta) * Math.min(MIN_STEP_DEG, Math.abs(delta));
      const newHeading = normalizeHeading(current + step);

      currentHeadingRef.current = newHeading;
      setDampenedHeading(newHeading);
    };

    animFrameRef.current = setInterval(animate, FRAME_INTERVAL);
    lastFrameTimeRef.current = Date.now();

    return () => {
      mountedRef.current = false;
      if (animFrameRef.current) {
        clearInterval(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [enabled]); // Only depend on enabled — target and stability read from refs

  return {
    dampenedHeading,
    isChasing,
    targetHeading: targetHeadingRef.current,
  };
}
