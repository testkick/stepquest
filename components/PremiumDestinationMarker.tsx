/**
 * ============================================================================
 * 📍 PREMIUM DESTINATION MARKER – Gold Quest Target Pin
 * ============================================================================
 *
 * Premium gold destination marker with floating 3D pin aesthetic.
 * Uses the unified gold/parchment palette with glassmorphism effects.
 * Scales up when user approaches for a satisfying "getting closer" feel.
 *
 * FEATURES:
 * - Gold gradient pin with glassmorphism
 * - Pulsing glow ring that intensifies on approach
 * - Floating bounce animation
 * - Smooth scale-in on mount
 * - Vibe-specific emoji icon
 * - Prevents rendering at invalid coordinates
 */

import React, { useEffect, useRef, memo } from 'react';
import { View, StyleSheet, Animated, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MissionVibe } from '@/types/mission';
import { isCoordinateSafe, LatLng } from '@/utils/coordinateFirewall';
import { Colors } from '@/constants/theme';

// ============================================================================
// CONSTANTS
// ============================================================================

const MARKER_SIZE = 56;
const ICON_SIZE = 26;
const EPSILON_PARANOID = 0.00001;

// ============================================================================
// TYPES
// ============================================================================

interface PremiumDestinationMarkerProps {
  coordinate: LatLng;
  vibe: MissionVibe;
  isActive?: boolean;
  onPress?: () => void;
  distanceMeters?: number;
}

// ============================================================================
// VIBE ICONS
// ============================================================================

const getVibeIcon = (vibe: MissionVibe): string => {
  switch (vibe) {
    case 'chill':
      return '🌿';
    case 'discovery':
      return '✨';
    case 'workout':
      return '⚡';
    default:
      return '✦';
  }
};

// ============================================================================
// COMPONENT
// ============================================================================

export const PremiumDestinationMarker = memo<PremiumDestinationMarkerProps>(
  ({ coordinate, vibe, isActive = true, onPress, distanceMeters }) => {
    const lastValidCoordRef = useRef<LatLng | null>(null);
    const pulseAnim = useRef(new Animated.Value(0)).current;
    const scaleAnim = useRef(new Animated.Value(0)).current;
    const opacityAnim = useRef(new Animated.Value(0)).current;
    const bounceAnim = useRef(new Animated.Value(0)).current;

    const icon = getVibeIcon(vibe);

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

    // Mount animation
    useEffect(() => {
      if (!safeCoord) return;

      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 55,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 450,
          useNativeDriver: true,
        }),
      ]).start();
    }, [scaleAnim, opacityAnim, safeCoord]);

    // Pulse animation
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

    // Floating bounce
    useEffect(() => {
      if (!safeCoord) return;

      const bounce = Animated.loop(
        Animated.sequence([
          Animated.timing(bounceAnim, {
            toValue: -5,
            duration: 1400,
            useNativeDriver: true,
          }),
          Animated.timing(bounceAnim, {
            toValue: 0,
            duration: 1400,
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
      if (__DEV__) {
        console.error('🚨 PremiumDestinationMarker: EPSILON BLOCK', safeCoord);
      }
      return null;
    }

    // ========================================================================
    // ANIMATED VALUES
    // ========================================================================

    const glowScale = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 2.0],
    });

    const glowOpacity = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.55, 0],
    });

    const innerGlowScale = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 1.6],
    });

    const innerGlowOpacity = pulseAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.35, 0],
    });

    const markerScale = pulseAnim.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 1.06, 1],
    });

    // Proximity scale – grow as user gets closer
    let proximityScale = 1;
    if (distanceMeters !== undefined && distanceMeters < 200) {
      proximityScale = 1 + (1 - distanceMeters / 200) * 0.25;
    }

    // ========================================================================
    // RENDER
    // ========================================================================

    return (
      <Animated.View
        style={[
          styles.container,
          {
            transform: [
              { scale: Animated.multiply(scaleAnim, markerScale) },
              { translateY: bounceAnim },
            ],
            opacity: opacityAnim,
          },
        ]}
      >
        {/* Outer glow ring – gold */}
        <Animated.View
          style={[
            styles.glowRing,
            {
              width: MARKER_SIZE * 2.5,
              height: MARKER_SIZE * 2.5,
              borderRadius: MARKER_SIZE * 1.25,
              backgroundColor: Colors.goldGlow,
              transform: [{ scale: glowScale }],
              opacity: glowOpacity,
            },
          ]}
        />

        {/* Inner pulse ring */}
        <Animated.View
          style={[
            styles.glowRing,
            {
              width: MARKER_SIZE * 1.8,
              height: MARKER_SIZE * 1.8,
              borderRadius: MARKER_SIZE * 0.9,
              backgroundColor: Colors.goldMuted,
              transform: [{ scale: innerGlowScale }],
              opacity: innerGlowOpacity,
            },
          ]}
        />

        {/* Main marker – gold gradient with glassmorphism */}
        <View style={[styles.markerContainer, { transform: [{ scale: proximityScale }] }]}>
          {/* Gold gradient */}
          <LinearGradient
            colors={[Colors.goldLight, Colors.gold, Colors.goldDark]}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          {/* Glass border */}
          <View style={styles.glassBorder} />

          {/* Top accent glow */}
          <View style={styles.accentGlow} />

          {/* Icon */}
          <Animated.Text
            style={[
              styles.icon,
              {
                transform: [
                  {
                    scale: pulseAnim.interpolate({
                      inputRange: [0, 0.5, 1],
                      outputRange: [1, 1.12, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            {icon}
          </Animated.Text>
        </View>

        {/* Pin spike */}
        <View style={styles.pinSpike} />

        {/* Ground shadow */}
        <View style={styles.groundShadow} />
      </Animated.View>
    );
  },
  (prev, next) =>
    prev.coordinate.latitude === next.coordinate.latitude &&
    prev.coordinate.longitude === next.coordinate.longitude &&
    prev.vibe === next.vibe &&
    prev.isActive === next.isActive &&
    prev.distanceMeters === next.distanceMeters
);

PremiumDestinationMarker.displayName = 'PremiumDestinationMarker';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    width: MARKER_SIZE * 3,
    height: MARKER_SIZE * 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowRing: {
    position: 'absolute',
  },
  markerContainer: {
    width: MARKER_SIZE,
    height: MARKER_SIZE,
    borderRadius: MARKER_SIZE / 2,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    // Gold shadows
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 12,
  },
  glassBorder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: MARKER_SIZE / 2,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  accentGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Colors.goldLight,
    borderTopLeftRadius: MARKER_SIZE / 2,
    borderTopRightRadius: MARKER_SIZE / 2,
    shadowColor: Colors.goldLight,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
  },
  icon: {
    fontSize: ICON_SIZE,
    textAlign: 'center',
  },
  pinSpike: {
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderTopWidth: 14,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: Colors.goldDark,
    marginTop: -3,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: Colors.goldDark,
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.3,
          shadowRadius: 4,
        }
      : { elevation: 4 }),
  },
  groundShadow: {
    width: 24,
    height: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
    marginTop: 3,
  },
});
