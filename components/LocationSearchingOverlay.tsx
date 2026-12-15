/**
 * Location Searching Overlay - Full-Screen Null Island Prevention UI
 *
 * A premium, full-screen parchment-themed overlay displayed when the user's
 * location is being acquired, pending, or temporarily lost. This overlay
 * completely covers the map to ensure the user NEVER sees (0,0) coordinates
 * or a blank ocean — instead they see an elegant, branded loading experience.
 *
 * RELEASE POLISH: Upgraded from floating card to full-screen cover to
 * eliminate any possibility of Null Island being visible during GPS acquisition.
 */

import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Platform,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// ============================================================================
// DESIGN TOKENS
// ============================================================================

const Journal = {
  bg: '#F9F6F1',
  bgWarm: '#F5F0E8',
  charcoal: '#2C2C2E',
  slate: '#8E8E93',
  slateLight: '#AEAEB2',
  gold: '#D4A547',
  goldDark: '#B8893A',
  goldGlow: 'rgba(212, 165, 71, 0.3)',
  goldSubtle: 'rgba(212, 165, 71, 0.08)',
  goldLine: 'rgba(212, 165, 71, 0.15)',
} as const;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ============================================================================
// TYPES
// ============================================================================

type SearchState = 'acquiring' | 'searching' | 'reconnecting' | 'low_accuracy';

interface LocationSearchingOverlayProps {
  visible: boolean;
  state?: SearchState;
  /** Optional: last known location city/area name */
  lastKnownArea?: string;
}

const STATE_CONFIG: Record<SearchState, { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }> = {
  acquiring: {
    icon: 'navigate-circle-outline',
    title: 'Acquiring Position',
    subtitle: 'Calibrating compass...',
  },
  searching: {
    icon: 'compass-outline',
    title: 'Locating Signal',
    subtitle: 'Triangulating your coordinates...',
  },
  reconnecting: {
    icon: 'cellular-outline',
    title: 'Reconnecting',
    subtitle: 'Restoring position link...',
  },
  low_accuracy: {
    icon: 'scan-outline',
    title: 'Refining Position',
    subtitle: 'Improving accuracy...',
  },
};

// ============================================================================
// COMPONENT
// ============================================================================

