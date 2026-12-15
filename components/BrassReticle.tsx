/**
 * ============================================================================
 * 🎯 BRASS RETICLE – Instant Re-center Button
 * ============================================================================
 *
 * A premium brass-styled button that instantly re-centers the map on the
 * operative when the user has panned away. Shows a subtle animated crosshair
 * and pulses gently when the map is off-center.
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

interface BrassReticleProps {
  /** Callback to re-center the map */
  onPress: () => void;
  /** Whether the map is currently off-center from user location */
  isOffCenter?: boolean;
  /** Whether the reticle is visible */
  isVisible?: boolean;
  /** Whether the signal is stable (triggers gold lock-on glow) */
  isSignalStable?: boolean;
}

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * Minimum time (ms) the isOffCenter prop must remain stable before the
 * pulse animation responds. Prevents GPS jitter (< 10m drifts that briefly
 * toggle isOffCenter) from causing distracting animation flicker.
 */
const OFF_CENTER_DEBOUNCE_MS = 600;

export const BrassReticle = memo<BrassReticleProps>(({
  onPress,
  isOffCenter = false,
  isVisible = true,
  isSignalStable = false,
}) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseRef = useRef<Animated.CompositeAnimation | null>(null);
  const lockOnGlowAnim = useRef(new Animated.Value(0)).current;
  const lockOnPulseRef = useRef<Animated.CompositeAnimation | null>(null);

  // Debounced off-center state: absorbs rapid GPS jitter toggling
  const [debouncedOffCenter, setDebouncedOffCenter] = React.useState(isOffCenter);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Clear any pending debounce
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (isOffCenter !== debouncedOffCenter) {
      // Debounce: only update after the prop stays stable
      debounceTimerRef.current = setTimeout(() => {
        setDebouncedOffCenter(isOffCenter);
        debounceTimerRef.current = null;
      }, OFF_CENTER_DEBOUNCE_MS);
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [isOffCenter, debouncedOffCenter]);

  // Visibility animation
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: isVisible ? 1 : 0,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [isVisible, fadeAnim]);

  // Pulse when off-center to draw attention (uses debounced value)
  useEffect(() => {
    if (pulseRef.current) {
      pulseRef.current.stop();
      pulseRef.current = null;
    }

    if (debouncedOffCenter) {
      const animation = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      pulseRef.current = animation;
      animation.start();
    } else {
      pulseAnim.setValue(1);
    }

    return () => {
      if (pulseRef.current) {
        pulseRef.current.stop();
      }
    };
  }, [debouncedOffCenter, pulseAnim]);

  // ========================================================================
  // 🔒 LOCK-ON GLOW: Gold glow when signal is stable
  // ========================================================================
  useEffect(() => {
    if (lockOnPulseRef.current) {
      lockOnPulseRef.current.stop();
      lockOnPulseRef.current = null;
    }

    if (isSignalStable && !debouncedOffCenter) {
      // Steady golden glow with subtle breathing
      const glowAnimation = Animated.loop(
        Animated.sequence([
          Animated.timing(lockOnGlowAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(lockOnGlowAnim, {
            toValue: 0.5,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );
      lockOnPulseRef.current = glowAnimation;
      glowAnimation.start();
    } else {
      Animated.timing(lockOnGlowAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }

    return () => {
      if (lockOnPulseRef.current) {
        lockOnPulseRef.current.stop();
      }
    };
  }, [isSignalStable, debouncedOffCenter, lockOnGlowAnim]);

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{ scale: pulseAnim }],
        },
      ]}
    >
      {/* 🔒 Lock-on Gold Glow Ring — visible when signal is stable */}
      <Animated.View
        style={[
          styles.lockOnGlow,
          { opacity: lockOnGlowAnim },
        ]}
        pointerEvents="none"
      />

      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.7}
        style={[
          styles.button,
          debouncedOffCenter && styles.buttonHighlight,
          isSignalStable && !debouncedOffCenter && styles.buttonLockedOn,
        ]}
      >
        {/* Crosshair reticle */}
        <View style={styles.reticleContainer}>
          {/* Outer ring */}
          <View style={[
            styles.outerRing,
            debouncedOffCenter && styles.outerRingActive,
          ]} />

          {/* Crosshair lines */}
          <View style={styles.crosshairH} />
          <View style={styles.crosshairV} />

          {/* Center dot */}
          <View style={[
            styles.centerDot,
            debouncedOffCenter && styles.centerDotActive,
          ]} />
        </View>

        {/* Icon overlay for visual clarity */}
        <Ionicons
          name="locate"
          size={18}
          color={debouncedOffCenter ? Colors.gold : Colors.charcoalLight}
          style={styles.icon}
        />
      </TouchableOpacity>
    </Animated.View>
  );
});

BrassReticle.displayName = 'BrassReticle';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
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
  buttonHighlight: {
    borderColor: Colors.gold,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
  },
  buttonLockedOn: {
    borderColor: Colors.gold,
    borderWidth: 2.5,
  },
  lockOnGlow: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(200, 168, 78, 0.25)',
    ...Platform.select({
      ios: {
        shadowColor: Colors.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.6,
        shadowRadius: 8,
      },
    }),
  },
  reticleContainer: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
  },
  outerRing: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.3)',
  },
  outerRingActive: {
    borderColor: 'rgba(200, 168, 78, 0.6)',
  },
  crosshairH: {
    position: 'absolute',
    width: 28,
    height: 1,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
  },
  crosshairV: {
    position: 'absolute',
    width: 1,
    height: 28,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
  },
  centerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.charcoalLight,
  },
  centerDotActive: {
    backgroundColor: Colors.gold,
  },
  icon: {
    position: 'absolute',
  },
});
