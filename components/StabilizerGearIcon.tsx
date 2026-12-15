/**
 * ============================================================================
 * ⚙️ STABILIZER GEAR ICON — Visual Feedback for Inertial Dampening
 * ============================================================================
 *
 * A spinning brass gear icon that appears near the compass when the Inertial
 * Dampening system is actively smoothing position data. The gear spins
 * continuously while stabilization is active and fades out when inactive.
 *
 * Visual design:
 * - Brass/gold colored gear
 * - Smooth rotation animation
 * - Fade in/out transitions
 * - Compact size to sit alongside the compass
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

interface StabilizerGearIconProps {
  /** Whether stabilization is currently active */
  isActive: boolean;
  /** Whether anchor logic is engaged (shows a lock overlay) */
  isAnchored?: boolean;
  /** Size of the gear icon */
  size?: number;
  /** Whether to show the component */
  isVisible?: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const StabilizerGearIcon = memo<StabilizerGearIconProps>(({
  isActive,
  isAnchored = false,
  size = 20,
  isVisible = true,
}) => {
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.5)).current;
  const spinAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // ========================================================================
  // VISIBILITY
  // ========================================================================
  useEffect(() => {
    const targetOpacity = isVisible && isActive ? 1 : 0;
    const targetScale = isVisible && isActive ? 1 : 0.5;

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: targetOpacity,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: targetScale,
        damping: 15,
        stiffness: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isVisible, isActive, fadeAnim, scaleAnim]);

  // ========================================================================
  // SPIN ANIMATION
  // ========================================================================
  useEffect(() => {
    if (spinAnimRef.current) {
      spinAnimRef.current.stop();
      spinAnimRef.current = null;
    }

    if (isActive) {
      // Determine spin speed based on state
      const duration = isAnchored ? 4000 : 2500; // Slower when anchored

      rotateAnim.setValue(0);
      const spinAnimation = Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinAnimRef.current = spinAnimation;
      spinAnimation.start();
    } else {
      rotateAnim.setValue(0);
    }

    return () => {
      if (spinAnimRef.current) {
        spinAnimRef.current.stop();
      }
    };
  }, [isActive, isAnchored, rotateAnim]);

  const rotation = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [
            { scale: scaleAnim },
            { rotate: rotation },
          ],
        },
      ]}
      pointerEvents="none"
    >
      <View style={[styles.gearContainer, { width: size + 8, height: size + 8 }]}>
        {/* Brass gear ring */}
        <View style={[
          styles.gearRing,
          {
            width: size + 4,
            height: size + 4,
            borderRadius: (size + 4) / 2,
          },
        ]} />

        {/* Gear icon */}
        <Ionicons
          name={isAnchored ? 'lock-closed' : 'cog'}
          size={size}
          color={isAnchored ? Colors.goldLight : Colors.gold}
        />

        {/* Inner highlight */}
        <View style={[
          styles.innerHighlight,
          {
            width: size * 0.3,
            height: size * 0.3,
            borderRadius: size * 0.15,
            top: 3,
            right: 3,
          },
        ]} />
      </View>
    </Animated.View>
  );
});

StabilizerGearIcon.displayName = 'StabilizerGearIcon';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  gearContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gearRing: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: Colors.goldBorder,
    ...Platform.select({
      ios: {
        shadowColor: Colors.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.4,
        shadowRadius: 3,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  innerHighlight: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
});
