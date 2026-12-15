/**
 * Data Transparency Ledger — Onboarding Step 0
 *
 * The very first screen of the onboarding sequence.
 * Explicitly lists ALL data points requested with their plain-English purpose.
 * Users must tap "Acknowledge and Sign" before proceeding.
 *
 * Data points disclosed:
 *  - Steps         → Activity tracking & XP rewards
 *  - Distance      → Quest progress & journal stats
 *  - Location      → Map display, quest routing, POI discovery
 *  - Tracking (ATT)→ Cross-device relic sync & localized events
 */

import React, { useRef, useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
  Platform,
  Dimensions,
  Easing,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const MAX_CARD_WIDTH = Math.min(SCREEN_WIDTH - 32, 520);

// ============================================================================
// DESIGN TOKENS — Dark Ledger (matching ledger-authorization)
// ============================================================================
const L = {
  bgDark: '#1A1208',
  bgLeather: '#2C1B0E',
  bgParchment: '#3D2B1A',

  gold: '#C8A84E',
  goldDark: '#A68A3E',
  goldLight: '#E8D48B',
  goldSubtle: 'rgba(200, 168, 78, 0.12)',
  goldBorder: 'rgba(200, 168, 78, 0.25)',
  goldGlow: 'rgba(200, 168, 78, 0.15)',

  cardBg: 'rgba(61, 43, 26, 0.88)',
  cardBorder: 'rgba(200, 168, 78, 0.22)',
  divider: 'rgba(200, 168, 78, 0.1)',

  textPrimary: '#E8DCC8',
  textSecondary: '#A69882',
  textMuted: '#7A6B58',

  // Permission type colours
  healthRed: '#FF2D55',
  healthRedSubtle: 'rgba(255, 45, 85, 0.12)',
  healthRedBorder: 'rgba(255, 45, 85, 0.25)',

  locationBlue: '#5AC8FA',
  locationBlueSubtle: 'rgba(90, 200, 250, 0.1)',
  locationBlueBorder: 'rgba(90, 200, 250, 0.25)',

  motionGreen: '#4CD964',
  motionGreenSubtle: 'rgba(76, 217, 100, 0.1)',
  motionGreenBorder: 'rgba(76, 217, 100, 0.25)',

  trackingOrange: '#FF9500',
  trackingOrangeSubtle: 'rgba(255, 149, 0, 0.1)',
  trackingOrangeBorder: 'rgba(255, 149, 0, 0.25)',

  signedGreen: '#6B8E23',
  signedGreenBg: 'rgba(107, 142, 35, 0.12)',
  signedGreenBorder: 'rgba(107, 142, 35, 0.3)',
} as const;

// ─── Data point definition ───────────────────────────────────────────────────
interface DataPoint {
  id: string;
  systemLabel: string;       // Official system terminology
  readableLabel: string;     // Human-readable label
  icon: React.ComponentProps<typeof Ionicons>['name'];
  accentColor: string;
  subtleBg: string;
  subtleBorder: string;
  systemAccess: string;      // Bold system access line
  purpose: string;           // Plain English explanation
  legalBasis: string;        // Brief legal/privacy note
}

const DATA_POINTS: DataPoint[] = [
  {
    id: 'steps',
    systemLabel: 'HKQuantityTypeIdentifierStepCount',
    readableLabel: 'Step Count',
    icon: 'footsteps',
    accentColor: L.healthRed,
    subtleBg: L.healthRedSubtle,
    subtleBorder: L.healthRedBorder,
    systemAccess: 'SYSTEM ACCESS: READ STEPS',
    purpose: 'Your step count powers the XP reward system. Every step you walk earns progression in the game, converting real-world movement into in-game achievements.',
    legalBasis: 'Read-only. Never written back to Apple Health. Stays on device.',
  },
  {
    id: 'distance',
    systemLabel: 'HKQuantityTypeIdentifierDistanceWalkingRunning',
    readableLabel: 'Walking Distance',
    icon: 'navigate',
    accentColor: L.healthRed,
    subtleBg: L.healthRedSubtle,
    subtleBorder: L.healthRedBorder,
    systemAccess: 'SYSTEM ACCESS: READ DISTANCE',
    purpose: 'Distance data drives your quest progress bar and weekly journal stats, giving you a real measure of how far you have explored.',
    legalBasis: 'Read-only. Raw HealthKit data never transmitted to our servers.',
  },
  {
    id: 'location',
    systemLabel: 'NSLocationWhenInUseUsageDescription',
    readableLabel: 'Precise Location (When In Use)',
    icon: 'location',
    accentColor: L.locationBlue,
    subtleBg: L.locationBlueSubtle,
    subtleBorder: L.locationBlueBorder,
    systemAccess: 'SYSTEM ACCESS: READ LOCATION',
    purpose: 'Your GPS coordinates are used to display your position on the map, generate nearby quests, calculate walking routes, and unlock real-world points of interest.',
    legalBasis: 'Used for map display and quest routing only. Never shared with advertisers.',
  },
  {
    id: 'motion',
    systemLabel: 'NSMotionUsageDescription (CMMotionActivityManager)',
    readableLabel: 'Motion & Fitness Activity',
    icon: 'timer',
    accentColor: L.motionGreen,
    subtleBg: L.motionGreenSubtle,
    subtleBorder: L.motionGreenBorder,
    systemAccess: 'SYSTEM ACCESS: READ MOTION & FITNESS',
    purpose: 'Motion data enables accurate step counting via the on-device pedometer, even when the screen is locked, so your activity is captured during your entire expedition.',
    legalBasis: 'Processed entirely on-device. No raw sensor data leaves your phone.',
  },
  {
    id: 'tracking',
    systemLabel: 'NSUserTrackingUsageDescription (ATT)',
    readableLabel: 'App Tracking Transparency',
    icon: 'eye',
    accentColor: L.trackingOrange,
    subtleBg: L.trackingOrangeSubtle,
    subtleBorder: L.trackingOrangeBorder,
    systemAccess: 'SYSTEM ACCESS: DEVICE IDENTIFIER (OPTIONAL)',
    purpose: 'If granted, your device identifier links discovered relics across your devices and enables localized weather-based expedition events in your region. This is fully optional — the app works completely without it.',
    legalBasis: 'Never used for third-party advertising. You can decline with no loss of core features.',
  },
];

// ─── Progress dots — 5 steps total ──────────────────────────────────────────
function ProgressDots({ current }: { current: number }) {
  const total = 5;
  return (
    <View style={dotsStyles.container}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={[
            dotsStyles.dot,
            i + 1 < current && dotsStyles.dotDone,
            i + 1 === current && dotsStyles.dotActive,
          ]}
        />
      ))}
    </View>
  );
}

