/**
 * ============================================================================
 * 📍 TACTICAL START MARKER – Crosshair Origin Node for Route Preview
 * ============================================================================
 *
 * Premium start/origin marker shown during the quest preview phase.
 * Displayed at the user's current location to mark the beginning of
 * a potential route. Uses a tactical crosshair + diamond design
 * that fits the high-end operative aesthetic.
 *
 * FEATURES:
 * - Diamond core with gold gradient
 * - Crosshair arms radiating from center
 * - Pulsing outer ring for "active lock" feel
 * - Smooth scale-in on mount
 * - Full coordinate validation with Null Island prevention
 */

import React, { useEffect, useRef, memo } from 'react';
import { View, StyleSheet, Animated, Platform } from 'react-native';
import { isCoordinateSafe, LatLng } from '@/utils/coordinateFirewall';
import { Colors } from '@/constants/theme';

// ============================================================================
// CONSTANTS
// ============================================================================

const MARKER_SIZE = 52;
const CROSSHAIR_ARM_LENGTH = 14;
const CROSSHAIR_ARM_WIDTH = 2.5;
const DIAMOND_SIZE = 18;
const RING_SIZE = 42;

// ============================================================================
// TYPES
// ============================================================================

interface TacticalStartMarkerProps {
  coordinate: LatLng;
  isActive?: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const TacticalStartMarker = memo<TacticalStartMarkerProps>(
  ({ coordinate, isActive = true }) => {
    const lastValidCoordRef = useRef<LatLng | null>(null);
    const pulseAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0)).current;
    const opacityAnim = useRef(new Animated.Value(0)).current;

    // ========================================================================
    // COORDINATE VALIDATION
    // ========================================================================
    const EPSILON = 0.00001;
    if (coordinate && isCoordinateSafe(coordinate)) {
      if (
        Math.abs(coordinate.latitude) >= EPSILON ||
        Math.abs(coordinate.longitude) >= EPSILON
      ) {
        lastValidCoordRef.current = { ...coordinate };
      }
    }

    const safeCoord =
      coordinate && isCoordinateSafe(coordinate) ? coordinate : lastValidCoordRef.current;

    // ========================================================================
    // ANIMATIONS
    // ========================================================================

    // Mount animation – smooth scale-in
    useEffect(() => {
      if (!safeCoord || !isActive) return;

      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 60,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 350,
          useNativeDriver: true,
        }),
      ]).start();

      return () => {
        scaleAnim.setValue(0);
        opacityAnim.setValue(0);
      };
    }, [scaleAnim, opacityAnim, safeCoord, isActive]);

    // Pulse animation – ring expansion
    useEffect(() => {
      if (!safeCoord || !isActive) return;

      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 0,
            duration: 1800,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }, [pulseAnim, safeCoord, isActive]);

    // ========================================================================
    // EARLY RETURNS
    // ========================================================================

    if (!safeCoord) return null;

    if (
      Math.abs(safeCoord.latitude) < EPSILON &&
      Math.abs(safeCoord.longitude) < EPSILON
    ) {
      return null;
    }

    // ========================================================================
    // ANIMATED VALUES
    // ========================================================================

    const pulseScale = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 1.6],
    });

    const pulseOpacity = pulseAnim.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [0.5, 0.2, 0],
    });

    const innerGlow = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.6, 0.3],
    });

    // ========================================================================
    // RENDER
    // ========================================================================

    return (
      <Animated.View
        style={[
          styles.container,
          {
            transform: [{ scale: scaleAnim }],
            opacity: opacityAnim,
          },
        ]}
      >
        {/* Outer pulsing ring */}
        <Animated.View
          style={[
            styles.pulseRing,
            {
              transform: [{ scale: pulseScale }],
              opacity: pulseOpacity,
            },
          ]}
        />

        {/* Static reference ring */}
        <View style={styles.referenceRing} />

        {/* Crosshair arms */}
        <View style={[styles.crosshairArm, styles.crosshairTop]} />
        <View style={[styles.crosshairArm, styles.crosshairBottom]} />
        <View style={[styles.crosshairArm, styles.crosshairLeft]} />
        <View style={[styles.crosshairArm, styles.crosshairRight]} />

        {/* Tick marks on ring */}
        <View style={[styles.tickMark, styles.tickTop]} />
        <View style={[styles.tickMark, styles.tickBottom]} />
        <View style={[styles.tickMark, styles.tickLeft]} />
        <View style={[styles.tickMark, styles.tickRight]} />

        {/* Center diamond */}
        <Animated.View style={[styles.diamondContainer, { opacity: innerGlow }]}>
          <View style={styles.diamondGlow} />
        </Animated.View>
        <View style={styles.diamondOuter}>
          <View style={styles.diamondInner} />
        </View>

        {/* Center dot */}
        <View style={styles.centerDot} />
      </Animated.View>
    );
  },
  (prev, next) =>
    prev.coordinate.latitude === next.coordinate.latitude &&
    prev.coordinate.longitude === next.coordinate.longitude &&
    prev.isActive === next.isActive
);

