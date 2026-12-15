/**
 * Animation Constants
 * Centralized animation configuration for consistent, high-end UX
 */

import { Platform } from 'react-native';

/**
 * Standard animation durations (milliseconds)
 * Based on Material Design and iOS Human Interface Guidelines
 */
export const AnimationDuration = {
  /** Micro-interactions (touch feedback) */
  instant: 100,
  /** Fast transitions (fades, simple movements) */
  fast: 200,
  /** Standard transitions (most UI changes) */
  standard: 300,
  /** Moderate transitions (complex UI changes) */
  moderate: 400,
  /** Slow transitions (emphasis, important changes) */
  slow: 500,
  /** Extra slow (onboarding, tutorials) */
  extraSlow: 700,
} as const;

/**
 * Easing curves for natural motion
 * Platform-specific for optimal feel
 */
export const AnimationEasing = {
  /** Starts slow, accelerates (entering) */
  easeIn: Platform.select({
    ios: 'easeIn',
    android: 'easeIn',
    default: 'ease-in',
  }),
  /** Fast start, decelerates (exiting) */
  easeOut: Platform.select({
    ios: 'easeOut',
    android: 'easeOut',
    default: 'ease-out',
  }),
  /** Smooth both ways (default) */
  easeInOut: Platform.select({
    ios: 'easeInEaseOut',
    android: 'easeInOut',
    default: 'ease-in-out',
  }),
  /** Linear (rarely used) */
  linear: 'linear',
} as const;

/**
 * Spring animation configuration
 * For bouncy, natural-feeling motion
 */
export const SpringConfig = {
  /** Gentle spring (subtle bounce) */
  gentle: {
    damping: 20,
    stiffness: 100,
    mass: 1,
  },
  /** Standard spring (balanced) */
  standard: {
    damping: 15,
    stiffness: 150,
    mass: 1,
  },
  /** Bouncy spring (pronounced effect) */
  bouncy: {
    damping: 10,
    stiffness: 200,
    mass: 1,
  },
  /** Snappy spring (quick, minimal bounce) */
  snappy: {
    damping: 25,
    stiffness: 300,
    mass: 0.8,
  },
} as const;

/**
 * Transition timings for state changes
 */
export const TransitionTiming = {
  /** Settlement buffer frames (native bridge coordination) */
  settlementFrames: 2,
  /** Settlement buffer milliseconds */
  settlementMs: 200,
  /** Scanning transition blanking window */
  scanBlankingMs: 300,
  /** Carousel swipe debounce */
  carouselSwipeDebounceMs: 150,
  /** Marker remount delay */
  markerRemountMs: 200,
  /** Camera animation throttle */
  cameraThrottleMs: 300,
} as const;

/**
 * Opacity values for fades
 */
export const Opacity = {
  hidden: 0,
  subtle: 0.3,
  medium: 0.6,
  visible: 1,
} as const;

/**
 * Scale values for press feedback and emphasis
 */
export const Scale = {
  pressed: 0.95,
  normal: 1.0,
  emphasized: 1.05,
} as const;

/**
 * Translation distances for slides and reveals
 */
export const Translation = {
  subtle: 10,
  standard: 20,
  pronounced: 40,
} as const;

/**
 * Cinematic Drone Camera spring configurations
 * Weighted spring interpolation for pitch, zoom, and heading transitions
 */
export const CinematicDroneSpring = {
  /** Camera pitch transitions (0° ↔ 45° ↔ 55°) */
  pitch: {
    damping: 22,
    stiffness: 60,
    mass: 1.5,
  },
  /** Camera zoom level transitions */
  zoom: {
    damping: 25,
    stiffness: 45,
    mass: 1.8,
  },
  /** Camera heading rotation */
  heading: {
    damping: 18,
    stiffness: 80,
    mass: 1.2,
  },
  /** Camera center following (cinematic lag) */
  follow: {
    damping: 20,
    stiffness: 70,
    mass: 1.3,
  },
} as const;

/**
 * Inertial Dampening animation durations
 */
export const DampeningTiming = {
  /** Magnetic Glide frame interval (~30fps) */
  glideFrameMs: 33,
  /** Follow mode camera duration when walking */
  followWalkingMs: 1400,
  /** Follow mode camera duration when fast */
  followFastMs: 1000,
  /** Camera zoom transition duration */
  zoomTransitionMs: 2000,
  /** Stabilizer gear spin period */
  gearSpinMs: 2500,
  /** Anchor gear spin period (slower) */
  gearAnchorSpinMs: 4000,
  /** Lock-on glow pulse period */
  lockOnPulseMs: 2000,
} as const;