const dotsStyles = StyleSheet.create({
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
    backgroundColor: L.gold,
    width: 18,
  },
  dotDone: {
    backgroundColor: L.goldDark,
  },
});

// ─── Individual data point row ───────────────────────────────────────────────
function DataPointRow({ point, index }: { point: DataPoint; index: number }) {
  const entryAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entryAnim, {
      toValue: 1,
      duration: 350,
      delay: index * 80,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [entryAnim, index]);

  return (
    <Animated.View
      style={[
        rowStyles.container,
        {
          opacity: entryAnim,
          transform: [{ translateX: entryAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
          borderColor: point.subtleBorder,
          backgroundColor: point.subtleBg,
        },
      ]}
    >
      {/* Icon + label */}
      <View style={rowStyles.headerRow}>
        <View style={[rowStyles.iconCircle, { borderColor: point.subtleBorder }]}>
          <Ionicons name={point.icon} size={18} color={point.accentColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[rowStyles.systemAccess, { color: point.accentColor }]}>
            {point.systemAccess}
          </Text>
          <Text style={rowStyles.readableLabel}>{point.readableLabel}</Text>
        </View>
      </View>

      {/* System identifier */}
      <View style={rowStyles.systemIdRow}>
        <Text style={rowStyles.systemIdLabel}>SYSTEM ID:</Text>
        <Text style={rowStyles.systemId} numberOfLines={2}>{point.systemLabel}</Text>
      </View>

      {/* Purpose */}
      <Text style={rowStyles.purpose}>{point.purpose}</Text>

      {/* Legal basis */}
      <View style={rowStyles.legalRow}>
        <Ionicons name="shield-checkmark-outline" size={11} color={L.signedGreen} />
        <Text style={rowStyles.legalText}>{point.legalBasis}</Text>
      </View>
    </Animated.View>
  );
}

const rowStyles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  systemAccess: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  readableLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: L.textPrimary,
  },
  systemIdRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginBottom: 8,
    paddingLeft: 2,
  },
  systemIdLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: L.textMuted,
    letterSpacing: 1,
    marginTop: 1,
    flexShrink: 0,
  },
  systemId: {
    flex: 1,
    fontSize: 9,
    color: L.textMuted,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    lineHeight: 13,
  },
  purpose: {
    fontSize: 12,
    color: L.textSecondary,
    lineHeight: 18,
    marginBottom: 8,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legalText: {
    flex: 1,
    fontSize: 10,
    color: L.signedGreen,
    lineHeight: 14,
  },
});

