/**
 * ============================================================================
 * 🎯 TACTICAL EDGE INDICATORS – Off-Screen Objective Guidance System
 * ============================================================================
 *
 * Premium "Operative" style off-screen directional indicators that appear
 * at the edges of the map viewport when the quest objective is not visible.
 *
 * Features:
 * - Animated amber/gold arrows positioned at the screen edge
 * - Pulsing ping effect for urgency
 * - Distance label integrated into the arrow
 * - Smooth rotation to point toward objective
 * - Auto-hides when objective is visible on screen
 *
 * Uses the gold/charcoal/parchment palette for tactical military aesthetic.
 */

import React, { useEffect, useMemo, memo } from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  withSpring,
  Easing,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSizes, BorderRadius } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

interface TacticalEdgeIndicatorsProps {
  /** Whether the indicators should be active */
  isVisible: boolean;
  /** User's current location */
  userLocation: { latitude: number; longitude: number } | null;
  /** Quest goal coordinate */
  goalCoordinate: { latitude: number; longitude: number } | null;
  /** Current map region (viewport) */
  mapRegion: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  } | null;
  /** Distance to objective in meters */
  distanceMeters: number;
  /** Safe area insets top */
  topInset: number;
  /** Safe area insets bottom */
  bottomInset: number;
}

