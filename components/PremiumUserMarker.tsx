/**
 * ============================================================================
 * 💙 PREMIUM LOCATION DOT — Polished Navigation Beacon v2
 * ============================================================================
 *
 * A high-end iOS/Google Maps-style blue location dot with smooth, sophisticated
 * ripple animations. Replaces the previous gold-compass marker that had a
 * distracting "throb" caused by scale animations re-triggering on every GPS
 * update.
 *
 * DESIGN GOALS:
 * - Static center dot: NO scale pulse on the main element (zero throb)
 * - Smooth outward ripple rings: two offset waves for continuous feel
 * - Premium "breathing" glow halo: slow, sinusoidal scale that feels alive
 * - Mount animation: simple opacity fade-in (once, not on coordinate changes)
 * - Direction heading: subtle translucent cone pointing forward
 * - Premium shadow depth and inner highlight
 *
 * STABILITY FIXES (v2 over v1):
 * - `Animated.multiply(mountOpacity, visibilityOpacity)` was computed in the
 *   render body on every frame, creating a new native animated node each time
 *   React reconciled the GPS-driven re-render. This was the root cause of the
 *   "throbbing" flicker — the native layer received a freshly-allocated derived
 *   node reference on every frame and had to stitch it in, causing a 1-frame
 *   visual glitch. Fixed by computing it once inside a useMemo with an empty
 *   dependency array.
 * - `rippleScaleA/B.interpolate()` calls also moved to useMemo for the same
 *   reason: interpolation objects created in render are garbage-collected each
 *   frame, breaking the native-driver animation chain momentarily.
 * - `animationStartedRef` guard: The ripple loop starts ONCE and NEVER restarts,
 *   regardless of coordinate updates, GPS ticks, or re-renders.
 * - `isVisible` prop controls opacity WITHOUT unmounting/remounting.
 */

import React, { useEffect, useRef, memo, useMemo } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import { isCoordinateSafe, LatLng } from '@/utils/coordinateFirewall';

// ============================================================================
// CONSTANTS
// ============================================================================

/** Diameter of the blue center dot */
const DOT_SIZE = 18;
/** White border thickness */
const DOT_BORDER = 3;
/** Outer soft-glow halo — animated breathing ring */
const GLOW_SIZE = 38;
/** Ripple rings start at this size (slightly larger than dot) */
const RIPPLE_ORIGIN_SIZE = 22;
/** Ripple rings expand to this size at peak */
const RIPPLE_MAX_SIZE = 64;
/** Container needs to fit the largest element */
const CONTAINER_SIZE = RIPPLE_MAX_SIZE + 8;

/** iOS blue — matches system location tint */
const BLUE = '#007AFF';
const BLUE_SEMI = 'rgba(0, 122, 255, 0.22)';
const BLUE_RIPPLE = 'rgba(0, 122, 255, 0.55)';
const WHITE = '#FFFFFF';

/** Duration of one full ripple expansion cycle (ms) */
const RIPPLE_DURATION = 2000;
/** Delay between the two ripple waves (offset for continuous effect) */
const RIPPLE_OFFSET = RIPPLE_DURATION / 2;
/**
 * Breathing period for the glow halo (ms).
 * Set to 3200ms — roughly 1.6× the ripple period so the breath and ripple
 * drift in/out of phase over time, creating an organic, non-mechanical feel.
 */
const BREATHE_DURATION = 3200;

const EPSILON_PARANOID = 0.00001;

// ============================================================================
// TYPES
// ============================================================================

