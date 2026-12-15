/**
 * Tracking Bar — Premium Journal-Style Stats Panel
 *
 * Elegant, glassmorphic tracking panel that displays Steps, Distance (km),
 * and XP Level in a balanced three-column layout. Designed to be an integral
 * part of the premium Navigation HUD with charcoal typography, subtle gold
 * accents, and a high-end glassmorphism/parchment background.
 *
 * Resilient rendering:
 * - Shows with sensible defaults even when profile hasn't loaded
 * - Does not depend on auth state for basic metrics display
 * - Graceful loading state for XP/Level when profile is loading
 */

import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getLevelTitle } from '@/types/progression';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { Colors } from '@/constants/theme';
import { SyncPulseDot } from '@/components/SyncPulseDot';
import { useSync } from '@/contexts/SyncContext';

interface UnifiedTacticalCommandPanelProps {
  steps: number;
  isStepsAvailable: boolean;
  batteryLevel: number;
  isBatteryAvailable: boolean;
  distance?: number;
  isTracking?: boolean;
  isMoving?: boolean;
  cloudLevel?: number;
  cloudXPProgress?: number;
  isSyncing?: boolean;
  /** When true, step data is sourced from Apple HealthKit — shows source label */
  healthAuthorized?: boolean;
}

// ============================================================================
// Premium Journal Color Palette — Charcoal & Gold Aesthetic
// ============================================================================
const GOLD_ACCENT = '#C8A84E';
const GOLD_LIGHT = '#E2C97E';
const GOLD_WARM = '#D4A547';
const CHARCOAL_PRIMARY = '#2A2A2C';
const CHARCOAL_SECONDARY = '#6B6B70';
const PARCHMENT_BG = 'rgba(250, 248, 240, 0.88)';
const PARCHMENT_BORDER = 'rgba(200, 168, 78, 0.18)';
const DIVIDER_COLOR = 'rgba(200, 168, 78, 0.12)';
const XP_BAR_BG = 'rgba(200, 168, 78, 0.10)';
const ICON_BG_GREEN = 'rgba(46, 125, 50, 0.06)';
const ICON_BG_GOLD = 'rgba(200, 168, 78, 0.08)';