// ============================================================================
// HELPERS
// ============================================================================

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/** Edge padding to keep indicators inside safe area */
const EDGE_PADDING = 20;
/** Size of the indicator arrow container */
const INDICATOR_SIZE = 52;

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)}m`;
  }
  return `${(meters / 1000).toFixed(1)}km`;
}

/**
 * Check if a coordinate is within the visible map region
 */
function isCoordinateVisible(
  coord: { latitude: number; longitude: number },
  region: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  }
): boolean {
  const halfLatDelta = region.latitudeDelta / 2;
  const halfLngDelta = region.longitudeDelta / 2;

  const minLat = region.latitude - halfLatDelta;
  const maxLat = region.latitude + halfLatDelta;
  const minLng = region.longitude - halfLngDelta;
  const maxLng = region.longitude + halfLngDelta;

  // Add a small margin (10%) to trigger indicators slightly before the edge
  const marginLat = halfLatDelta * 0.1;
  const marginLng = halfLngDelta * 0.1;

  return (
    coord.latitude >= minLat + marginLat &&
    coord.latitude <= maxLat - marginLat &&
    coord.longitude >= minLng + marginLng &&
    coord.longitude <= maxLng - marginLng
  );
}

/**
 * Calculate the screen-edge position where the indicator should appear.
 * Returns { x, y, angle } where angle is in degrees for rotation.
 */
function calculateEdgePosition(
  goalCoord: { latitude: number; longitude: number },
  regionCenter: { latitude: number; longitude: number },
  topInset: number,
  bottomInset: number,
): { x: number; y: number; angle: number } {
  // Calculate direction from map center to goal in "screen space"
  const dx = goalCoord.longitude - regionCenter.longitude;
  const dy = goalCoord.latitude - regionCenter.latitude;

  // Angle from center to goal (radians, 0 = right, counter-clockwise)
  const angle = Math.atan2(dy, dx);
  const angleDeg = (angle * 180) / Math.PI;

  // Usable screen area
  const usableTop = topInset + 140; // Below the top HUD
  const usableBottom = SCREEN_HEIGHT - bottomInset - 200; // Above the bottom panel
  const usableLeft = EDGE_PADDING;
  const usableRight = SCREEN_WIDTH - EDGE_PADDING;

  const centerX = SCREEN_WIDTH / 2;
  const centerY = (usableTop + usableBottom) / 2;

  const halfWidth = (usableRight - usableLeft) / 2 - INDICATOR_SIZE / 2;
  const halfHeight = (usableBottom - usableTop) / 2 - INDICATOR_SIZE / 2;

  // Project the angle onto the rectangular screen bounds
  // Use parametric line-rectangle intersection
  let x: number;
  let y: number;

  const tanAngle = Math.tan(angle);
  const absTan = Math.abs(tanAngle);

  if (absTan <= halfHeight / halfWidth) {
    // Intersects left or right edge
    if (dx >= 0) {
      // Right edge
      x = centerX + halfWidth;
      y = centerY - halfWidth * tanAngle;
    } else {
      // Left edge
      x = centerX - halfWidth;
      y = centerY + halfWidth * tanAngle;
    }
  } else {
    // Intersects top or bottom edge
    if (dy >= 0) {
      // Top edge (latitude increases = up on map)
      y = centerY - halfHeight;
      x = centerX + halfHeight / tanAngle;
    } else {
      // Bottom edge
      y = centerY + halfHeight;
      x = centerX - halfHeight / tanAngle;
    }
  }

  // Clamp to bounds
  x = Math.max(usableLeft + INDICATOR_SIZE / 2, Math.min(usableRight - INDICATOR_SIZE / 2, x));
  y = Math.max(usableTop + INDICATOR_SIZE / 2, Math.min(usableBottom - INDICATOR_SIZE / 2, y));

  // Convert angle: our arrow points "up" by default, so we need to
  // rotate it to point toward the goal.
  // angle: 0 = east, 90 = north, -90 = south, 180/-180 = west
  // CSS rotation: 0 = up, 90 = right, etc.
  // So: rotation = 90 - angleDeg
  const rotation = 90 - angleDeg;

  return { x, y, angle: rotation };
}

// ============================================================================
// COMPONENT
// ============================================================================

export const TacticalEdgeIndicators = memo<TacticalEdgeIndicatorsProps>(
  ({
    isVisible,
    userLocation,
    goalCoordinate,
    mapRegion,
    distanceMeters,
    topInset,
    bottomInset,
  }) => {
    // Animation values
    const pulseAnim = useSharedValue(0);
    const fadeAnim = useSharedValue(0);
    const scaleAnim = useSharedValue(0.6);
    const pingAnim = useSharedValue(0);

    // Determine if the goal is off-screen
    const isGoalOffScreen = useMemo(() => {
      if (!goalCoordinate || !mapRegion) return false;
      return !isCoordinateVisible(goalCoordinate, mapRegion);
    }, [goalCoordinate, mapRegion]);

    const shouldShow = isVisible && isGoalOffScreen && !!goalCoordinate && !!mapRegion;

    // Calculate edge position for the indicator
    const edgePosition = useMemo(() => {
      if (!goalCoordinate || !mapRegion) return null;
      return calculateEdgePosition(
        goalCoordinate,
        { latitude: mapRegion.latitude, longitude: mapRegion.longitude },
        topInset,
        bottomInset,
      );
    }, [goalCoordinate, mapRegion, topInset, bottomInset]);

    // Entry/exit animation
    useEffect(() => {
      if (shouldShow) {
        fadeAnim.value = withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) });
        scaleAnim.value = withSpring(1, { damping: 14, stiffness: 120 });
      } else {
        fadeAnim.value = withTiming(0, { duration: 250 });
        scaleAnim.value = withTiming(0.6, { duration: 200 });
      }
    }, [shouldShow, fadeAnim, scaleAnim]);

    // Pulsing glow animation
    useEffect(() => {
      pulseAnim.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    }, [pulseAnim]);

    // Sonar ping animation
    useEffect(() => {
      pingAnim.value = withRepeat(
        withSequence(
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: 2000, easing: Easing.out(Easing.cubic) })
        ),
        -1,
        false
      );
    }, [pingAnim]);

    // Animated styles
    const containerStyle = useAnimatedStyle(() => ({
      opacity: fadeAnim.value,
      transform: [{ scale: scaleAnim.value }],
    }));

    const glowStyle = useAnimatedStyle(() => ({
      opacity: interpolate(pulseAnim.value, [0, 1], [0.4, 0.8], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(pulseAnim.value, [0, 1], [0.95, 1.05], Extrapolation.CLAMP) },
      ],
    }));

    const pingStyle = useAnimatedStyle(() => ({
      opacity: interpolate(pingAnim.value, [0, 0.3, 1], [0.6, 0.3, 0], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(pingAnim.value, [0, 1], [1, 2.5], Extrapolation.CLAMP) },
      ],
    }));

    if (!shouldShow || !edgePosition) return null;

    const distance = formatDistance(distanceMeters);

    return (
      <Animated.View
        style={[
          styles.indicatorContainer,
          {
            left: edgePosition.x - INDICATOR_SIZE / 2,
            top: edgePosition.y - INDICATOR_SIZE / 2,
          },
          containerStyle,
        ]}
        pointerEvents="none"
      >
        {/* Sonar ping ring */}
        <Animated.View style={[styles.pingRing, pingStyle]} />

        {/* Outer glow ring */}
        <Animated.View style={[styles.glowRing, glowStyle]} />

        {/* Arrow body */}
        <View
          style={[
            styles.arrowBody,
            { transform: [{ rotate: `${edgePosition.angle}deg` }] },
          ]}
        >
          <Ionicons name="navigate" size={24} color={Colors.gold} />
        </View>

        {/* Distance label */}
        <View style={styles.distanceLabel}>
          <Text style={styles.distanceText}>{distance}</Text>
        </View>
      </Animated.View>
    );
  }
);

TacticalEdgeIndicators.displayName = 'TacticalEdgeIndicators';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  indicatorContainer: {
    position: 'absolute',
    width: INDICATOR_SIZE,
    height: INDICATOR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 90,
  },
  pingRing: {
    position: 'absolute',
    width: INDICATOR_SIZE,
    height: INDICATOR_SIZE,
    borderRadius: INDICATOR_SIZE / 2,
    borderWidth: 2,
    borderColor: Colors.gold,
  },
  glowRing: {
    position: 'absolute',
    width: INDICATOR_SIZE + 6,
    height: INDICATOR_SIZE + 6,
    borderRadius: (INDICATOR_SIZE + 6) / 2,
    backgroundColor: 'rgba(200, 168, 78, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(200, 168, 78, 0.4)',
  },
  arrowBody: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(38, 50, 56, 0.88)',
    borderWidth: 1.5,
    borderColor: Colors.gold,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
  },
  distanceLabel: {
    position: 'absolute',
    bottom: -14,
    backgroundColor: 'rgba(38, 50, 56, 0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.5)',
  },
  distanceText: {
    fontSize: FontSizes.xs - 1,
    fontWeight: '800',
    color: Colors.gold,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});