interface PremiumUserMarkerProps {
  coordinate: LatLng;
  heading?: number; // Compass heading 0–360°
  accuracy?: number; // GPS accuracy in metres
  /**
   * Controls visibility without unmounting. When false, the marker fades out
   * but the animation loop continues running — no strobe on re-appearance.
   */
  isVisible?: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const PremiumUserMarker = memo<PremiumUserMarkerProps>(
  ({ coordinate, heading, isVisible = true }) => {
    // ========================================================================
    // HOOKS — always before early returns (Rules of Hooks)
    // ========================================================================

    const lastValidCoordRef = useRef<LatLng | null>(null);

    // Mount fade-in (runs once on mount)
    const mountOpacity = useRef(new Animated.Value(0)).current;

    // Visibility fade (driven by isVisible prop changes)
    const visibilityOpacity = useRef(new Animated.Value(isVisible ? 1 : 0)).current;

    // Ripple wave A
    const rippleScaleA = useRef(new Animated.Value(0)).current;
    const rippleOpacityA = useRef(new Animated.Value(0)).current;

    // Ripple wave B (phase-offset twin for continuous ripple)
    const rippleScaleB = useRef(new Animated.Value(0)).current;
    const rippleOpacityB = useRef(new Animated.Value(0)).current;

    // Breathing halo: scale oscillates 1.0 → 1.28 → 1.0 (sinusoidal)
    const breatheScale = useRef(new Animated.Value(1)).current;

    /**
     * CRITICAL: This ref ensures the animation loop starts exactly ONCE and
     * is NEVER restarted. Without this, any re-render that changes !!safeCoord
     * (e.g., component unmount/remount cycle) would restart the animation from
     * zero, causing the visible "strobe" or "reset" effect the user sees.
     */
    const animationStartedRef = useRef(false);

    // ========================================================================
    // COORDINATE VALIDATION — update sticky ref on every render
    // ========================================================================

    if (coordinate && isCoordinateSafe(coordinate)) {
      if (
        Math.abs(coordinate.latitude) >= EPSILON_PARANOID ||
        Math.abs(coordinate.longitude) >= EPSILON_PARANOID
      ) {
        lastValidCoordRef.current = { ...coordinate };
      }
    }

    const safeCoord =
      coordinate && isCoordinateSafe(coordinate) ? coordinate : lastValidCoordRef.current;

    // ========================================================================
    // STABLE DERIVED ANIMATED VALUES
    // ========================================================================
    // CRITICAL FIX: These must live inside useMemo (empty deps) so they are
    // created ONCE and reused for every subsequent render. Previously they were
    // computed in the render body, creating a fresh native animated node on
    // every GPS tick re-render. The native driver received a new object each
    // frame, which manifested as a single-frame visual "throb" or flicker.
    // ========================================================================

    /**
     * Combined opacity: mount fade × visibility fade.
     * Stable across all renders — only the underlying value changes.
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const combinedOpacity = useMemo(() => Animated.multiply(mountOpacity, visibilityOpacity), []);

    /**
     * Ripple scale interpolations.
     * Stable references prevent the native driver from rebuilding the
     * interpolation chain on every render.
     */
    const scaleRangeA = useMemo(
      () =>
        rippleScaleA.interpolate({
          inputRange: [0, 1],
          outputRange: [RIPPLE_ORIGIN_SIZE / RIPPLE_MAX_SIZE, 1],
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    const scaleRangeB = useMemo(
      () =>
        rippleScaleB.interpolate({
          inputRange: [0, 1],
          outputRange: [RIPPLE_ORIGIN_SIZE / RIPPLE_MAX_SIZE, 1],
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    // ========================================================================
    // MOUNT ANIMATION — fires ONCE, independent of all props
    // ========================================================================
    useEffect(() => {
      Animated.timing(mountOpacity, {
        toValue: 1,
        duration: 350,
        useNativeDriver: true,
      }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // intentionally empty — mount only

    // ========================================================================
    // VISIBILITY ANIMATION — smooth fade on isVisible toggle
    // ========================================================================
    useEffect(() => {
      Animated.timing(visibilityOpacity, {
        toValue: isVisible ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isVisible]);

    // ========================================================================
    // RIPPLE + BREATHE LOOP — starts ONCE when we first have a valid coordinate
    // THE ANIMATION NEVER RESTARTS after the first start. This eliminates
    // all strobing regardless of GPS updates or parent re-renders.
    // ========================================================================
    useEffect(() => {
      // Guard #1: Need a valid coordinate to start
      if (!safeCoord) return;

      // Guard #2: NEVER restart if already running
      if (animationStartedRef.current) return;

      // Mark as started BEFORE actually starting (prevents race conditions)
      animationStartedRef.current = true;

      // ── Ripple rings ─────────────────────────────────────────────────────

      const buildRippleSequence = (scale: Animated.Value, opacity: Animated.Value) =>
        Animated.loop(
          Animated.parallel([
            Animated.timing(scale, {
              toValue: 1,
              duration: RIPPLE_DURATION,
              useNativeDriver: true,
            }),
            Animated.sequence([
              Animated.timing(opacity, {
                toValue: 0.55,
                duration: RIPPLE_DURATION * 0.1,
                useNativeDriver: true,
              }),
              Animated.timing(opacity, {
                toValue: 0,
                duration: RIPPLE_DURATION * 0.9,
                useNativeDriver: true,
              }),
            ]),
          ])
        );

      const waveA = buildRippleSequence(rippleScaleA, rippleOpacityA);
      const waveB = buildRippleSequence(rippleScaleB, rippleOpacityB);

      // Reset to start position only on the very first launch
      rippleScaleA.setValue(0);
      rippleOpacityA.setValue(0);
      rippleScaleB.setValue(0);
      rippleOpacityB.setValue(0);

      waveA.start();

      // Wave B starts offset for a continuous double-ripple effect
      const offsetTimer = setTimeout(() => waveB.start(), RIPPLE_OFFSET);

      // ── Premium breathing glow halo ───────────────────────────────────────
      // A slow, sinusoidal pulse on the fixed glow ring. The scale moves
      // between 1.0 and 1.28 over BREATHE_DURATION ms, giving the marker a
      // sense of life that feels organic — not mechanical like a strobe.
      breatheScale.setValue(1);
      const breatheAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(breatheScale, {
            toValue: 1.28,
            duration: BREATHE_DURATION / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(breatheScale, {
            toValue: 1.0,
            duration: BREATHE_DURATION / 2,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      breatheAnim.start();

      return () => {
        clearTimeout(offsetTimer);
        waveA.stop();
        waveB.stop();
        breatheAnim.stop();
        // NOTE: Do NOT reset animationStartedRef here.
        // The effect cleanup runs when deps change or component unmounts.
        // Since isVisible changes don't touch this effect, the flag stays true.
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [!!safeCoord]); // Only triggers the first time safeCoord becomes truthy

    // ========================================================================
    // EARLY RETURNS — placed after all hooks (Rules of Hooks)
    // ========================================================================

    if (!safeCoord) return null;

    if (
      Math.abs(safeCoord.latitude) < EPSILON_PARANOID &&
      Math.abs(safeCoord.longitude) < EPSILON_PARANOID
    ) {
      return null;
    }

    // ========================================================================
    // DERIVED STYLES
    // ========================================================================

    // Heading cone: rotate the direction indicator
    const headingTransform =
      heading !== undefined
        ? [{ rotate: `${heading}deg` }]
        : undefined;

    // ========================================================================
    // RENDER
    // ========================================================================

    return (
      <Animated.View style={[styles.container, { opacity: combinedOpacity }]}>

        {/* ── Ripple wave A ────────────────────────────────────────────── */}
        <Animated.View
          style={[
            styles.rippleRing,
            {
              transform: [{ scale: scaleRangeA }],
              opacity: rippleOpacityA,
            },
          ]}
        />

        {/* ── Ripple wave B (offset twin) ──────────────────────────────── */}
        <Animated.View
          style={[
            styles.rippleRing,
            {
              transform: [{ scale: scaleRangeB }],
              opacity: rippleOpacityB,
            },
          ]}
        />

        {/* ── Breathing glow halo (animated scale, sinusoidal) ─────────── */}
        <Animated.View
          style={[
            styles.glowHalo,
            { transform: [{ scale: breatheScale }] },
          ]}
        />

        {/* ── Heading direction cone ──────────────────────────────────── */}
        {heading !== undefined && (
          <View style={[styles.headingContainer, headingTransform && { transform: headingTransform }]}>
            <View style={styles.headingCone} />
          </View>
        )}

        {/* ── Blue center dot ─────────────────────────────────────────── */}
        <View style={styles.dotOuter}>
          <View style={styles.dotInner} />
        </View>

      </Animated.View>
    );
  },
  (prev, next) =>
    prev.coordinate.latitude === next.coordinate.latitude &&
    prev.coordinate.longitude === next.coordinate.longitude &&
    prev.heading === next.heading &&
    prev.accuracy === next.accuracy &&
    prev.isVisible === next.isVisible
);

PremiumUserMarker.displayName = 'PremiumUserMarker';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    width: CONTAINER_SIZE,
    height: CONTAINER_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // ── Ripple rings ─────────────────────────────────────────────────────────
  rippleRing: {
    position: 'absolute',
    width: RIPPLE_MAX_SIZE,
    height: RIPPLE_MAX_SIZE,
    borderRadius: RIPPLE_MAX_SIZE / 2,
    borderWidth: 1.5,
    borderColor: BLUE_RIPPLE,
    backgroundColor: 'transparent',
  },

  // ── Breathing soft glow (animated) ───────────────────────────────────────
  glowHalo: {
    position: 'absolute',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    borderRadius: GLOW_SIZE / 2,
    backgroundColor: BLUE_SEMI,
  },

  // ── Heading direction indicator ──────────────────────────────────────────
  headingContainer: {
    position: 'absolute',
    width: DOT_SIZE,
    height: DOT_SIZE,
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  headingCone: {
    width: 0,
    height: 0,
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderBottomWidth: 16,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: 'rgba(255, 255, 255, 0.75)',
    marginTop: -(DOT_SIZE / 2 + 18),
  },

  // ── Center blue dot ───────────────────────────────────────────────────────
  dotOuter: {
    width: DOT_SIZE + DOT_BORDER * 2,
    height: DOT_SIZE + DOT_BORDER * 2,
    borderRadius: (DOT_SIZE + DOT_BORDER * 2) / 2,
    backgroundColor: WHITE,
    justifyContent: 'center',
    alignItems: 'center',
    // Premium shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
    elevation: 6,
  },
  dotInner: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: BLUE,
  },
});