// ============================================================================
// MAIN SCREEN
// ============================================================================
export default function DataTransparencyScreen() {
  const insets = useSafeAreaInsets();
  const [isSigning, setIsSigning] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);

  // Entrance animation
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;
  const signAnim = useRef(new Animated.Value(1)).current;
  const flickerAnim = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 10, useNativeDriver: true }),
    ]).start();

    // Ambient flicker
    const flicker = () => {
      Animated.sequence([
        Animated.timing(flickerAnim, { toValue: 0.7 + Math.random() * 0.3, duration: 300 + Math.random() * 500, useNativeDriver: true }),
        Animated.timing(flickerAnim, { toValue: 0.85 + Math.random() * 0.15, duration: 200 + Math.random() * 300, useNativeDriver: true }),
      ]).start(() => flicker());
    };
    flicker();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAcknowledge = useCallback(async () => {
    if (isSigning || hasSigned) return;

    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy); } catch { /* */ }
    setIsSigning(true);

    // Stamp animation
    Animated.sequence([
      Animated.timing(signAnim, { toValue: 0.94, duration: 120, useNativeDriver: true }),
      Animated.spring(signAnim, { toValue: 1, tension: 80, friction: 6, useNativeDriver: true }),
    ]).start(async () => {
      setHasSigned(true);
      setIsSigning(false);
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
      // Short pause so the signed state is visible before navigating
      await new Promise(resolve => setTimeout(resolve, 600));
      router.replace('/healthkit-onboarding');
    });
  }, [isSigning, hasSigned, signAnim]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Background */}
      <View style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={[L.bgDark, L.bgLeather, L.bgParchment]}
          locations={[0, 0.4, 1]}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.55)', 'transparent', 'rgba(0,0,0,0.35)']}
          locations={[0, 0.5, 1]}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: flickerAnim }]}>
          <LinearGradient
            colors={['rgba(200, 168, 78, 0.06)', 'transparent']}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="document-text" size={16} color={L.gold} />
          <Text style={styles.headerLabel}>DATA TRANSPARENCY</Text>
        </View>
        <ProgressDots current={1} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 100 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.content,
            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Emblem */}
          <View style={styles.emblem}>
            <LinearGradient
              colors={[L.goldSubtle, 'rgba(200,168,78,0.05)']}
              style={styles.emblemCircle}
            >
              <Ionicons name="shield-checkmark" size={36} color={L.gold} />
            </LinearGradient>
            <View style={styles.emblemRing} />
          </View>

          {/* Title */}
          <View style={[styles.card, { width: MAX_CARD_WIDTH }]}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.cardHeaderLabel}>DATA TRANSPARENCY LEDGER</Text>
              <View style={styles.dividerLine} />
            </View>

            <Text style={styles.headline}>Full Data Disclosure</Text>
            <Text style={styles.subheadline}>
              The following lists every data point this application requests, the official system identifier for each permission, and the precise purpose for which it is used. Please read before proceeding.
            </Text>

            <View style={styles.noticeBanner}>
              <Ionicons name="information-circle" size={14} color={L.gold} />
              <Text style={styles.noticeText}>
                You retain full control. All permissions can be revoked at any time in iOS Settings → Privacy.
              </Text>
            </View>
          </View>

          {/* Data point list */}
          <View style={{ width: MAX_CARD_WIDTH }}>
            {DATA_POINTS.map((point, index) => (
              <DataPointRow key={point.id} point={point} index={index} />
            ))}
          </View>

          {/* Privacy commitment card */}
          <View style={[styles.card, styles.privacyCard, { width: MAX_CARD_WIDTH }]}>
            <View style={styles.privacyHeaderRow}>
              <Ionicons name="lock-closed" size={16} color={L.signedGreen} />
              <Text style={styles.privacyTitle}>OUR COMMITMENT TO YOU</Text>
            </View>
            <Text style={styles.privacyText}>
              {'We collect only what is listed above. We never sell your data. All health metrics remain on-device or within your personal iCloud Health vault. Location data is used solely for map functionality and is never used for advertising targeting.'}
            </Text>
            <View style={styles.privacyRow}>
              <Ionicons name="checkmark-circle" size={13} color={L.signedGreen} />
              <Text style={styles.privacyItem}>No data sold to third parties</Text>
            </View>
            <View style={styles.privacyRow}>
              <Ionicons name="checkmark-circle" size={13} color={L.signedGreen} />
              <Text style={styles.privacyItem}>HealthKit data never leaves your device</Text>
            </View>
            <View style={styles.privacyRow}>
              <Ionicons name="checkmark-circle" size={13} color={L.signedGreen} />
              <Text style={styles.privacyItem}>Permissions revocable at any time in iOS Settings</Text>
            </View>
            <View style={styles.privacyRow}>
              <Ionicons name="checkmark-circle" size={13} color={L.signedGreen} />
              <Text style={styles.privacyItem}>ATT tracking is entirely optional</Text>
            </View>
          </View>

          {/* Spacer for fixed button */}
          <View style={{ height: 20 }} />
        </Animated.View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
        <LinearGradient
          colors={['transparent', L.bgDark, L.bgDark]}
          style={styles.bottomBarFade}
          pointerEvents="none"
        />
        <Animated.View style={{ transform: [{ scale: signAnim }], width: MAX_CARD_WIDTH }}>
          <TouchableOpacity
            style={[styles.signButton, hasSigned && styles.signButtonSigned]}
            onPress={handleAcknowledge}
            disabled={isSigning || hasSigned}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={
                hasSigned
                  ? [L.signedGreen, '#4A6B1A']
                  : [L.gold, L.goldDark]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.signButtonGradient}
            ><Ionicons
                name={hasSigned ? 'checkmark-circle' : 'pencil'}
                size={20}
                color="#fff"
              /><Text style={styles.signButtonText}>{hasSigned ? 'Ledger Acknowledged ✓' : isSigning ? 'Signing…' : 'Acknowledge and Sign'}</Text></LinearGradient>
          </TouchableOpacity>
        </Animated.View>

        <Text style={styles.bottomNote}>
          By signing you confirm you have read and understood the data disclosures above.
        </Text>
      </View>
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: L.bgDark,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    alignItems: 'center',
  },
  content: {
    width: '100%',
    alignItems: 'center',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: L.gold,
    letterSpacing: 2.5,
  },
  stepBadge: {
    backgroundColor: L.goldSubtle,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: L.goldBorder,
  },
  stepBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: L.gold,
    letterSpacing: 1.5,
  },

  // Emblem
  emblem: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    marginTop: 4,
  },
  emblemCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: L.goldBorder,
  },
  emblemRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.07)',
  },

  // Card
  card: {
    backgroundColor: L.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: L.cardBorder,
    padding: 18,
    marginBottom: 12,
    alignSelf: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 14 },
      android: { elevation: 6 },
    }),
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: L.divider,
  },
  cardHeaderLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: L.gold,
    letterSpacing: 2,
  },

  // Headlines
  headline: {
    fontSize: 22,
    fontWeight: '800',
    color: L.textPrimary,
    textAlign: 'center',
    letterSpacing: 0.2,
    marginBottom: 8,
  },
  subheadline: {
    fontSize: 13,
    color: L.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 14,
  },

  // Notice banner
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: L.goldGlow,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: L.goldBorder,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    color: L.textPrimary,
    lineHeight: 18,
  },

  // Privacy card
  privacyCard: {
    borderColor: 'rgba(107, 142, 35, 0.25)',
    backgroundColor: 'rgba(107, 142, 35, 0.06)',
  },
  privacyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  privacyTitle: {
    fontSize: 10,
    fontWeight: '900',
    color: L.signedGreen,
    letterSpacing: 2,
  },
  privacyText: {
    fontSize: 12,
    color: L.textSecondary,
    lineHeight: 18,
    marginBottom: 12,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 6,
  },
  privacyItem: {
    fontSize: 12,
    color: L.signedGreen,
    fontWeight: '500',
    flex: 1,
  },

  // Bottom bar + sign button
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  bottomBarFade: {
    position: 'absolute',
    top: -40,
    left: 0,
    right: 0,
    height: 60,
  },
  signButton: {
    borderRadius: 16,
    overflow: 'hidden',
    width: '100%',
    ...Platform.select({
      ios: { shadowColor: L.gold, shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.35, shadowRadius: 12 },
      android: { elevation: 8 },
    }),
  },
  signButtonSigned: {
    ...Platform.select({
      ios: { shadowColor: L.signedGreen, shadowOpacity: 0.4 },
    }),
  },
  signButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 17,
    paddingHorizontal: 24,
    gap: 10,
  },
  signButtonText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 0.3,
  },
  bottomNote: {
    fontSize: 10,
    color: L.textMuted,
    textAlign: 'center',
    lineHeight: 15,
    marginTop: 8,
    paddingHorizontal: 16,
  },
});