TacticalStartMarker.displayName = 'TacticalStartMarker';

// ============================================================================
// STYLES
// ============================================================================

const GOLD = Colors.gold;
const GOLD_LIGHT = Colors.goldLight;

const styles = StyleSheet.create({
  container: {
    width: MARKER_SIZE * 2,
    height: MARKER_SIZE * 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 2,
    borderColor: GOLD,
  },
  referenceRing: {
    position: 'absolute',
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: 1.5,
    borderColor: `${GOLD}80`,
  },
  // Crosshair arms extending from center
  crosshairArm: {
    position: 'absolute',
    backgroundColor: GOLD_LIGHT,
    borderRadius: 1,
  },
  crosshairTop: {
    width: CROSSHAIR_ARM_WIDTH,
    height: CROSSHAIR_ARM_LENGTH,
    top: (MARKER_SIZE * 2 - RING_SIZE) / 2 - CROSSHAIR_ARM_LENGTH + 4,
    left: MARKER_SIZE - CROSSHAIR_ARM_WIDTH / 2,
  },
  crosshairBottom: {
    width: CROSSHAIR_ARM_WIDTH,
    height: CROSSHAIR_ARM_LENGTH,
    bottom: (MARKER_SIZE * 2 - RING_SIZE) / 2 - CROSSHAIR_ARM_LENGTH + 4,
    left: MARKER_SIZE - CROSSHAIR_ARM_WIDTH / 2,
  },
  crosshairLeft: {
    width: CROSSHAIR_ARM_LENGTH,
    height: CROSSHAIR_ARM_WIDTH,
    left: (MARKER_SIZE * 2 - RING_SIZE) / 2 - CROSSHAIR_ARM_LENGTH + 4,
    top: MARKER_SIZE - CROSSHAIR_ARM_WIDTH / 2,
  },
  crosshairRight: {
    width: CROSSHAIR_ARM_LENGTH,
    height: CROSSHAIR_ARM_WIDTH,
    right: (MARKER_SIZE * 2 - RING_SIZE) / 2 - CROSSHAIR_ARM_LENGTH + 4,
    top: MARKER_SIZE - CROSSHAIR_ARM_WIDTH / 2,
  },
  // Small tick marks on the ring (cardinal positions)
  tickMark: {
    position: 'absolute',
    backgroundColor: GOLD,
    borderRadius: 0.5,
  },
  tickTop: {
    width: 1.5,
    height: 5,
    top: (MARKER_SIZE * 2 - RING_SIZE) / 2 - 1,
    left: MARKER_SIZE - 0.75,
  },
  tickBottom: {
    width: 1.5,
    height: 5,
    bottom: (MARKER_SIZE * 2 - RING_SIZE) / 2 - 1,
    left: MARKER_SIZE - 0.75,
  },
  tickLeft: {
    width: 5,
    height: 1.5,
    left: (MARKER_SIZE * 2 - RING_SIZE) / 2 - 1,
    top: MARKER_SIZE - 0.75,
  },
  tickRight: {
    width: 5,
    height: 1.5,
    right: (MARKER_SIZE * 2 - RING_SIZE) / 2 - 1,
    top: MARKER_SIZE - 0.75,
  },
  // Diamond center
  diamondContainer: {
    position: 'absolute',
  },
  diamondGlow: {
    width: DIAMOND_SIZE * 1.6,
    height: DIAMOND_SIZE * 1.6,
    borderRadius: DIAMOND_SIZE * 0.8,
    backgroundColor: GOLD,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: GOLD,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.6,
          shadowRadius: 10,
        }
      : { elevation: 8 }),
  },
  diamondOuter: {
    position: 'absolute',
    width: DIAMOND_SIZE,
    height: DIAMOND_SIZE,
    transform: [{ rotate: '45deg' }],
    backgroundColor: GOLD,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: GOLD,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.8,
          shadowRadius: 8,
        }
      : { elevation: 10 }),
  },
  diamondInner: {
    width: DIAMOND_SIZE * 0.5,
    height: DIAMOND_SIZE * 0.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  centerDot: {
    position: 'absolute',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFF',
  },
});
