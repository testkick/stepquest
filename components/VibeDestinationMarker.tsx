/**
 * Vibe Destination Marker
 * Pulsing destination marker that changes color based on mission vibe
 */

import React, { useEffect, useRef, memo } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import { MissionVibe } from '@/types/mission';

interface VibeDestinationMarkerProps {
  size?: number;
  vibe: MissionVibe;
  coordinate: { latitude: number; longitude: number };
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
 * Get color for each mission vibe
 */
const getVibeColor = (vibe: MissionVibe): string => {
  switch (vibe) {
    case 'chill':
      return '#10B981'; // Green
    case 'discovery':
      return '#F59E0B'; // Orange
    case 'workout':
      return '#EF4444'; // Red
    default:
      return '#6366F1'; // Indigo
  }
};

export const VibeDestinationMarker = memo<VibeDestinationMarkerProps>(({
  size = 24,
  vibe,
  coordinate,
  isComputingPreview = false,
}) => {
  // Sticky coordinate ref
  const lastValidCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);

  // Update sticky coordinate only if valid
  if (coordinate && isAbsolutelySafeCoordinate(coordinate)) {
    lastValidCoordRef.current = { ...coordinate };
  }

  // Animation refs
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const visualOpacity = useRef(new Animated.Value(1)).current;
  const vibeColor = getVibeColor(vibe);

  // Pulse animation
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  // Determine which coordinate to use for visibility logic
  const safeCoord = coordinate && isAbsolutelySafeCoordinate(coordinate)
    ? coordinate
    : lastValidCoordRef.current;

  // Determine visibility - ONLY show if we have a safe coordinate
  const shouldShow = !isComputingPreview && safeCoord !== null;

  // Opacity animation - MUST be called before any early returns (React rules of hooks)
  useEffect(() => {
    Animated.timing(visualOpacity, {
      toValue: shouldShow ? 1 : 0,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [shouldShow, visualOpacity]);

  // ========================================================================
  // FINAL FIREWALL CHECK - Return null if no safe coordinate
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
    console.error('🚨 VibeDestinationMarker EPSILON BLOCK:', {
      lat: safeCoord.latitude,
      lon: safeCoord.longitude,
    });
    return null;
  }

  // Animated styles
  const outerScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.5],
  });

  const outerOpacity = Animated.multiply(
    pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.6, 0],
    }),
    visualOpacity
  );

  const middleScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2],
  });

  const middleOpacity = Animated.multiply(
    pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.4, 0],
    }),
    visualOpacity
  );

  const innerScale = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.2, 1],
  });

  return (
    <Animated.View style={[styles.container, { width: size * 3, height: size * 3, opacity: visualOpacity }]}>
      {/* Outer pulsing ring */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size * 2,
            height: size * 2,
            borderRadius: size,
            borderColor: vibeColor,
            transform: [{ scale: outerScale }],
            opacity: outerOpacity,
          },
        ]}
      />

      {/* Middle pulsing ring */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size * 1.6,
            height: size * 1.6,
            borderRadius: size * 0.8,
            borderColor: vibeColor,
            transform: [{ scale: middleScale }],
            opacity: middleOpacity,
          },
        ]}
      />

      {/* Inner solid dot */}
      <Animated.View
        style={[
          styles.dot,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: vibeColor,
            transform: [{ scale: innerScale }],
          },
        ]}
      />

      {/* White center highlight */}
      <View
        style={[
          styles.highlight,
          {
            width: size * 0.4,
            height: size * 0.4,
            borderRadius: size * 0.2,
          },
        ]}
      />
    </Animated.View>
  );
});

VibeDestinationMarker.displayName = 'VibeDestinationMarker';

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
  },
  dot: {
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  highlight: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
});
