/**
 * ============================================================================
 * 🧭 BRASS COMPASS – Camera Orientation Toggle
 * ============================================================================
 *
 * An elegant brass-styled compass toggle that switches between:
 * - 'North Up' mode: Map always oriented with North at the top
 * - 'Follow Heading' mode: Map rotates to match walking direction
 *
 * When tapped, it cycles between modes with haptic feedback.
 * The compass needle smoothly animates to indicate the current heading.
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { StabilizerGearIcon } from '@/components/StabilizerGearIcon';

// ============================================================================
// TYPES
// ============================================================================

export type CompassMode = 'north-up' | 'follow-heading';

interface BrassCompassProps {
  /** Current compass mode */
  mode: CompassMode;
  /** User's current heading in degrees (0-360) */
  heading?: number;
  /** Callback when mode is toggled */
  onToggle: () => void;
  /** Whether the compass is visible */
  isVisible?: boolean;
  /** Whether inertial dampening is actively stabilizing */
  isStabilizing?: boolean;
  /** Whether anchor logic is engaged */
  isAnchored?: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const BrassCompass = memo<BrassCompassProps>(({
  mode,
  heading = 0,
  onToggle,
  isVisible = true,
  isStabilizing = false,
  isAnchored = false,
}) => {
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;

  // Visibility animation
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: isVisible ? 1 : 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isVisible ? 1 : 0.8,
        damping: 15,
        stiffness: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isVisible, fadeAnim, scaleAnim]);

  // Smooth heading rotation (only in follow-heading mode)
  useEffect(() => {
    if (mode === 'follow-heading') {
      Animated.timing(rotateAnim, {
        toValue: heading,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      // North-up: needle points to actual north (rotates with heading)
      Animated.timing(rotateAnim, {
        toValue: -heading, // Counter-rotate to always point north
        duration: 400,
        useNativeDriver: true,
      }).start();
    }
  }, [heading, mode, rotateAnim]);

  const isFollowing = mode === 'follow-heading';

  const needleRotation = rotateAnim.interpolate({
    inputRange: [-360, 360],
    outputRange: ['-360deg', '360deg'],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        },
      ]}
    >
      <TouchableOpacity
        onPress={onToggle}
        activeOpacity={0.7}
        style={[
          styles.compassButton,
          isFollowing && styles.compassButtonActive,
        ]}
      >
        {/* Brass outer ring */}
        <View style={styles.outerRing}>
          {/* Cardinal direction marks */}
          <View style={[styles.cardinalMark, styles.cardinalN]} />
          <View style={[styles.cardinalMark, styles.cardinalE]} />
          <View style={[styles.cardinalMark, styles.cardinalS]} />
          <View style={[styles.cardinalMark, styles.cardinalW]} />

          {/* Compass face */}
          <View style={styles.compassFace}>
            {/* Rotating needle */}
            <Animated.View
              style={[
                styles.needleContainer,
                {
                  transform: [{ rotate: needleRotation }],
                },
              ]}
            >
              {/* North needle (red) */}
              <View style={styles.needleNorth} />
              {/* South needle (dark) */}
              <View style={styles.needleSouth} />
              {/* Center pivot */}
              <View style={styles.needlePivot} />
            </Animated.View>

            {/* "N" label */}
            <Text style={styles.northLabel}>N</Text>
          </View>
        </View>

        {/* Mode indicator */}
        <View style={[
          styles.modeIndicator,
          isFollowing && styles.modeIndicatorActive,
        ]}>
          <Ionicons
            name={isFollowing ? 'navigate' : 'compass-outline'}
            size={8}
            color={isFollowing ? Colors.gold : Colors.charcoalLight}
          />
        </View>
      </TouchableOpacity>

      {/* ⚙️ Stabilizer Gear — Spinning brass gear when dampening is active */}
      <View style={styles.stabilizerContainer}>
        <StabilizerGearIcon
          isActive={isStabilizing}
          isAnchored={isAnchored}
          size={16}
          isVisible={isVisible}
        />
      </View>
    </Animated.View>
  );
});

BrassCompass.displayName = 'BrassCompass';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  compassButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.parchment,
    borderWidth: 2,
    borderColor: Colors.goldDark,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 4,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  compassButtonActive: {
    backgroundColor: 'rgba(200, 168, 78, 0.15)',
    borderColor: Colors.gold,
  },
  outerRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cardinalMark: {
    position: 'absolute',
    width: 2,
    height: 4,
    backgroundColor: Colors.goldDark,
  },
  cardinalN: {
    top: 0,
    alignSelf: 'center',
    backgroundColor: '#D32F2F', // Red for north
  },
  cardinalE: {
    right: 0,
    top: '50%',
    marginTop: -2,
    width: 4,
    height: 2,
  },
  cardinalS: {
    bottom: 0,
    alignSelf: 'center',
  },
  cardinalW: {
    left: 0,
    top: '50%',
    marginTop: -2,
    width: 4,
    height: 2,
  },
  compassFace: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  needleContainer: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
  },
  needleNorth: {
    position: 'absolute',
    top: 2,
    width: 3,
    height: 10,
    backgroundColor: '#D32F2F',
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  needleSouth: {
    position: 'absolute',
    bottom: 2,
    width: 3,
    height: 10,
    backgroundColor: Colors.charcoal,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  needlePivot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.gold,
    borderWidth: 1,
    borderColor: Colors.goldDark,
  },
  northLabel: {
    position: 'absolute',
    top: -1,
    fontSize: 7,
    fontWeight: '800',
    color: '#D32F2F',
    letterSpacing: 0,
  },
  modeIndicator: {
    position: 'absolute',
    bottom: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.parchment,
    borderWidth: 1,
    borderColor: Colors.parchmentDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeIndicatorActive: {
    backgroundColor: 'rgba(200, 168, 78, 0.3)',
    borderColor: Colors.gold,
  },
  stabilizerContainer: {
    position: 'absolute',
    bottom: -6,
    right: -6,
  },
});
