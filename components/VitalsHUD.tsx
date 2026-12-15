/**
 * VitalsHUD — Map overlay widget for live health & permission status
 *
 * Features:
 *  - Apple Health icon with gradient (matching iOS Health app aesthetic)
 *  - "Live" status light with pulsing animation on mount (scanning)
 *  - Persistent status icons: Heart (Health) + Pin (Location)
 *  - Warning state (red slash / rusted gear) when permissions revoked
 *  - Tapping navigates to Archive Dashboard (account-settings)
 *  - Brief "scanning" animation on entry
 *  - Updates in real-time via usePermissionStatus global hook
 */

import React, { useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { usePermissionStatus } from '@/hooks/usePermissionStatus';

// ─── Design tokens ───────────────────────────────────────────────────────────
const HUD = {
  bg: 'rgba(26, 18, 8, 0.88)',
  border: 'rgba(200, 168, 78, 0.28)',
  borderActive: 'rgba(200, 168, 78, 0.45)',

  gold: '#C8A84E',
  goldDark: '#A68A3E',
  textPrimary: '#E8DCC8',
  textMuted: '#7A6B58',

  liveGreen: '#4CD964',
  liveGreenGlow: 'rgba(76, 217, 100, 0.4)',
  healthRed: '#FF2D55',
  locationBlue: '#5AC8FA',
  warningRed: '#FF3B30',
  warningOrange: '#FF9500',
} as const;

// ─── Apple Health gradient icon ───────────────────────────────────────────────
function AppleHealthIcon({ size = 28 }: { size?: number }) {
  return (
    <LinearGradient
      colors={['#4CAF50', '#FF9800', '#FF5722']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[healthIconStyles.container, { width: size, height: size, borderRadius: size * 0.22 }]}
    >
      <Ionicons name="heart" size={size * 0.54} color="#FFFFFF" />
    </LinearGradient>
  );
}

const healthIconStyles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

// ─── Status indicator ─────────────────────────────────────────────────────────
function StatusDot({
  granted,
  icon,
  iconGranted,
  iconRevoked,
  color,
  warningColor = HUD.warningRed,
}: {
  granted: boolean;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  iconGranted: React.ComponentProps<typeof Ionicons>['name'];
  iconRevoked: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  warningColor?: string;
}) {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!granted) {
      // Pulse warning when revoked
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 600, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 0.85, duration: 600, useNativeDriver: true }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [granted, pulseAnim]);

  return (
    <Animated.View
      style={[
        statusDotStyles.container,
        { transform: [{ scale: pulseAnim }] },
        { borderColor: granted ? `${color}50` : `${warningColor}50` },
        { backgroundColor: granted ? `${color}18` : `${warningColor}18` },
      ]}
    >
      <Ionicons
        name={granted ? iconGranted : iconRevoked}
        size={12}
        color={granted ? color : warningColor}
      />
    </Animated.View>
  );
}