export const LocationSearchingOverlay: React.FC<LocationSearchingOverlayProps> = ({
  visible,
  state = 'acquiring',
  lastKnownArea,
}) => {
  const insets = useSafeAreaInsets();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0.6)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const ringScale1 = useRef(new Animated.Value(0.8)).current;
  const ringScale2 = useRef(new Animated.Value(0.6)).current;
  const ringOpacity1 = useRef(new Animated.Value(0.4)).current;
  const ringOpacity2 = useRef(new Animated.Value(0.3)).current;
  const dotAnim1 = useRef(new Animated.Value(0)).current;
  const dotAnim2 = useRef(new Animated.Value(0)).current;
  const dotAnim3 = useRef(new Animated.Value(0)).current;

  // Fade in/out — smooth but fast for premium feel
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 350 : 500, // Slower fade-out for smooth transition
      useNativeDriver: true,
    }).start();
  }, [visible, fadeAnim]);

  // Pulsing animation
  useEffect(() => {
    if (!visible) return;

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.6,
          duration: 1500,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [visible, pulseAnim]);

  // Rotating compass animation
  useEffect(() => {
    if (!visible) return;

    const rotation = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 4000,
        useNativeDriver: true,
      }),
    );
    rotation.start();
    return () => rotation.stop();
  }, [visible, rotateAnim]);

  // Expanding ring animations
  useEffect(() => {
    if (!visible) return;

    const ring1 = Animated.loop(
      Animated.parallel([
        Animated.timing(ringScale1, {
          toValue: 1.8,
          duration: 2200,
          useNativeDriver: true,
        }),
        Animated.timing(ringOpacity1, {
          toValue: 0,
          duration: 2200,
          useNativeDriver: true,
        }),
      ]),
    );

    const ring2 = Animated.loop(
      Animated.sequence([
        Animated.delay(800),
        Animated.parallel([
          Animated.timing(ringScale2, {
            toValue: 1.8,
            duration: 2200,
            useNativeDriver: true,
          }),
          Animated.timing(ringOpacity2, {
            toValue: 0,
            duration: 2200,
            useNativeDriver: true,
          }),
        ]),
      ]),
    );

    ring1.start();
    ring2.start();

    return () => {
      ring1.stop();
      ring2.stop();
      ringScale1.setValue(0.8);
      ringScale2.setValue(0.6);
      ringOpacity1.setValue(0.4);
      ringOpacity2.setValue(0.3);
    };
  }, [visible, ringScale1, ringScale2, ringOpacity1, ringOpacity2]);

  // Staggered dot animation for loading indicator
  useEffect(() => {
    if (!visible) return;

    const createDotLoop = (anim: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(anim, { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0, duration: 400, useNativeDriver: true }),
          Animated.delay(600 - delay),
        ]),
      );

    const d1 = createDotLoop(dotAnim1, 0);
    const d2 = createDotLoop(dotAnim2, 200);
    const d3 = createDotLoop(dotAnim3, 400);

    d1.start();
    d2.start();
    d3.start();

    return () => {
      d1.stop();
      d2.stop();
      d3.stop();
    };
  }, [visible, dotAnim1, dotAnim2, dotAnim3]);

  const config = STATE_CONFIG[state];
  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  if (!visible) return null;

  return (
    <Animated.View
      style={[styles.fullScreenOverlay, { opacity: fadeAnim }]}
      pointerEvents="none"
    >
      {/* Parchment background — completely covers the map */}
      <LinearGradient
        colors={[Journal.bg, Journal.bgWarm, Journal.bg]}
        locations={[0, 0.5, 1]}
        style={styles.backgroundGradient}
      >
        {/* Subtle grid lines for a cartographic feel */}
        <View style={styles.gridContainer}>
          {[...Array(6)].map((_, i) => (
            <View
              key={`h-${i}`}
              style={[
                styles.gridLineH,
                { top: `${(i + 1) * 14}%` },
              ]}
            />
          ))}
          {[...Array(4)].map((_, i) => (
            <View
              key={`v-${i}`}
              style={[
                styles.gridLineV,
                { left: `${(i + 1) * 20}%` },
              ]}
            />
          ))}
        </View>

        {/* Centered content — compass + status */}
        <View style={[styles.centeredContent, { paddingTop: insets.top + 60 }]}>
          {/* Pulsing compass rings */}
          <View style={styles.ringContainer}>
            <Animated.View
              style={[
                styles.ring,
                {
                  transform: [{ scale: ringScale1 }],
                  opacity: ringOpacity1,
                },
              ]}
            />
            <Animated.View
              style={[
                styles.ring,
                styles.ringInner,
                {
                  transform: [{ scale: ringScale2 }],
                  opacity: ringOpacity2,
                },
              ]}
            />

            {/* Rotating compass icon */}
            <Animated.View
              style={[
                styles.iconContainer,
                {
                  opacity: pulseAnim,
                  transform: [{ rotate: spin }],
                },
              ]}
            >
              <LinearGradient
                colors={[Journal.gold, Journal.goldDark]}
                style={styles.iconGradient}
              >
                <Ionicons name={config.icon} size={32} color="#fff" />
              </LinearGradient>
            </Animated.View>
          </View>

          <Text style={styles.title}>{config.title}</Text>
          <Text style={styles.subtitle}>{config.subtitle}</Text>

          {/* Animated loading dots */}
          <View style={styles.dotsContainer}>
            {[dotAnim1, dotAnim2, dotAnim3].map((anim, i) => (
              <Animated.View
                key={`dot-${i}`}
                style={[
                  styles.dot,
                  {
                    opacity: anim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.25, 1],
                    }),
                    transform: [{
                      scale: anim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.8, 1.2],
                      }),
                    }],
                  },
                ]}
              />
            ))}
          </View>

          {lastKnownArea ? (
            <View style={styles.lastKnownRow}>
              <Ionicons name="pin-outline" size={12} color={Journal.slateLight} />
              <Text style={styles.lastKnownText}>
                Last known: {lastKnownArea}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Bottom branding — subtle operative aesthetic */}
        <View style={[styles.bottomBranding, { paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.brandingDivider} />
          <Text style={styles.brandingText}>STEPQUEST</Text>
          <Text style={styles.brandingSubtext}>Initializing Field Operations</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  fullScreenOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100, // Above map and other overlays
  },
  backgroundGradient: {
    flex: 1,
    position: 'relative',
  },
  // Cartographic grid
  gridContainer: {
    ...StyleSheet.absoluteFillObject,
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Journal.goldLine,
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: Journal.goldLine,
  },
  // Centered content
  centeredContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Ring animation
  ringContainer: {
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  ring: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    borderColor: Journal.gold,
  },
  ringInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  // Icon
  iconContainer: {
    zIndex: 2,
  },
  iconGradient: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  // Typography
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: Journal.charcoal,
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    color: Journal.slate,
    textAlign: 'center',
    lineHeight: 20,
  },
  // Loading dots
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Journal.gold,
  },
  // Last known area
  lastKnownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 4,
  },
  lastKnownText: {
    fontSize: 12,
    color: Journal.slateLight,
  },
  // Bottom branding
  bottomBranding: {
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  brandingDivider: {
    width: SCREEN_WIDTH * 0.3,
    height: 1,
    backgroundColor: Journal.goldLine,
    marginBottom: 12,
  },
  brandingText: {
    fontSize: 11,
    fontWeight: '700',
    color: Journal.slateLight,
    letterSpacing: 3,
  },
  brandingSubtext: {
    fontSize: 10,
    color: Journal.slateLight,
    marginTop: 4,
    letterSpacing: 0.5,
  },
});

export default LocationSearchingOverlay;
