/**
 * ============================================================================
 * 📍 GOLD WAYPOINT PIN – Floating 3D-Style Quest Target
 * ============================================================================
 *
 * Premium gold waypoint marker that scales up as the user approaches.
 * Features a floating pin design with gold gradient, shadow depth,
 * and pulsing glow animation.
 *
 * FEATURES:
 * - Floating 3D-style gold pin design
 * - Scales up as user approaches (proximity-based)
 * - Pulsing gold glow animation
 * - Smooth mount/unmount transitions
 * - Drop shadow for depth illusion
 * - Prevents rendering at invalid coordinates
 */

import React, { useEffect, useRef, memo } from 'react';
import { View, Text, StyleSheet, Animated, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { isCoordinateSafe, LatLng } from '@/utils/coordinateFirewall';
import { Colors } from '@/constants/theme';

// ============================================================================
// CONSTANTS
// ============================================================================

const PIN_BASE_SIZE = 48;
const PIN_HEAD_SIZE = 36;
const PIN_SPIKE_HEIGHT = 14;
const EPSILON_PARANOID = 0.00001;

// Scale range based on proximity
const MIN_SCALE = 0.85;
const MAX_SCALE = 1.3;
const PROXIMITY_THRESHOLD_METERS = 200; // Start scaling at 200m away

// ============================================================================
// TYPES
// ============================================================================

interface GoldWaypointPinProps {
  coordinate: LatLng;
  label?: string; // Optional short label (e.g., quest number)
  distanceMeters?: number; // Distance from user in meters
  icon?: string; // Emoji icon override
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Calculate scale factor based on distance (closer = bigger)
 */
function getProximityScale(distanceMeters?: number): number {
  if (distanceMeters === undefined || distanceMeters <= 0) return MAX_SCALE;
  if (distanceMeters >= PROXIMITY_THRESHOLD_METERS) return MIN_SCALE;

  // Linear interpolation: closer → larger
  const ratio = 1 - distanceMeters / PROXIMITY_THRESHOLD_METERS;
  return MIN_SCALE + ratio * (MAX_SCALE - MIN_SCALE);
}

// ============================================================================
// COMPONENT
// ============================================================================

export const GoldWaypointPin = memo<GoldWaypointPinProps>(
  ({ coordinate, label, distanceMeters, icon }) => {
    // ========================================================================
    // HOOKS
    // ========================================================================
    const lastValidCoordRef = useRef<LatLng | null>(null);
    const pulseAnim = useRef(new Animated.Value(0)).current;
    const mountAnim = useRef(new Animated.Value(0)).current;
    const bounceAnim = useRef(new Animated.Value(0)).current;

    // ========================================================================
    // COORDINATE VALIDATION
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
    // ANIMATIONS
    // ========================================================================

    // Mount animation – pop in with overshoot
    useEffect(() => {
      if (!safeCoord) return;

      Animated.spring(mountAnim, {
        toValue: 1,
        friction: 6,
        tension: 60,
        useNativeDriver: true,
      }).start();
    }, [mountAnim, safeCoord]);

    // Pulse animation – continuous glow
    useEffect(() => {
      if (!safeCoord) return;

      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 0,
            duration: 2000,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }, [pulseAnim, safeCoord]);

    // Floating bounce animation
    useEffect(() => {
      if (!safeCoord) return;

      const bounce = Animated.loop(
        Animated.sequence([
          Animated.timing(bounceAnim, {
            toValue: -4,
            duration: 1500,
            useNativeDriver: true,
          }),
          Animated.timing(bounceAnim, {
            toValue: 0,
            duration: 1500,
            useNativeDriver: true,
          }),
        ])
      );
      bounce.start();
      return () => bounce.stop();
    }, [bounceAnim, safeCoord]);

    // ========================================================================
    // EARLY RETURNS
    // ========================================================================

    if (!safeCoord) return null;

    if (
      Math.abs(safeCoord.latitude) < EPSILON_PARANOID &&
      Math.abs(safeCoord.longitude) < EPSILON_PARANOID
    ) {
      return null;
    }

    // ========================================================================
    // COMPUTED VALUES
    // ========================================================================

    const proximityScale = getProximityScale(distanceMeters);

    const glowScale = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 1.6],
    });

    const glowOpacity = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.5, 0],
    });

    const pinPulse = pulseAnim.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 1.06, 1],
    });

    // ========================================================================
    // RENDER
    // ========================================================================

    return (
      <Animated.View
        style={[
          styles.container,
          {
            transform: [
              { scale: Animated.multiply(mountAnim, pinPulse) },
              { translateY: bounceAnim },
            ],
            opacity: mountAnim,
          },
        ]}
      >
        {/* Gold glow ring */}
        <Animated.View
          style={[
            styles.glowRing,
            {
              transform: [{ scale: Animated.multiply(new Animated.Value(proximityScale), glowScale) }],
              opacity: glowOpacity,
            },
          ]}
        />

        {/* Pin body scaled by proximity */}
        <View style={[styles.pinWrapper, { transform: [{ scale: proximityScale }] }]}>
          {/* Pin head */}
          <View style={styles.pinHead}>
            <LinearGradient
              colors={[Colors.goldLight, Colors.gold, Colors.goldDark]}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />

            {/* Glass border */}
            <View style={styles.glassBorder} />

            {/* Icon or label */}
            <Text style={styles.pinIcon}>{icon || '✦'}</Text>
          </View>

          {/* Pin spike (pointed bottom) */}
          <View style={styles.pinSpike} />

          {/* Ground shadow ellipse */}
          <View style={styles.groundShadow} />
        </View>
      </Animated.View>
    );
  },
  (prev, next) =>
    prev.coordinate.latitude === next.coordinate.latitude &&
    prev.coordinate.longitude === next.coordinate.longitude &&
    prev.distanceMeters === next.distanceMeters &&
    prev.label === next.label
);

GoldWaypointPin.displayName = 'GoldWaypointPin';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    width: PIN_BASE_SIZE * 3,
    height: PIN_BASE_SIZE * 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowRing: {
    position: 'absolute',
    width: PIN_BASE_SIZE * 2,
    height: PIN_BASE_SIZE * 2,
    borderRadius: PIN_BASE_SIZE,
    backgroundColor: Colors.goldGlow,
  },
  pinWrapper: {
    alignItems: 'center',
  },
  pinHead: {
    width: PIN_HEAD_SIZE,
    height: PIN_HEAD_SIZE,
    borderRadius: PIN_HEAD_SIZE / 2,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 10,
  },
  glassBorder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: PIN_HEAD_SIZE / 2,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  pinIcon: {
    fontSize: 16,
    color: '#FFFFFF',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pinSpike: {
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: PIN_SPIKE_HEIGHT,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: Colors.goldDark,
    marginTop: -2,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: Colors.goldDark,
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.3,
          shadowRadius: 3,
        }
      : { elevation: 4 }),
  },
  groundShadow: {
    width: 20,
    height: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
    marginTop: 2,
  },
});
