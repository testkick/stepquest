/**
 * World Access Screen — "Open the World Map"
 *
 * Step 3 of the onboarding sequence (after data-transparency → healthkit-onboarding).
 * - Explains Precise Location tracking for the expedition map
 * - Explains Notifications for treasure pings and quest updates
 * - Triggers system Location and Notifications permission prompts on button press
 * - Cartographer's Guild aesthetic: parchment background, gold compass icon
 * - Ink-bleed fade transition to next screen (ledger-authorization)
 */

import React, { useEffect, useRef, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
  Platform,
  Dimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const MAX_CARD_WIDTH = Math.min(SCREEN_WIDTH - 32, 520);

// ============================================================================
// DESIGN TOKENS — Cartographer's Guild: Warm Parchment / Gold
// ============================================================================
const C = {
  bgLight: '#F5F0E8',
  bgMid: '#EDE8DC',
  bgDark: '#E0D8C8',

  gold: '#C8A84E',
  goldDark: '#A68A3E',
  goldLight: '#E8D48B',
  goldSubtle: 'rgba(200, 168, 78, 0.15)',
  goldBorder: 'rgba(200, 168, 78, 0.3)',
  goldGlow: 'rgba(200, 168, 78, 0.08)',

  textPrimary: '#1A1208',
  textSecondary: '#6B5E4E',
  textMuted: '#9E8E7A',

  cardBg: 'rgba(255, 255, 255, 0.88)',
  cardBorder: 'rgba(200, 168, 78, 0.22)',

  locationBlue: '#5AC8FA',
  locationBlueSubtle: 'rgba(90, 200, 250, 0.12)',
  locationBlueBorder: 'rgba(90, 200, 250, 0.3)',

  notifOrange: '#FF9500',
  notifOrangeSubtle: 'rgba(255, 149, 0, 0.1)',
  notifOrangeBorder: 'rgba(255, 149, 0, 0.28)',

  inkBleed: '#1A1208',
} as const;

// ============================================================================
// ACCESS ROW
// ============================================================================
function AccessRow({
  icon,
  iconColor,
  iconBg,
  iconBorder,
  title,
  description,
}: {
  icon: string;
  iconColor: string;
  iconBg: string;
  iconBorder: string;
  title: string;
  description: string;
}) {
  return (
    <View style={[accessStyles.row, { borderColor: iconBorder, backgroundColor: iconBg }]}>
      <View style={[accessStyles.iconCircle, { borderColor: iconBorder }]}>
        <Ionicons name={icon as any} size={20} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={accessStyles.title}>{title}</Text>
        <Text style={accessStyles.description}>{description}</Text>
      </View>
    </View>
  );
}

const accessStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: C.textPrimary,
    marginBottom: 3,
  },
  description: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 17,
  },
});

// ============================================================================
// PROGRESS DOTS — 5 steps total
// ============================================================================
function ProgressDots({ current }: { current: number }) {
  const total = 5;
  return (
    <View style={dotStyles.container}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[
            dotStyles.dot,
            i + 1 < current && dotStyles.dotDone,
            i + 1 === current && dotStyles.dotActive,
          ]}
        />
      ))}
    </View>
  );
}

const dotStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
  },
  dotActive: {
    backgroundColor: C.gold,
    width: 18,
  },
  dotDone: {
    backgroundColor: C.goldDark,
  },
});

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export default function LocationOnboardingScreen() {
  const insets = useSafeAreaInsets();

  // Ink-bleed transition (dark overlay fades in on navigate forward)
  const inkOpacity = useRef(new Animated.Value(0)).current;

  // Card entrance animation
  const cardFade = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(32)).current;

  // Parchment unfold animation (scaleY: 0 → 1, "unrolling" effect)
  const parchmentUnfold = useRef(new Animated.Value(0)).current;

  // Compass spin animation
  const compassSpin = useRef(new Animated.Value(0)).current;

  // Permission state
  const [isRequesting, setIsRequesting] = useState(false);

  // ─── Entrance animations ────────────────────────────────────────────────────
  useEffect(() => {
    // Staggered "unfolding parchment" sequence:
    // 1. Card scales from 0 → 1 on Y-axis (parchment unfurl)
    // 2. Simultaneously fade in and slide up from below
    Animated.sequence([
      Animated.timing(parchmentUnfold, { toValue: 1, duration: 420, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(cardFade, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(cardSlide, { toValue: 0, tension: 50, friction: 11, useNativeDriver: true }),
      ]),
    ]).start();

    // Slow compass needle spin
    const spinLoop = () => {
      compassSpin.setValue(0);
      Animated.timing(compassSpin, {
        toValue: 1,
        duration: 12000,
        useNativeDriver: true,
      }).start(() => spinLoop());
    };
    spinLoop();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const compassRotation = compassSpin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // ─── Request permissions ────────────────────────────────────────────────────
  const handleContinue = useCallback(async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    // Haptic 'click' feedback on button press
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid); } catch { /* */ }

    // 1. Trigger native iOS Foreground Location permission dialog
    try {
      await Location.requestForegroundPermissionsAsync();
    } catch { /* proceed regardless */ }

    // 2. Request Notifications
    try {
      await Notifications.requestPermissionsAsync();
    } catch { /* proceed regardless */ }

    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }

    setIsRequesting(false);

    // Ink-bleed transition then navigate
    navigateToLedger();
  }, [isRequesting]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigateToLedger = useCallback(() => {
    // Ink-bleed: dark overlay bleeds in over the parchment
    Animated.timing(inkOpacity, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start(() => {
      router.replace('/ledger-authorization');
    });
  }, [inkOpacity]);

  // ─── RENDER ─────────────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Parchment background */}
      <LinearGradient
        colors={[C.bgLight, C.bgMid, C.bgDark]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Decorative parchment texture circles */}
      <View style={[styles.decorCircle, { top: -60, right: -60, width: 200, height: 200, borderRadius: 100 }]} />
      <View style={[styles.decorCircle, { bottom: 80, left: -80, width: 280, height: 280, borderRadius: 140 }]} />
      <View style={[styles.decorCircle, { top: 200, left: -30, width: 120, height: 120, borderRadius: 60 }]} />

      {/* Ink-bleed overlay (animates dark on transition) */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: C.inkBleed, opacity: inkOpacity, zIndex: 99 }]}
        pointerEvents="none"
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Progress Dots */}
        <ProgressDots current={3} />

        {/* Step label */}
        <Text style={styles.stepLabel}>WORLD ACCESS — STEP 3 OF 5</Text>

        {/* Animated Gold Compass */}
        <View style={styles.compassContainer}>
          <View style={styles.compassOuter}>
            <View style={styles.compassRing} />
            <Animated.View style={[styles.compassNeedle, { transform: [{ rotate: compassRotation }] }]}>
              <Ionicons name="compass" size={52} color={C.gold} />
            </Animated.View>
          </View>
        </View>

        {/* Main card — unfolding parchment entrance */}
        <Animated.View
          style={[
            styles.card,
            {
              opacity: cardFade,
              transform: [
                { translateY: cardSlide },
                {
                  scaleY: parchmentUnfold.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.08, 1],
                  }),
                },
              ],
            },
          ]}
        >
          {/* Card header */}
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLine} />
            <Text style={styles.cardLabel}>CARTOGRAPHER&apos;S GUILD</Text>
            <View style={styles.cardHeaderLine} />
          </View>

          <Text style={styles.title}>Open the World Map</Text>
          <Text style={styles.subtitle}>
            The Aetheric compass cannot plot your journey without knowing where you stand.
            Two field authorizations allow the Guild to detect disturbances along your route
            and track the course of your expedition in real time.
          </Text>

          {/* Access rows */}
          <AccessRow
            icon="location"
            iconColor={C.locationBlue}
            iconBg={C.locationBlueSubtle}
            iconBorder={C.locationBlueBorder}
            title="Precise Location"
            description="Required to detect Aetheric disturbances nearby, triangulate your position on the expedition map, and calculate the true distance of your journey."
          />
          <AccessRow
            icon="notifications"
            iconColor={C.notifOrange}
            iconBg={C.notifOrangeSubtle}
            iconBorder={C.notifOrangeBorder}
            title="Dispatch Notifications"
            description="Alerts you when an Aetheric disturbance enters your vicinity, when a quest dispatch arrives from the Guild, and for time-sensitive field events."
          />

          {/* Privacy note */}
          <View style={styles.privacyNote}>
            <Ionicons name="lock-closed" size={12} color={C.goldDark} />
            <Text style={styles.privacyNoteText}>
              Location data is used solely to track your expedition. It is never shared with third parties or used for advertising.
            </Text>
          </View>

          {/* Primary CTA — 'Continue' triggers native iOS permission dialogs */}
          <TouchableOpacity
            style={[styles.primaryButton, isRequesting && styles.buttonLoading]}
            onPress={handleContinue}
            disabled={isRequesting}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={[C.gold, C.goldDark]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryButtonGradient}
            ><Text style={styles.primaryButtonText}>{isRequesting ? 'Calibrating…' : 'Continue'}</Text></LinearGradient>
          </TouchableOpacity>
        </Animated.View>

        {/* Guild motto */}
        <Text style={styles.motto}>
          &ldquo;Per aspera, ad astra — through hardship, to the stars.&rdquo;
        </Text>
      </ScrollView>
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.bgLight,
  },
  decorCircle: {
    position: 'absolute',
    backgroundColor: C.goldGlow,
    borderWidth: 1,
    borderColor: C.goldSubtle,
  },
  scrollContent: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: C.textMuted,
    letterSpacing: 2,
    marginBottom: 20,
  },

  // Compass
  compassContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  compassOuter: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  compassRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: C.goldBorder,
    borderStyle: 'dashed',
    backgroundColor: C.goldSubtle,
  },
  compassNeedle: {
    zIndex: 2,
  },

  // Card
  card: {
    width: MAX_CARD_WIDTH,
    backgroundColor: C.cardBg,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: C.cardBorder,
    padding: 22,
    marginBottom: 20,
    alignSelf: 'center',
    ...Platform.select({
      ios: {
        shadowColor: C.gold,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 18,
      },
      android: { elevation: 6 },
    }),
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    gap: 10,
  },
  cardHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: C.goldBorder,
  },
  cardLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: C.gold,
    letterSpacing: 2.5,
    flexShrink: 1,
  },

  title: {
    fontSize: 24,
    fontWeight: '800',
    color: C.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  subtitle: {
    fontSize: 13,
    color: C.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    paddingHorizontal: 4,
  },

  // Privacy note
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    paddingTop: 10,
    marginTop: 4,
    marginBottom: 18,
    borderTopWidth: 1,
    borderTopColor: C.goldBorder,
  },
  privacyNoteText: {
    flex: 1,
    fontSize: 11,
    color: C.textMuted,
    lineHeight: 16,
  },

  // Primary button
  primaryButton: {
    borderRadius: 13,
    overflow: 'hidden',
    marginBottom: 10,
    ...Platform.select({
      ios: {
        shadowColor: C.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
      },
      android: { elevation: 6 },
    }),
  },
  primaryButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 24,
    gap: 10,
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
    letterSpacing: 0.5,
    fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
  },
  buttonLoading: {
    opacity: 0.6,
  },

  // Guild motto
  motto: {
    fontSize: 11,
    fontStyle: 'italic',
    color: C.textMuted,
    textAlign: 'center',
    paddingHorizontal: 30,
    lineHeight: 17,
    marginTop: 4,
  },
});
