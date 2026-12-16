/**
 * Location Permission Overlay - Premium Journal Aesthetic
 *
 * A sophisticated, high-end overlay that appears when location permissions
 * are denied or restricted. Uses the Journal design language with parchment
 * backgrounds, charcoal typography, and gold accents.
 *
 * This is NOT a standard system alert — it's a premium branded experience
 * that formally explains why location is the "ink" for the journal.
 */

import React, { useRef, useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Application from 'expo-application';
import * as Haptics from 'expo-haptics';

// ============================================================================
// DESIGN TOKENS — Journal Aesthetic (matches PermissionGateway)
// ============================================================================

const Journal = {
  // Backgrounds
  bg: '#F9F6F1',
  bgSubtle: '#F3EFE8',
  cardBg: 'rgba(255, 255, 255, 0.88)',
  cardBorder: 'rgba(212, 165, 71, 0.20)',
  overlayBg: 'rgba(249, 246, 241, 0.97)',

  // Typography
  charcoal: '#2C2C2E',
  charcoalLight: '#3A3A3C',
  slate: '#8E8E93',
  slateLight: '#AEAEB2',

  // Accents
  gold: '#D4A547',
  goldLight: '#E8C878',
  goldDark: '#B8893A',
  goldSubtle: 'rgba(212, 165, 71, 0.10)',
  goldBorder: 'rgba(212, 165, 71, 0.25)',
  goldGlow: 'rgba(212, 165, 71, 0.35)',

  // Status
  warning: '#FF9F0A',
  warningSubtle: 'rgba(255, 159, 10, 0.10)',

  // Misc
  shadow: 'rgba(45, 35, 20, 0.10)',
  divider: 'rgba(212, 165, 71, 0.12)',
} as const;

// ============================================================================
// TYPES
// ============================================================================

interface LocationPermissionOverlayProps {
  visible: boolean;
  onPermissionGranted: () => void;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const LocationPermissionOverlay: React.FC<LocationPermissionOverlayProps> = ({
  visible,
  onPermissionGranted,
}) => {
  const insets = useSafeAreaInsets();

  // ── Animation Values ────────────────────────────────────────────────
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const contentSlide = useRef(new Animated.Value(60)).current;
  const contentScale = useRef(new Animated.Value(0.92)).current;
  const iconFloat = useRef(new Animated.Value(0)).current;
  const buttonPulse = useRef(new Animated.Value(1)).current;
  const inkDropAnim = useRef(new Animated.Value(0)).current;

  // Decorative ambient circles
  const bgCircle1 = useRef(new Animated.Value(0)).current;
  const bgCircle2 = useRef(new Animated.Value(0)).current;

  // State
  const [isRetrying, setIsRetrying] = useState(false);

  // ── Entrance Animation ──────────────────────────────────────────────
  useEffect(() => {
    if (visible) {
      // Reset
      overlayOpacity.setValue(0);
      contentSlide.setValue(60);
      contentScale.setValue(0.92);
      inkDropAnim.setValue(0);

      // Staggered entrance
      Animated.sequence([
        // First: overlay fades in
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        // Then: content slides up and scales in
        Animated.parallel([
          Animated.spring(contentSlide, {
            toValue: 0,
            tension: 50,
            friction: 10,
            useNativeDriver: true,
          }),
          Animated.spring(contentScale, {
            toValue: 1,
            tension: 50,
            friction: 10,
            useNativeDriver: true,
          }),
        ]),
      ]).start();

      // Ink drop animation (the decorative drip effect)
      Animated.loop(
        Animated.sequence([
          Animated.timing(inkDropAnim, {
            toValue: 1,
            duration: 3000,
            useNativeDriver: true,
          }),
          Animated.timing(inkDropAnim, {
            toValue: 0,
            duration: 3000,
            useNativeDriver: true,
          }),
        ]),
      ).start();
    } else {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, overlayOpacity, contentSlide, contentScale, inkDropAnim]);

  // ── Looping Ambient Animations ──────────────────────────────────────
  useEffect(() => {
    if (!visible) return;

    // Floating icon
    const iconLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(iconFloat, {
          toValue: 1,
          duration: 2800,
          useNativeDriver: true,
        }),
        Animated.timing(iconFloat, {
          toValue: 0,
          duration: 2800,
          useNativeDriver: true,
        }),
      ]),
    );
    iconLoop.start();

    // Button pulse
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(buttonPulse, {
          toValue: 1.02,
          duration: 2000,
          useNativeDriver: true,
        }),
        Animated.timing(buttonPulse, {
          toValue: 1,
          duration: 2000,
          useNativeDriver: true,
        }),
      ]),
    );
    pulseLoop.start();

    // Background circles
    const bg1Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bgCircle1, { toValue: 1, duration: 7000, useNativeDriver: true }),
        Animated.timing(bgCircle1, { toValue: 0, duration: 7000, useNativeDriver: true }),
      ]),
    );
    bg1Loop.start();

    const bg2Loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bgCircle2, { toValue: 1, duration: 9000, useNativeDriver: true }),
        Animated.timing(bgCircle2, { toValue: 0, duration: 9000, useNativeDriver: true }),
      ]),
    );
    bg2Loop.start();

    return () => {
      iconLoop.stop();
      pulseLoop.stop();
      bg1Loop.stop();
      bg2Loop.stop();
    };
  }, [visible, iconFloat, buttonPulse, bgCircle1, bgCircle2]);

  // ── Handlers ────────────────────────────────────────────────────────

  const triggerHaptic = useCallback(() => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // Haptics not available
    }
  }, []);

  // ── AppState Listener: Check permissions when returning from Settings ──
  useEffect(() => {
    if (!visible) return;

    const handleAppStateChange = async (nextAppState: string) => {
      if (nextAppState === 'active') {
        // User returned to app — check if they enabled location in Settings.
        // Accept 'whenInUse' and 'always' — iOS can return these raw strings
        // instead of the normalised 'granted' value.
        try {
          const result = await Location.getForegroundPermissionsAsync();
          const locStatus = result.status as string;
          const isGranted =
            locStatus === 'granted' ||
            locStatus === 'whenInUse' ||
            locStatus === 'always';
          if (isGranted) {
            console.log('✅ Location permission re-granted after settings visit (status:', locStatus, ')');
            triggerHaptic();
            onPermissionGranted();
          }
        } catch (error) {
          console.warn('Permission recheck failed:', error);
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [visible, onPermissionGranted, triggerHaptic]);

  const handleOpenSettings = useCallback(async () => {
    triggerHaptic();
    try {
      if (Platform.OS === 'ios') {
        await Linking.openURL('app-settings:');
      } else if (Platform.OS === 'android') {
        await IntentLauncher.startActivityAsync(
          IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
          { data: `package:${Application.applicationId}` },
        );
      }
    } catch (error) {
      console.warn('Could not open device settings:', error);
      try {
        await Linking.openURL('app-settings:');
      } catch {
        // Nothing more we can do
      }
    }
  }, [triggerHaptic]);

  const handleRetryPermission = useCallback(async () => {
    triggerHaptic();
    setIsRetrying(true);

    try {
      const result = await Location.requestForegroundPermissionsAsync();
      const locStatus = result.status as string;
      const isGranted =
        locStatus === 'granted' ||
        locStatus === 'whenInUse' ||
        locStatus === 'always';

      if (isGranted) {
        console.log('✅ Location permission granted on retry (status:', locStatus, ')');
        onPermissionGranted();
      } else if (!result.canAskAgain) {
        // System won't show the dialog — guide to Settings
        console.log('⚠️ Location permission denied permanently — guiding to Settings');
      }
    } catch (error) {
      console.error('Permission retry failed:', error);
    } finally {
      setIsRetrying(false);
    }
  }, [triggerHaptic, onPermissionGranted]);

  // ── Early Return ────────────────────────────────────────────────────
  if (!visible) return null;

  // ── Render ──────────────────────────────────────────────────────────
  return (
    <Animated.View
      style={[
        styles.overlay,
        { opacity: overlayOpacity },
      ]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {/* Parchment Background */}
      <View style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Journal.overlayBg }]} />

        {/* Decorative gold circles */}
        <Animated.View
          style={[
            styles.bgCircle,
            styles.bgCircle1,
            {
              opacity: bgCircle1.interpolate({
                inputRange: [0, 1],
                outputRange: [0.04, 0.09],
              }),
              transform: [{
                translateY: bgCircle1.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -12],
                }),
              }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.bgCircle,
            styles.bgCircle2,
            {
              opacity: bgCircle2.interpolate({
                inputRange: [0, 1],
                outputRange: [0.03, 0.07],
              }),
              transform: [{
                translateX: bgCircle2.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 10],
                }),
              }],
            },
          ]}
        />

        {/* Subtle top gradient */}
        <LinearGradient
          colors={['rgba(212, 165, 71, 0.08)', 'transparent']}
          style={styles.topGradient}
        />

        {/* Bottom gradient accent */}
        <LinearGradient
          colors={['transparent', 'rgba(212, 165, 71, 0.04)']}
          style={styles.bottomGradient}
        />
      </View>

      {/* Main Content */}
      <Animated.View
        style={[
          styles.content,
          {
            paddingTop: insets.top + 60,
            paddingBottom: insets.bottom + 40,
            transform: [
              { translateY: contentSlide },
              { scale: contentScale },
            ],
          },
        ]}
      >
        {/* Floating Compass Icon */}
        <Animated.View
          style={[
            styles.iconContainer,
            {
              transform: [{
                translateY: iconFloat.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -10],
                }),
              }],
            },
          ]}
        >
          <LinearGradient
            colors={[Journal.gold, Journal.goldDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconGradient}
          >
            <Ionicons name="compass" size={52} color="#fff" />
          </LinearGradient>

          {/* Animated ink-drip ring */}
          <Animated.View
            style={[
              styles.inkRing,
              {
                opacity: inkDropAnim.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [0.3, 0.08, 0.3],
                }),
                transform: [{
                  scale: inkDropAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.15],
                  }),
                }],
              },
            ]}
          />

          {/* Soft glow */}
          <View style={styles.iconGlow} />
        </Animated.View>

        {/* Title */}
        <Text style={styles.title}>Location Is Your Ink</Text>
        <Text style={styles.subtitle}>
          Your journal cannot write without it
        </Text>

        {/* Glassmorphism Card */}
        <View style={styles.card}>
          <BlurView intensity={40} tint="light" style={styles.cardBlur}>
            <View style={styles.cardInner}>
              {/* Warning Badge */}
              <View style={styles.warningBadge}>
                <View style={styles.warningDot} />
                <Text style={styles.warningText}>Location Access Required</Text>
              </View>

              {/* Description */}
              <Text style={styles.description}>
                Location is the ink that brings your journal to life. Without it,
                your chronicle remains an empty page — unable to trace paths, render
                maps, or guide you through quests.
              </Text>

              {/* Feature Requirements */}
              <View style={styles.featureList}>
                {[
                  {
                    icon: 'navigate-circle-outline' as const,
                    title: 'Real-Time Tracking',
                    desc: 'Map your journey as you walk',
                  },
                  {
                    icon: 'map-outline' as const,
                    title: 'Map Rendering',
                    desc: 'Visualize routes and destinations',
                  },
                  {
                    icon: 'trophy-outline' as const,
                    title: 'Quest Progression',
                    desc: 'Complete missions and earn rewards',
                  },
                ].map((feature, i) => (
                  <View
                    key={i}
                    style={[styles.featureRow, i > 0 && styles.featureRowBorder]}
                  >
                    <View style={styles.featureIconCircle}>
                      <Ionicons name={feature.icon} size={20} color={Journal.gold} />
                    </View>
                    <View style={styles.featureContent}>
                      <Text style={styles.featureTitle}>{feature.title}</Text>
                      <Text style={styles.featureDesc}>{feature.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </BlurView>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonArea}>
          {/* Primary: Open Settings */}
          <Animated.View style={{ transform: [{ scale: buttonPulse }] }}>
            <TouchableOpacity
              style={styles.goldButton}
              onPress={handleOpenSettings}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={[Journal.gold, Journal.goldDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.goldButtonGradient}
              >
                <Ionicons name="settings-outline" size={20} color="#fff" />
                <Text style={styles.goldButtonText}>Open Settings</Text>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>

          {/* Secondary: Try Again */}
          <TouchableOpacity
            style={[styles.outlineButton, isRetrying && styles.outlineButtonDisabled]}
            onPress={handleRetryPermission}
            activeOpacity={0.7}
            disabled={isRetrying}
          >
            <Ionicons
              name="refresh-outline"
              size={18}
              color={isRetrying ? Journal.slateLight : Journal.gold}
            />
            <Text
              style={[
                styles.outlineButtonText,
                isRetrying && styles.outlineButtonTextDisabled,
              ]}
            >
              {isRetrying ? 'Checking…' : 'Try Again'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Privacy Note */}
        <View style={styles.privacyNote}>
          <Ionicons name="shield-checkmark-outline" size={14} color={Journal.gold} />
          <Text style={styles.privacyText}>
            Your location is used to find places and routes near you. Never sold.
          </Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 999,
  },

  // ── Background ──────────────────────────────────────────────────────
  bgCircle: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: Journal.gold,
  },
  bgCircle1: {
    width: 300,
    height: 300,
    top: -100,
    right: -80,
  },
  bgCircle2: {
    width: 220,
    height: 220,
    bottom: 100,
    left: -80,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 200,
  },

  // ── Content ─────────────────────────────────────────────────────────
  content: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // ── Icon ────────────────────────────────────────────────────────────
  iconContainer: {
    marginBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGradient: {
    width: 108,
    height: 108,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  inkRing: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    borderColor: Journal.gold,
    zIndex: 1,
  },
  iconGlow: {
    position: 'absolute',
    width: 108,
    height: 108,
    borderRadius: 32,
    opacity: 0.3,
    zIndex: 0,
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 28,
      },
      android: {
        elevation: 14,
        backgroundColor: Journal.goldSubtle,
      },
    }),
  },

  // ── Typography ──────────────────────────────────────────────────────
  title: {
    fontSize: 30,
    fontWeight: '700',
    color: Journal.charcoal,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 16,
    color: Journal.slate,
    textAlign: 'center',
    marginBottom: 28,
    lineHeight: 22,
    fontStyle: 'italic',
  },

  // ── Card ────────────────────────────────────────────────────────────
  card: {
    width: '100%',
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Journal.cardBorder,
    ...Platform.select({
      ios: {
        shadowColor: Journal.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 1,
        shadowRadius: 28,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  cardBlur: {
    overflow: 'hidden',
    borderRadius: 22,
  },
  cardInner: {
    padding: 24,
    backgroundColor: Journal.cardBg,
  },

  // ── Warning Badge ───────────────────────────────────────────────────
  warningBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: Journal.warningSubtle,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    gap: 8,
    marginBottom: 18,
  },
  warningDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Journal.warning,
  },
  warningText: {
    fontSize: 13,
    fontWeight: '700',
    color: Journal.warning,
    letterSpacing: 0.3,
  },

  // ── Description ─────────────────────────────────────────────────────
  description: {
    fontSize: 15,
    color: Journal.charcoalLight,
    lineHeight: 24,
    marginBottom: 22,
  },

  // ── Feature List ────────────────────────────────────────────────────
  featureList: {
    gap: 0,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  featureRowBorder: {
    borderTopWidth: 1,
    borderTopColor: Journal.divider,
  },
  featureIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Journal.goldSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  featureContent: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Journal.charcoal,
    marginBottom: 2,
  },
  featureDesc: {
    fontSize: 13,
    color: Journal.slate,
    lineHeight: 18,
  },

  // ── Buttons ─────────────────────────────────────────────────────────
  buttonArea: {
    width: '100%',
    marginTop: 28,
    gap: 14,
    alignItems: 'center',
  },
  goldButton: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  goldButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 28,
    gap: 10,
  },
  goldButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: 0.3,
  },
  outlineButton: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: Journal.goldBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    gap: 8,
  },
  outlineButtonDisabled: {
    opacity: 0.5,
  },
  outlineButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: Journal.gold,
  },
  outlineButtonTextDisabled: {
    color: Journal.slateLight,
  },

  // ── Privacy Note ────────────────────────────────────────────────────
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 24,
    paddingHorizontal: 8,
    gap: 8,
  },
  privacyText: {
    flex: 1,
    fontSize: 13,
    color: Journal.slateLight,
    lineHeight: 18,
  },
});
