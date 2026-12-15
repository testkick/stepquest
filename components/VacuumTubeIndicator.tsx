/**
 * ============================================================================
 * 📡 VACUUM TUBE INDICATOR – Thematic GPS Signal Status
 * ============================================================================
 *
 * A retro-futuristic "vacuum tube" indicator that shows GPS signal quality.
 * - Glows GREEN for high-accuracy GPS lock
 * - Pulses AMBER during medium accuracy / network transitions
 * - Glows RED when searching for signal
 *
 * Themed to match the spy/operative aesthetic of the app.
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { Colors } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

export type SignalQuality = 'high' | 'medium' | 'low' | 'searching';

interface VacuumTubeIndicatorProps {
  /** Current GPS signal quality */
  signalQuality: SignalQuality;
  /** Current GPS accuracy in meters (optional) */
  accuracy?: number | null;
  /** Whether currently in a network transition */
  isTransitioning?: boolean;
  /** Compact mode (smaller) */
  compact?: boolean;
  /** Whether the indicator is visible */
  isVisible?: boolean;
}

// ============================================================================
// SIGNAL CONFIGURATION
// ============================================================================

const SIGNAL_CONFIG: Record<SignalQuality, {
  color: string;
  glowColor: string;
  label: string;
  pulseSpeed: number; // ms per cycle, 0 = no pulse
}> = {
  high: {
    color: '#22C55E',     // Green
    glowColor: 'rgba(34, 197, 94, 0.6)',
    label: 'LOCKED',
    pulseSpeed: 0,        // No pulse when locked
  },
  medium: {
    color: '#EAB308',     // Amber
    glowColor: 'rgba(234, 179, 8, 0.5)',
    label: 'SIGNAL',
    pulseSpeed: 1500,     // Slow pulse
  },
  low: {
    color: '#F97316',     // Orange
    glowColor: 'rgba(249, 115, 22, 0.5)',
    label: 'WEAK',
    pulseSpeed: 1000,     // Medium pulse
  },
  searching: {
    color: '#EF4444',     // Red
    glowColor: 'rgba(239, 68, 68, 0.5)',
    label: 'SEARCH',
    pulseSpeed: 600,      // Fast pulse
  },
};

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * Minimum time (ms) the signal quality must remain at a new level before
 * the indicator updates its visual state. Prevents rapid flickering during
 * GPS signal fluctuations at quality boundaries.
 */
const SIGNAL_DEBOUNCE_MS = 800;

export const VacuumTubeIndicator = memo<VacuumTubeIndicatorProps>(({
  signalQuality,
  accuracy,
  isTransitioning = false,
  compact = false,
  isVisible = true,
}) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.5)).current;
  const pulseAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // Debounced signal quality: absorbs rapid fluctuations between states
  const [debouncedQuality, setDebouncedQuality] = React.useState(signalQuality);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (signalQuality !== debouncedQuality) {
      // Allow immediate transition TO 'searching' (urgent), debounce others
      if (signalQuality === 'searching') {
        setDebouncedQuality(signalQuality);
      } else {
        debounceTimerRef.current = setTimeout(() => {
          setDebouncedQuality(signalQuality);
          debounceTimerRef.current = null;
        }, SIGNAL_DEBOUNCE_MS);
      }
    }

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [signalQuality, debouncedQuality]);

  // Handle visibility
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: isVisible ? 1 : 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [isVisible, fadeAnim]);

  // Handle glow pulse based on debounced signal quality
  useEffect(() => {
    // Stop existing animation
    if (pulseAnimRef.current) {
      pulseAnimRef.current.stop();
      pulseAnimRef.current = null;
    }

    const config = SIGNAL_CONFIG[debouncedQuality];

    if (config.pulseSpeed === 0) {
      // Steady glow for locked signal
      Animated.timing(glowAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    } else {
      // Pulsing glow for searching/weak signal
      const animation = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: config.pulseSpeed / 2,
            useNativeDriver: true,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.2,
            duration: config.pulseSpeed / 2,
            useNativeDriver: true,
          }),
        ])
      );
      pulseAnimRef.current = animation;
      animation.start();
    }

    return () => {
      if (pulseAnimRef.current) {
        pulseAnimRef.current.stop();
      }
    };
  }, [debouncedQuality, glowAnim]);

  const config = SIGNAL_CONFIG[isTransitioning ? 'low' : debouncedQuality];
  const tubeSize = compact ? 12 : 18;
  const fontSize = compact ? 8 : 9;

  return (
    <Animated.View
      style={[
        styles.container,
        compact && styles.containerCompact,
        { opacity: fadeAnim },
      ]}
      pointerEvents="none"
    >
      {/* Tube housing (brass frame) */}
      <View style={[
        styles.tubeHousing,
        compact && styles.tubeHousingCompact,
      ]}>
        {/* Outer glow ring */}
        <Animated.View
          style={[
            styles.tubeGlow,
            {
              width: tubeSize + 8,
              height: tubeSize + 8,
              borderRadius: (tubeSize + 8) / 2,
              backgroundColor: config.glowColor,
              opacity: glowAnim,
            },
          ]}
        />

        {/* Inner tube (the actual light) */}
        <Animated.View
          style={[
            styles.tubeLight,
            {
              width: tubeSize,
              height: tubeSize,
              borderRadius: tubeSize / 2,
              backgroundColor: config.color,
              opacity: Animated.add(
                Animated.multiply(glowAnim, 0.5),
                0.5
              ),
            },
          ]}
        >
          {/* Specular highlight */}
          <View style={[
            styles.specularHighlight,
            {
              width: tubeSize * 0.35,
              height: tubeSize * 0.35,
              borderRadius: tubeSize * 0.175,
            },
          ]} />
        </Animated.View>

        {/* Brass ring */}
        <View style={[
          styles.brassRing,
          {
            width: tubeSize + 4,
            height: tubeSize + 4,
            borderRadius: (tubeSize + 4) / 2,
          },
        ]} />
      </View>

      {/* Label */}
      {!compact && (
        <Text style={[styles.label, { fontSize, color: config.color }]}>
          {isTransitioning ? 'SYNC' : config.label}
        </Text>
      )}

      {/* Accuracy readout */}
      {!compact && accuracy != null && accuracy > 0 && (
        <Text style={[styles.accuracy, { fontSize: fontSize - 1 }]}>
          ±{Math.round(accuracy)}m
        </Text>
      )}
    </Animated.View>
  );
});

VacuumTubeIndicator.displayName = 'VacuumTubeIndicator';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  containerCompact: {
    gap: 0,
  },
  tubeHousing: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 34,
    height: 34,
  },
  tubeHousingCompact: {
    width: 24,
    height: 24,
  },
  tubeGlow: {
    position: 'absolute',
  },
  tubeLight: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 2,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  specularHighlight: {
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    marginTop: 1,
  },
  brassRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: Colors.goldDark,
    ...Platform.select({
      ios: {
        shadowColor: Colors.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.3,
        shadowRadius: 2,
      },
    }),
  },
  label: {
    fontWeight: '700',
    letterSpacing: 1.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  accuracy: {
    color: Colors.charcoalLight,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '500',
  },
});