export default function UnifiedTacticalCommandPanel({
  steps,
  isStepsAvailable,
  distance,
  isTracking = false,
  cloudLevel,
  cloudXPProgress,
  isSyncing = false,
  healthAuthorized = false,
}: UnifiedTacticalCommandPanelProps) {
  const insets = useSafeAreaInsets();
  const { currentLevel: localLevel, xpProgress: localXPProgress, loading: profileLoading } = usePlayerProgression();
  const syncState = useSync();

  // Prefer cloud stats when available for resilient display
  const currentLevel = cloudLevel ?? localLevel;
  const xpProgress = cloudXPProgress ?? localXPProgress;

  const xpBarAnim = useRef(new Animated.Value(0)).current;
  const fadeInAnim = useRef(new Animated.Value(0)).current;
  const stepsDisplayAnim = useRef(new Animated.Value(0)).current;
  const distanceDisplayAnim = useRef(new Animated.Value(0)).current;
  const levelDisplayAnim = useRef(new Animated.Value(0)).current;
  const trackingPulse = useRef(new Animated.Value(0.4)).current;

  // Smooth fade-in on mount
  useEffect(() => {
    Animated.timing(fadeInAnim, {
      toValue: 1,
      duration: 700,
      useNativeDriver: true,
    }).start();
  }, [fadeInAnim]);

  // Staggered entry animation for the three columns
  useEffect(() => {
    Animated.stagger(100, [
      Animated.spring(stepsDisplayAnim, {
        toValue: 1,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.spring(distanceDisplayAnim, {
        toValue: 1,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.spring(levelDisplayAnim, {
        toValue: 1,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  }, [stepsDisplayAnim, distanceDisplayAnim, levelDisplayAnim]);

  // Animate XP bar smoothly when progress changes
  useEffect(() => {
    Animated.timing(xpBarAnim, {
      toValue: xpProgress,
      duration: 1000,
      useNativeDriver: false,
    }).start();
  }, [xpProgress, xpBarAnim]);

  // Subtle tracking pulse — elegant breathing effect
  useEffect(() => {
    if (isTracking) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(trackingPulse, {
            toValue: 1,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.timing(trackingPulse, {
            toValue: 0.4,
            duration: 2000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    } else {
      trackingPulse.setValue(0);
    }
  }, [isTracking, trackingPulse]);

  // ========================================================================
  // RESILIENT RENDERING: Show bar with defaults even if profile hasn't loaded
  // ========================================================================
  const displayLevel = profileLoading ? 1 : currentLevel;
  const displayXpProgress = profileLoading ? 0 : xpProgress;
  const levelTitle = getLevelTitle(displayLevel);
  const calculatedDistance = distance || (steps * 0.000762);

  // Build column animated transforms
  const stepsTranslateY = stepsDisplayAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });
  const distanceTranslateY = distanceDisplayAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });
  const levelTranslateY = levelDisplayAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          top: insets.top + 4,
          opacity: fadeInAnim,
        },
      ]}
      pointerEvents="none"
    >
      <BlurView intensity={85} tint="light" style={styles.blur}>
        <View style={styles.innerContainer}>
          {/* Three-column metrics layout */}
          <View style={styles.metricsRow}>

            {/* Column 1: Steps */}
            <Animated.View
              style={[
                styles.metricColumn,
                {
                  opacity: stepsDisplayAnim,
                  transform: [{ translateY: stepsTranslateY }],
                },
              ]}
            >
              <View style={styles.metricIconRow}>
                <View style={[styles.iconCircle, { backgroundColor: ICON_BG_GREEN }]}>
                  <Ionicons name="footsteps" size={13} color={Colors.primary} />
                </View>
                <Text style={styles.metricLabel}>Steps</Text>
              </View>
              <Text style={styles.metricValue}>
                {isStepsAvailable ? formatSteps(steps) : '—'}
              </Text>
              {(healthAuthorized && Platform.OS === 'ios') ? (
                <View style={styles.healthKitSourceRow}>
                  <Ionicons name="heart-circle" size={9} color="#FF2D55" />
                  <Text style={styles.healthKitSourceLabel}>HealthKit</Text>
                </View>
              ) : null}
            </Animated.View>

            {/* Divider */}
            <View style={styles.divider} />

            {/* Column 2: Distance */}
            <Animated.View
              style={[
                styles.metricColumn,
                {
                  opacity: distanceDisplayAnim,
                  transform: [{ translateY: distanceTranslateY }],
                },
              ]}
            >
              <View style={styles.metricIconRow}>
                <View style={[styles.iconCircle, { backgroundColor: ICON_BG_GOLD }]}>
                  <Ionicons name="navigate-outline" size={13} color={GOLD_WARM} />
                </View>
                <Text style={styles.metricLabel}>Distance</Text>
              </View>
              <View style={styles.distanceRow}>
                <Text style={styles.metricValue}>
                  {isStepsAvailable ? calculatedDistance.toFixed(1) : '—'}
                </Text>
                {isStepsAvailable ? (
                  <Text style={styles.unitText}>km</Text>
                ) : null}
              </View>
            </Animated.View>

            {/* Divider */}
            <View style={styles.divider} />

            {/* Column 3: XP Level */}
            <Animated.View
              style={[
                styles.metricColumn,
                {
                  opacity: levelDisplayAnim,
                  transform: [{ translateY: levelTranslateY }],
                },
              ]}
            >
              <View style={styles.metricIconRow}>
                <View style={[styles.iconCircle, { backgroundColor: ICON_BG_GOLD }]}>
                  <Ionicons name="star" size={13} color={GOLD_WARM} />
                </View>
                <Text style={styles.metricLabel}>Level</Text>
              </View>
              <View style={styles.levelRow}>
                <Text style={[styles.metricValue, styles.levelValue]}>
                  {profileLoading ? '—' : displayLevel}
                </Text>
                {/* Cloud sync indicator — gold pulsing dot */}
                <SyncPulseDot
                  active={isSyncing || isTracking || syncState.isSyncing}
                  status={syncState.isOnline ? (syncState.isSyncing ? 'syncing' : syncState.status) : 'offline'}
                  isSuccessFlash={syncState.isSuccessFlash}
                  size={6}
                  color={GOLD_WARM}
                />
                {/* Subtle tracking indicator */}
                {(isTracking && !isSyncing) ? (
                  <Animated.View
                    style={[
                      styles.trackingDot,
                      { opacity: trackingPulse },
                    ]}
                  />
                ) : null}
              </View>
            </Animated.View>
          </View>

          {/* XP Progress Bar */}
          <View style={styles.xpSection}>
            <View style={styles.xpBarBackground}>
              <Animated.View
                style={[
                  styles.xpBarFill,
                  {
                    width: xpBarAnim.interpolate({
                      inputRange: [0, 100],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              >
                <LinearGradient
                  colors={[GOLD_ACCENT, GOLD_LIGHT]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.xpGradient}
                />
              </Animated.View>
            </View>
            <View style={styles.xpInfoRow}>
              <Text style={styles.xpLevelTitle} numberOfLines={1}>
                {profileLoading
                  ? 'Loading...'
                  : levelTitle.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}]\s*/u, '')}
              </Text>
              <Text style={styles.xpProgressText}>
                {profileLoading ? '—' : `${Math.round(displayXpProgress)}%`}
              </Text>
            </View>
          </View>
        </View>
      </BlurView>
    </Animated.View>
  );
}

// Helper function to format step counts
function formatSteps(num: number): string {
  if (num >= 100000) return `${(num / 1000).toFixed(0)}k`;
  if (num >= 10000) return `${(num / 1000).toFixed(1)}k`;
  return num.toLocaleString();
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 2000,
    borderRadius: 18,
    overflow: 'hidden',
    // Premium shadow — subtle but layered
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 8,
  },
  blur: {
    flex: 1,
    borderRadius: 18,
    overflow: 'hidden',
  },
  innerContainer: {
    backgroundColor: PARCHMENT_BG,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PARCHMENT_BORDER,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metricColumn: {
    flex: 1,
    alignItems: 'center',
  },
  metricIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  iconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: CHARCOAL_SECONDARY,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
  metricValue: {
    fontSize: 21,
    fontWeight: '700',
    color: CHARCOAL_PRIMARY,
    letterSpacing: -0.5,
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
  levelValue: {
    color: GOLD_ACCENT,
  },
  unitText: {
    fontSize: 12,
    fontWeight: '600',
    color: CHARCOAL_SECONDARY,
    marginLeft: 2,
    marginTop: 4,
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
  distanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trackingDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.primary,
    marginTop: 2,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: DIVIDER_COLOR,
    marginHorizontal: 2,
  },
  xpSection: {
    marginTop: 10,
  },
  xpBarBackground: {
    height: 3,
    backgroundColor: XP_BAR_BG,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  xpBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  xpGradient: {
    flex: 1,
    borderRadius: 1.5,
  },
  xpInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 5,
    paddingHorizontal: 2,
  },
  xpLevelTitle: {
    fontSize: 10,
    fontWeight: '600',
    color: CHARCOAL_SECONDARY,
    letterSpacing: 0.3,
    flex: 1,
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
  xpProgressText: {
    fontSize: 10,
    fontWeight: '700',
    color: GOLD_ACCENT,
    letterSpacing: 0.2,
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
  // HealthKit source attribution label shown below step count
  healthKitSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  healthKitSourceLabel: {
    fontSize: 8,
    fontWeight: '600',
    color: '#FF2D55',
    letterSpacing: 0.4,
    fontStyle: 'italic',
    ...Platform.select({
      ios: { fontFamily: 'System' },
      android: {},
    }),
  },
});
