import React, { useEffect, useRef, memo } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Colors } from '@/constants/theme';

interface PulsingMarkerProps {
  size?: number;
  color?: string;
  fadeIn?: boolean;
  coordinate?: { latitude: number; longitude: number };
  isScanning?: boolean;
  isComputingPreview?: boolean;
}

// Constants - Very strict epsilon for (0,0) detection
const EPSILON = 0.0001; // ~11 meters - anything closer to origin is suspicious

/**
 * ABSOLUTE COORDINATE FIREWALL
 * Returns true ONLY if coordinate is definitively safe to render
 * This is the last line of defense - if this returns false, DO NOT RENDER
 */
const isAbsolutelySafeCoordinate = (coord: { latitude: number; longitude: number } | null | undefined): boolean => {
  // Null/undefined check
  if (!coord) return false;

  const { latitude, longitude } = coord;

  // Type safety
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;

  // NaN check
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) return false;

  // Infinity check
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;

  // CRITICAL: Exact (0,0) check - THE NULL ISLAND BLOCKER
  if (latitude === 0 && longitude === 0) return false;

  // CRITICAL: Near-zero check - catches floating point near-zero values
  if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) return false;

  // Single zero check - one coordinate being exactly 0 is suspicious
  if (latitude === 0 || longitude === 0) return false;

  // Geographic bounds check
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return false;

  // All checks passed
  return true;
};

/**
 * PulsingMarker Component
 *
 * A high-performance animated marker for user location display.
 * Uses opacity control instead of unmounting to prevent native map bridge issues.
 *
 * CRITICAL: This component has an ABSOLUTE COORDINATE FIREWALL.
 * If the coordinate is (0,0) or invalid, it returns null IMMEDIATELY.
 */
export const PulsingMarker = memo<PulsingMarkerProps>(({
  size = 24,
  color,
  fadeIn = true,
  coordinate,
  isComputingPreview = false,
}) => {
  // ========================================================================
  // 🚨 ABSOLUTE COORDINATE FIREWALL - FIRST LINE OF DEFENSE
  // ========================================================================
  // This check happens BEFORE any hooks to ensure we never render at (0,0)
  // If coordinate fails this check, we return null immediately

  // Sticky coordinate ref - persists last known good coordinate
  const lastValidCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);

  // Update sticky coordinate only if new coordinate passes firewall
  if (coordinate && isAbsolutelySafeCoordinate(coordinate)) {
    lastValidCoordRef.current = { ...coordinate };
  }

  // Determine which coordinate to use for visibility logic
  const safeCoord = coordinate && isAbsolutelySafeCoordinate(coordinate)
    ? coordinate
    : lastValidCoordRef.current;

  // Animation values - must be called unconditionally
  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(0.6);
  const containerOpacity = useSharedValue(fadeIn ? 0 : 1);
  const visualOpacity = useSharedValue(1);

  // Setup animations once on mount
  useEffect(() => {
    // Fade in animation
    if (fadeIn) {
      containerOpacity.value = withTiming(1, {
        duration: 400,
        easing: Easing.out(Easing.ease),
      });
    }

    // Pulse animation - continuous
    pulseScale.value = withRepeat(
      withTiming(2.5, {
        duration: 1500,
        easing: Easing.out(Easing.ease),
      }),
      -1,
      false
    );

    pulseOpacity.value = withRepeat(
      withTiming(0, {
        duration: 1500,
        easing: Easing.out(Easing.ease),
      }),
      -1,
      false
    );
  }, [pulseScale, pulseOpacity, containerOpacity, fadeIn]);

  // Determine visibility
  const shouldShow = !isComputingPreview && safeCoord !== null;

  // Smooth opacity transition
  useEffect(() => {
    visualOpacity.value = withTiming(shouldShow ? 1 : 0, {
      duration: 150,
      easing: Easing.inOut(Easing.ease),
    });
  }, [shouldShow, visualOpacity]);

  // Animated styles - MUST be called before any early returns (React rules of hooks)
  const pulseAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
    opacity: pulseOpacity.value,
  }));

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value * visualOpacity.value,
  }));

  // ========================================================================
  // 🚨 FINAL FIREWALL CHECK - Return null if no safe coordinate
  // ========================================================================
  if (!safeCoord) {
    return null;
  }

  // ========================================================================
  // 🚨 EPSILON PARANOIA CHECK - Extra layer of (0,0) protection
  // ========================================================================
  // Even after all the checks, add one more layer of protection
  // This catches any floating-point near-zero coordinates
  const EPSILON_PARANOID = 0.0001; // ~11 meters
  if (Math.abs(safeCoord.latitude) < EPSILON_PARANOID &&
      Math.abs(safeCoord.longitude) < EPSILON_PARANOID) {
    console.error('🚨 PulsingMarker EPSILON BLOCK:', {
      lat: safeCoord.latitude,
      lon: safeCoord.longitude,
    });
    return null;
  }

  // Calculate sizes
  const outerRingSize = size * 1.5;
  const pulseSize = size * 2;
  const coreColor = color || Colors.markerCore;
  const pulseColor = color || Colors.markerPulse;

  return (
    <Animated.View
      style={[
        styles.container,
        { width: pulseSize * 2, height: pulseSize * 2 },
        containerAnimatedStyle,
      ]}
    >
      {/* Pulsing ring */}
      <Animated.View
        style={[
          styles.pulse,
          {
            width: pulseSize,
            height: pulseSize,
            borderRadius: pulseSize / 2,
            backgroundColor: pulseColor,
          },
          pulseAnimatedStyle,
        ]}
      />

      {/* Outer ring */}
      <View
        style={[
          styles.outerRing,
          {
            width: outerRingSize,
            height: outerRingSize,
            borderRadius: outerRingSize / 2,
          },
        ]}
      />

      {/* Inner core */}
      <View
        style={[
          styles.core,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: coreColor,
          },
        ]}
      />
    </Animated.View>
  );
});

PulsingMarker.displayName = 'PulsingMarker';

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulse: {
    position: 'absolute',
  },
  outerRing: {
    position: 'absolute',
    backgroundColor: Colors.white,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  core: {
    position: 'absolute',
  },
});

export default PulsingMarker;
