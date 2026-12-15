/**
 * ============================================================================
 * 📛 LEDGER STAMP ANIMATION — "Stamping the Ledger" Visual Feedback
 * ============================================================================
 *
 * A cinematic seal/stamp animation that plays during mission save operations.
 * Provides visual confirmation that the mission data has been safely recorded
 * to local storage (the "Double Vault" first save).
 *
 * Design: A brass seal slams down with a satisfying spring animation,
 * followed by an ink spread effect. The text "LOGGED" appears embossed.
 */

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, FontSizes, Spacing } from '@/constants/theme';

const isWeb = Platform.OS === 'web';

// ============================================================================
// TYPES
// ============================================================================

interface LedgerStampAnimationProps {
  /** Whether the stamp animation should play */
  isVisible: boolean;
  /** Called when the animation completes */
  onComplete?: () => void;
  /** Status text to display below the stamp */
  statusText?: string;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const LedgerStampAnimation: React.FC<LedgerStampAnimationProps> = ({
  isVisible,
  onComplete,
  statusText = 'Mission secured',
}) => {
  const [showComponent, setShowComponent] = useState(false);

  // Animation values
  const stampScale = useSharedValue(3);
  const stampOpacity = useSharedValue(0);
  const stampRotation = useSharedValue(-15);
  const inkSpread = useSharedValue(0);
  const textOpacity = useSharedValue(0);
  const sealGlow = useSharedValue(0);
  const containerOpacity = useSharedValue(0);

  useEffect(() => {
    if (isVisible) {
      setShowComponent(true);

      // Track all timeouts for proper cleanup on unmount
      const timers: ReturnType<typeof setTimeout>[] = [];

      // Phase 1: Container fade in
      containerOpacity.value = withTiming(1, { duration: 200 });

      // Phase 2: Stamp slams down (heavy spring) + MECHANICAL HAPTIC
      stampOpacity.value = withDelay(100, withTiming(1, { duration: 100 }));
      stampScale.value = withDelay(100,
        withSpring(1, {
          damping: 8,
          stiffness: 300,
          mass: 1.2,
        })
      );
      stampRotation.value = withDelay(100,
        withSpring(0, {
          damping: 12,
          stiffness: 200,
        })
      );

      // MECHANICAL HAPTIC: Heavy slam when stamp hits + secondary bounce
      // All haptics are fire-and-forget (.catch) to prevent native bridge hangs
      if (!isWeb) {
        timers.push(setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        }, 200));
        timers.push(setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }, 350));
        timers.push(setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }, 450));
      }

      // Phase 3: Ink spread effect
      inkSpread.value = withDelay(350,
        withTiming(1, {
          duration: 500,
          easing: Easing.out(Easing.cubic),
        })
      );

      // Phase 4: Seal glow pulse
      sealGlow.value = withDelay(500,
        withSequence(
          withTiming(1, { duration: 300 }),
          withTiming(0.4, { duration: 600 })
        )
      );

      // Phase 5: "LOGGED" text appears + light click haptic
      textOpacity.value = withDelay(600, withTiming(1, { duration: 400 }));
      if (!isWeb) {
        timers.push(setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }, 700));
      }

      // Phase 6: Auto-dismiss after animation
      timers.push(setTimeout(() => {
        containerOpacity.value = withTiming(0, { duration: 400 });
        timers.push(setTimeout(() => {
          setShowComponent(false);
          onComplete?.();
        }, 450));
      }, 2200));

      return () => timers.forEach(t => clearTimeout(t));
    } else {
      // Reset all values
      containerOpacity.value = 0;
      stampScale.value = 3;
      stampOpacity.value = 0;
      stampRotation.value = -15;
      inkSpread.value = 0;
      textOpacity.value = 0;
      sealGlow.value = 0;
      setShowComponent(false);
    }
  }, [isVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Animated styles
  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const stampStyle = useAnimatedStyle(() => ({
    opacity: stampOpacity.value,
    transform: [
      { scale: stampScale.value },
      { rotate: `${stampRotation.value}deg` },
    ],
  }));

  const inkStyle = useAnimatedStyle(() => ({
    opacity: inkSpread.value * 0.15,
    transform: [{ scale: inkSpread.value }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: sealGlow.value,
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
  }));

  if (!showComponent) return null;

  return (
    <Animated.View style={[styles.container, containerStyle]}>
      {/* Ink spread ring */}
      <Animated.View style={[styles.inkRing, inkStyle]} />

      {/* Seal glow */}
      <Animated.View style={[styles.sealGlow, glowStyle]} />

      {/* Main stamp */}
      <Animated.View style={[styles.stamp, stampStyle]}>
        <View style={styles.stampOuter}>
          <View style={styles.stampInner}>
            <Ionicons name="shield-checkmark" size={28} color={Colors.gold} />
          </View>
        </View>
      </Animated.View>

      {/* Status text */}
      <Animated.View style={[styles.textContainer, textStyle]}>
        <View style={styles.loggedBadge}>
          <Text style={styles.loggedText}>LOGGED</Text>
        </View>
        <Text style={styles.statusText}>{statusText}</Text>
      </Animated.View>
    </Animated.View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 28, 24, 0.6)',
    zIndex: 999,
  },
  inkRing: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: Colors.gold,
  },
  sealGlow: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.gold,
    ...Platform.select({
      ios: {
        shadowColor: Colors.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 30,
      },
      android: {
        elevation: 20,
      },
    }),
  },
  stamp: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: Colors.gold,
    backgroundColor: 'rgba(30, 28, 24, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  stampInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: 'rgba(200, 168, 78, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    alignItems: 'center',
    marginTop: Spacing.lg,
    gap: 6,
  },
  loggedBadge: {
    backgroundColor: Colors.gold,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 4,
  },
  loggedText: {
    fontSize: 12,
    fontWeight: '900',
    color: Colors.charcoal,
    letterSpacing: 3,
  },
  statusText: {
    fontSize: FontSizes.sm,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});

export default LedgerStampAnimation;