const statusDotStyles = StyleSheet.create({
  container: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

// ─── Live indicator ────────────────────────────────────────────────────────────
function LiveIndicator({ isScanning }: { isScanning: boolean }) {
  const dotScale = useRef(new Animated.Value(1)).current;
  const dotOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(dotScale, { toValue: 1.4, duration: 700, useNativeDriver: true }),
          Animated.timing(dotOpacity, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(dotScale, { toValue: 1, duration: 700, useNativeDriver: true }),
          Animated.timing(dotOpacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [dotScale, dotOpacity]);

  return (
    <View style={liveStyles.wrapper}>
      {/* Ripple */}
      <Animated.View
        style={[
          liveStyles.ripple,
          {
            transform: [{ scale: dotScale }],
            opacity: isScanning
              ? dotOpacity.interpolate({ inputRange: [0.3, 1], outputRange: [0.6, 0] })
              : dotOpacity.interpolate({ inputRange: [0.3, 1], outputRange: [0.3, 0] }),
          },
        ]}
      />
      {/* Dot */}
      <Animated.View
        style={[
          liveStyles.dot,
          { opacity: isScanning ? 1 : dotOpacity },
        ]}
      />
    </View>
  );
}

const liveStyles = StyleSheet.create({
  wrapper: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: HUD.liveGreen,
  },
  ripple: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: HUD.liveGreen,
  },
});

// ============================================================================
// MAIN COMPONENT
// ============================================================================
interface VitalsHUDProps {
  /** Optional override style */
  style?: object;
}

export function VitalsHUD({ style }: VitalsHUDProps) {
  const { health, location, isChecking, isPending } = usePermissionStatus();

  // Entry animation
  const entryAnim = useRef(new Animated.Value(0)).current;
  const entrySlide = useRef(new Animated.Value(-12)).current;

  // Scanning state — true for first 2.5 seconds after mount
  const [isScanning, setIsScanning] = React.useState(true);

  useEffect(() => {
    // Entrance animation
    Animated.parallel([
      Animated.timing(entryAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.spring(entrySlide, { toValue: 0, tension: 60, friction: 10, useNativeDriver: true }),
    ]).start();

    // Stop scanning after 2.5 seconds
    const scanTimer = setTimeout(() => setIsScanning(false), 2500);
    return () => clearTimeout(scanTimer);
  }, [entryAnim, entrySlide]);

  const handleTap = useCallback(() => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
    router.push('/account-settings');
  }, []);

  // Determine overall health status.
  // While isPending (before first check) or isChecking, never show "issue" state —
  // the user hasn't had a chance to grant permissions yet.
  const allHealthy = health && location;
  const hasIssue = !isPending && !isChecking && (!health || !location);

  return (
    <Animated.View
      style={[
        styles.container,
        { opacity: entryAnim, transform: [{ translateY: entrySlide }] },
        style,
      ]}
    >
      <TouchableOpacity
        onPress={handleTap}
        activeOpacity={0.82}
        style={[
          styles.pill,
          hasIssue && styles.pillWarning,
        ]}
      >
        <View style={styles.healthIconWrap}>
          <AppleHealthIcon size={26} />
          {isScanning ? (
            <Animated.View style={[styles.scanOverlay, { opacity: entryAnim }]} />
          ) : null}
        </View>
        <View style={styles.centerSection}>
          <View style={styles.liveRow}>
            <LiveIndicator isScanning={isScanning} />
            <Text style={styles.liveLabel}>
              {isChecking ? 'CHECKING…' : isScanning ? 'SCANNING…' : 'LIVE'}
            </Text>
          </View>
          <Text style={styles.hudLabel} numberOfLines={1}>
            VITALS HUD
          </Text>
        </View>
        <View style={styles.statusRow}>
          <StatusDot
            granted={isPending || isChecking ? true : health}
            iconGranted="heart"
            iconRevoked="heart-dislike"
            color={HUD.healthRed}
          />
          <StatusDot
            granted={isPending || isChecking ? true : location}
            iconGranted="location"
            iconRevoked="location-outline"
            color={HUD.locationBlue}
          />
        </View>
        {hasIssue ? (
          <View style={styles.warningGlow} pointerEvents="none" />
        ) : null}
        {allHealthy && !isChecking ? (
          <View style={styles.activeGlow} pointerEvents="none" />
        ) : null}
      </TouchableOpacity>
      {hasIssue && !isChecking ? (
        <View style={styles.warningBanner}>
          <Ionicons name="warning" size={10} color={HUD.warningOrange} />
          <Text style={styles.warningBannerText}>
            {!health && !location
              ? 'Health & Location access revoked'
              : !health
              ? 'Health access revoked — tap to restore'
              : 'Location access revoked — tap to restore'
            }
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: HUD.bg,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: HUD.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
      },
      android: { elevation: 6 },
    }),
  },
  pillWarning: {
    borderColor: `${HUD.warningRed}55`,
  },
  healthIconWrap: {
    position: 'relative',
    flexShrink: 0,
  },
  scanOverlay: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderRadius: 8,
    backgroundColor: 'rgba(76, 217, 100, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(76, 217, 100, 0.3)',
  },
  centerSection: {
    flex: 1,
    minWidth: 60,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 1,
  },
  liveLabel: {
    fontSize: 8,
    fontWeight: '900',
    color: HUD.liveGreen,
    letterSpacing: 1.2,
  },
  hudLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: HUD.textMuted,
    letterSpacing: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  warningGlow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 59, 48, 0.06)',
    borderWidth: 1,
    borderColor: `${HUD.warningRed}40`,
  },
  activeGlow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    backgroundColor: 'rgba(200, 168, 78, 0.04)',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 149, 0, 0.1)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 149, 0, 0.25)',
    maxWidth: 240,
  },
  warningBannerText: {
    fontSize: 9,
    color: HUD.warningOrange,
    fontWeight: '600',
    flex: 1,
  },
});
