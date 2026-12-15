/**
 * Recon Summary Overlay
 * Activity Summary - Shows XP earned from steps taken while app was closed
 * Dark tactical journal-style aesthetic with multi-stage reveal animation
 *
 * Displays: Steps, Distance, Time Away, Calories, XP Earned, Level Progress
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Spacing, BorderRadius, FontSizes } from '@/constants/theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Tactical color palette
const COLORS = {
  // Backgrounds
  overlayBg: 'rgba(0, 0, 0, 0.75)',
  cardBg: '#0F1923',
  cardBgLight: '#162029',
  cardBorder: 'rgba(255, 215, 0, 0.12)',
  statCardBg: 'rgba(255, 255, 255, 0.04)',
  statCardBorder: 'rgba(255, 255, 255, 0.06)',

  // Accent colors
  gold: '#FFD700',
  goldDim: 'rgba(255, 215, 0, 0.7)',
  goldGlow: 'rgba(255, 215, 0, 0.15)',
  goldSubtle: 'rgba(255, 215, 0, 0.08)',

  // Text
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.6)',
  textTertiary: 'rgba(255, 255, 255, 0.35)',

  // Status
  green: '#00E676',
  greenDim: 'rgba(0, 230, 118, 0.2)',
  cyan: '#00D4FF',
  cyanDim: 'rgba(0, 212, 255, 0.15)',

  // XP bar
  xpBarBg: 'rgba(255, 215, 0, 0.1)',
  xpBarFill: '#FFD700',
  xpBarGlow: 'rgba(255, 215, 0, 0.4)',

  // Button
  buttonGradientStart: '#FFD700',
  buttonGradientEnd: '#F5A623',
  buttonText: '#0F1923',
};

interface ReconSummaryOverlayProps {
  visible: boolean;
  stepsWhileAway: number;
  distanceWhileAway?: number; // km
  caloriesWhileAway?: number;
  xpEarned: number;
  timeAway: number; // in milliseconds
  onComplete: () => void;
  didLevelUp?: boolean;
  oldLevel?: number;
  newLevel?: number;
}

export default function ReconSummaryOverlay({
  visible,
  stepsWhileAway,
  distanceWhileAway = 0,
  caloriesWhileAway = 0,
  xpEarned,
  timeAway,
  onComplete,
  didLevelUp = false,
  oldLevel = 1,
  newLevel = 1,
}: ReconSummaryOverlayProps) {
  const [stage, setStage] = useState<'scanning' | 'reveal' | 'complete'>('scanning');

  // Calculate distance from steps if not provided
  const distance = distanceWhileAway > 0
    ? distanceWhileAway
    : (stepsWhileAway * 0.762) / 1000;

  // Calculate calories from steps if not provided
  const calories = caloriesWhileAway > 0
    ? caloriesWhileAway
    : Math.round(stepsWhileAway * 0.04);

  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.92)).current;
  const scanPulse = useRef(new Animated.Value(0.85)).current;
  const scanOpacity = useRef(new Animated.Value(1)).current;
  const dataReveal = useRef(new Animated.Value(0)).current;
  const stat1Anim = useRef(new Animated.Value(0)).current;
  const stat2Anim = useRef(new Animated.Value(0)).current;
  const stat3Anim = useRef(new Animated.Value(0)).current;
  const stat4Anim = useRef(new Animated.Value(0)).current;
  const xpReveal = useRef(new Animated.Value(0)).current;
  const xpBarProgress = useRef(new Animated.Value(0)).current;
  const levelUpScale = useRef(new Animated.Value(0)).current;
  const buttonReveal = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      // Reset all animations
      setStage('scanning');
      fadeAnim.setValue(0);
      cardScale.setValue(0.92);
      scanPulse.setValue(0.85);
      scanOpacity.setValue(1);
      dataReveal.setValue(0);
      stat1Anim.setValue(0);
      stat2Anim.setValue(0);
      stat3Anim.setValue(0);
      stat4Anim.setValue(0);
      xpReveal.setValue(0);
      xpBarProgress.setValue(0);
      levelUpScale.setValue(0);
      buttonReveal.setValue(0);
      glowPulse.setValue(0);
      return;
    }

    // ===== PHASE 1: Entry + Scanning (0-1.4s) =====
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.spring(cardScale, {
        toValue: 1,
        tension: 50,
        friction: 12,
        useNativeDriver: true,
      }),
    ]).start();

    // Scanning pulse
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanPulse, {
          toValue: 1.08,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(scanPulse, {
          toValue: 0.85,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    // Gold glow pulse (continuous)
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: true,
        }),
        Animated.timing(glowPulse, {
          toValue: 0,
          duration: 1500,
          useNativeDriver: true,
        }),
      ])
    );
    glowLoop.start();

    // ===== PHASE 2: Data Reveal (1.4s) =====
    const revealTimeout = setTimeout(() => {
      setStage('reveal');
      pulseLoop.stop();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      // Fade out scanning indicator
      Animated.timing(scanOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start();

      // Reveal data container
      Animated.timing(dataReveal, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();

      // Staggered stat card reveals
      const stagger = 120;
      Animated.stagger(stagger, [
        Animated.spring(stat1Anim, { toValue: 1, tension: 60, friction: 10, useNativeDriver: true }),
        Animated.spring(stat2Anim, { toValue: 1, tension: 60, friction: 10, useNativeDriver: true }),
        Animated.spring(stat3Anim, { toValue: 1, tension: 60, friction: 10, useNativeDriver: true }),
        Animated.spring(stat4Anim, { toValue: 1, tension: 60, friction: 10, useNativeDriver: true }),
      ]).start();

      // XP section reveal (after stats)
      setTimeout(() => {
        Animated.spring(xpReveal, {
          toValue: 1,
          tension: 50,
          friction: 10,
          useNativeDriver: true,
        }).start();

        // XP bar fill animation
        Animated.timing(xpBarProgress, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: false,
        }).start(() => {
          // Level up badge (if applicable)
          if (didLevelUp) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            Animated.spring(levelUpScale, {
              toValue: 1,
              tension: 65,
              friction: 8,
              useNativeDriver: true,
            }).start();
          }
        });
      }, stagger * 4 + 200);

      // Button reveal
      setTimeout(() => {
        setStage('complete');
        Animated.spring(buttonReveal, {
          toValue: 1,
          tension: 50,
          friction: 10,
          useNativeDriver: true,
        }).start();
      }, stagger * 4 + 1600);
    }, 1400);

    return () => {
      clearTimeout(revealTimeout);
      pulseLoop.stop();
      glowLoop.stop();
    };
  }, [visible, didLevelUp, fadeAnim, cardScale, scanPulse, scanOpacity, dataReveal,
      stat1Anim, stat2Anim, stat3Anim, stat4Anim, xpReveal, xpBarProgress,
      levelUpScale, buttonReveal, glowPulse]);

  // === Helper formatters ===
  const formatTime = (ms: number): string => {
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ${hours % 24}h`;
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m`;
    return '<1m';
  };

  const formatDistance = (km: number): string => {
    if (km < 0.01) return '0';
    if (km < 1) return `${(km * 1000).toFixed(0)}m`;
    return km.toFixed(1);
  };

  const formatDistanceUnit = (km: number): string => {
    if (km < 1) return 'm';
    return 'km';
  };

  const formatNumber = (n: number): string => {
    if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
    return n.toLocaleString();
  };

  // === Dismiss handler ===
  const handleDismiss = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(cardScale, {
        toValue: 0.9,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onComplete();
    });
  };

  if (!visible) return null;

  // Stat card animation factory
  const getStatStyle = (anim: Animated.Value) => ({
    opacity: anim,
    transform: [
      {
        translateY: anim.interpolate({
          inputRange: [0, 1],
          outputRange: [16, 0],
        }),
      },
      {
        scale: anim.interpolate({
          inputRange: [0, 1],
          outputRange: [0.9, 1],
        }),
      },
    ],
  });

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent>
      <Animated.View style={[styles.overlay, { opacity: fadeAnim }]}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill}>
          <View style={styles.container}>
            <Animated.View
              style={[
                styles.cardWrapper,
                { transform: [{ scale: cardScale }] },
              ]}
            >
              {/* Card background with subtle border glow */}
              <View style={styles.card}>
                <LinearGradient
                  colors={[COLORS.cardBg, COLORS.cardBgLight, COLORS.cardBg]}
                  locations={[0, 0.5, 1]}
                  style={styles.cardGradient}
                >
                  {/* Top accent line */}
                  <Animated.View
                    style={[
                      styles.topAccent,
                      {
                        opacity: glowPulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.4, 0.8],
                        }),
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={['transparent', COLORS.gold, 'transparent']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.topAccentGradient}
                    />
                  </Animated.View>

                  {/* === HEADER === */}
                  <View style={styles.header}>
                    <Animated.View
                      style={[
                        styles.iconContainer,
                        {
                          transform: [
                            { scale: stage === 'scanning' ? scanPulse : 1 },
                          ],
                        },
                      ]}
                    >
                      <LinearGradient
                        colors={[COLORS.goldGlow, COLORS.goldSubtle]}
                        style={styles.iconGradient}
                      >
                        <Ionicons
                          name={stage === 'scanning' ? 'radio-outline' : 'sparkles'}
                          size={30}
                          color={COLORS.gold}
                        />
                      </LinearGradient>
                    </Animated.View>

                    <Text style={styles.title}>
                      {stage === 'scanning' ? 'SCANNING ACTIVITY' : 'ACTIVITY SUMMARY'}
                    </Text>
                    <Text style={styles.subtitle}>
                      {stage === 'scanning' ? 'Processing field data...' : 'While you were away'}
                    </Text>
                  </View>

                  {/* === SCANNING INDICATOR === */}
                  {stage === 'scanning' ? (
                    <Animated.View style={[styles.scanningBar, { opacity: scanOpacity }]}>
                      <View style={styles.scanDots}>
                        {[0, 1, 2].map((i) => (
                          <Animated.View
                            key={i}
                            style={[
                              styles.scanDot,
                              {
                                opacity: scanPulse.interpolate({
                                  inputRange: [0.85, 1.08],
                                  outputRange: [i === 1 ? 1 : 0.3, i === 1 ? 0.3 : 1],
                                }),
                              },
                            ]}
                          />
                        ))}
                      </View>
                    </Animated.View>
                  ) : null}

                  {/* === DATA SECTION === */}
                  {stage !== 'scanning' ? (
                    <Animated.View style={[styles.dataSection, { opacity: dataReveal }]}>
                      {/* Stats Grid: 2x2 */}
                      <View style={styles.statsGrid}>
                        {/* Steps */}
                        <Animated.View style={[styles.statCard, getStatStyle(stat1Anim)]}>
                          <View style={[styles.statIconBg, { backgroundColor: COLORS.cyanDim }]}>
                            <Ionicons name="footsteps" size={18} color={COLORS.cyan} />
                          </View>
                          <Text style={styles.statValue}>{formatNumber(stepsWhileAway)}</Text>
                          <Text style={styles.statLabel}>Steps</Text>
                        </Animated.View>

                        {/* Distance */}
                        <Animated.View style={[styles.statCard, getStatStyle(stat2Anim)]}>
                          <View style={[styles.statIconBg, { backgroundColor: COLORS.greenDim }]}>
                            <Ionicons name="navigate" size={18} color={COLORS.green} />
                          </View>
                          <Text style={styles.statValue}>
                            {formatDistance(distance)}
                            <Text style={styles.statUnit}>{formatDistanceUnit(distance)}</Text>
                          </Text>
                          <Text style={styles.statLabel}>Distance</Text>
                        </Animated.View>

                        {/* Time Away */}
                        <Animated.View style={[styles.statCard, getStatStyle(stat3Anim)]}>
                          <View style={[styles.statIconBg, { backgroundColor: 'rgba(168, 85, 247, 0.15)' }]}>
                            <Ionicons name="time" size={18} color="#A855F7" />
                          </View>
                          <Text style={styles.statValue}>{formatTime(timeAway)}</Text>
                          <Text style={styles.statLabel}>Time Away</Text>
                        </Animated.View>

                        {/* Calories */}
                        <Animated.View style={[styles.statCard, getStatStyle(stat4Anim)]}>
                          <View style={[styles.statIconBg, { backgroundColor: 'rgba(255, 107, 107, 0.15)' }]}>
                            <Ionicons name="flame" size={18} color="#FF6B6B" />
                          </View>
                          <Text style={styles.statValue}>{formatNumber(calories)}</Text>
                          <Text style={styles.statLabel}>Calories</Text>
                        </Animated.View>
                      </View>

                      {/* === XP EARNED SECTION === */}
                      <Animated.View
                        style={[
                          styles.xpSection,
                          {
                            opacity: xpReveal,
                            transform: [
                              {
                                translateY: xpReveal.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [12, 0],
                                }),
                              },
                            ],
                          },
                        ]}
                      >
                        <LinearGradient
                          colors={[COLORS.goldSubtle, 'rgba(255, 215, 0, 0.03)']}
                          style={styles.xpCard}
                        >
                          <View style={styles.xpHeader}>
                            <Ionicons name="star" size={22} color={COLORS.gold} />
                            <Text style={styles.xpTitle}>XP EARNED</Text>
                          </View>

                          <Text style={styles.xpAmount}>+{xpEarned}</Text>

                          <Text style={styles.xpFormula}>
                            {stepsWhileAway.toLocaleString()} steps {'\u00D7'} 1 XP per 100 steps
                          </Text>

                          {/* XP Progress Bar */}
                          <View style={styles.xpBarContainer}>
                            <View style={styles.xpBarBg}>
                              <Animated.View
                                style={[
                                  styles.xpBarFill,
                                  {
                                    width: xpBarProgress.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: ['0%', '100%'],
                                    }),
                                  },
                                ]}
                              >
                                <LinearGradient
                                  colors={[COLORS.gold, '#FFE55C', COLORS.gold]}
                                  start={{ x: 0, y: 0 }}
                                  end={{ x: 1, y: 0 }}
                                  style={styles.xpBarGradient}
                                />
                              </Animated.View>
                            </View>
                          </View>

                          {/* Level Up Badge */}
                          {didLevelUp ? (
                            <Animated.View
                              style={[
                                styles.levelUpBadge,
                                {
                                  opacity: levelUpScale,
                                  transform: [{ scale: levelUpScale }],
                                },
                              ]}
                            >
                              <LinearGradient
                                colors={[COLORS.goldGlow, COLORS.goldSubtle]}
                                style={styles.levelUpGradient}
                              >
                                <Ionicons name="trophy" size={22} color={COLORS.gold} />
                                <Text style={styles.levelUpText}>LEVEL UP!</Text>
                                <View style={styles.levelUpRow}>
                                  <View style={styles.levelBadge}>
                                    <Text style={styles.levelBadgeLabel}>LVL</Text>
                                    <Text style={styles.levelBadgeValue}>{oldLevel}</Text>
                                  </View>
                                  <Ionicons name="arrow-forward" size={16} color={COLORS.gold} />
                                  <View style={[styles.levelBadge, styles.levelBadgeNew]}>
                                    <Text style={styles.levelBadgeLabel}>LVL</Text>
                                    <Text style={[styles.levelBadgeValue, { color: COLORS.gold }]}>
                                      {newLevel}
                                    </Text>
                                  </View>
                                </View>
                              </LinearGradient>
                            </Animated.View>
                          ) : null}
                        </LinearGradient>
                      </Animated.View>
                    </Animated.View>
                  ) : null}

                  {/* === CONTINUE BUTTON === */}
                  {stage === 'complete' ? (
                    <Animated.View
                      style={[
                        styles.buttonContainer,
                        {
                          opacity: buttonReveal,
                          transform: [
                            {
                              translateY: buttonReveal.interpolate({
                                inputRange: [0, 1],
                                outputRange: [12, 0],
                              }),
                            },
                          ],
                        },
                      ]}
                    >
                      <TouchableOpacity
                        style={styles.continueButton}
                        onPress={handleDismiss}
                        activeOpacity={0.85}
                      >
                        <LinearGradient
                          colors={[COLORS.buttonGradientStart, COLORS.buttonGradientEnd]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 0 }}
                          style={styles.continueGradient}
                        >
                          <Text style={styles.continueText}>CONTINUE</Text>
                          <Ionicons name="chevron-forward" size={18} color={COLORS.buttonText} />
                        </LinearGradient>
                      </TouchableOpacity>
                    </Animated.View>
                  ) : null}

                  {/* Bottom accent line */}
                  <Animated.View
                    style={[
                      styles.bottomAccent,
                      {
                        opacity: glowPulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.2, 0.5],
                        }),
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={['transparent', COLORS.gold, 'transparent']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.bottomAccentGradient}
                    />
                  </Animated.View>
                </LinearGradient>
              </View>
            </Animated.View>
          </View>
        </BlurView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: COLORS.overlayBg,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  cardWrapper: {
    width: '100%',
    maxWidth: 380,
  },
  card: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  cardGradient: {
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 20,
  },

  // Top accent
  topAccent: {
    position: 'absolute',
    top: 0,
    left: 30,
    right: 30,
    height: 1,
  },
  topAccentGradient: {
    flex: 1,
  },

  // Header
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconContainer: {
    marginBottom: 12,
  },
  iconGradient: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.2)',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    letterSpacing: 0.5,
  },

  // Scanning
  scanningBar: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  scanDots: {
    flexDirection: 'row',
    gap: 8,
  },
  scanDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.gold,
  },

  // Data Section
  dataSection: {
    gap: 16,
  },

  // Stats Grid
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCard: {
    width: (SCREEN_WIDTH - 40 - 20 - 10) / 2 > 170
      ? 170
      : (SCREEN_WIDTH - 40 - 20 - 10) / 2,
    flex: 1,
    minWidth: 140,
    backgroundColor: COLORS.statCardBg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: COLORS.statCardBorder,
    padding: 14,
    alignItems: 'center',
  },
  statIconBg: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  statUnit: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },

  // XP Section
  xpSection: {
    marginTop: 2,
  },
  xpCard: {
    borderRadius: BorderRadius.lg,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.1)',
  },
  xpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  xpTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.goldDim,
    letterSpacing: 2,
  },
  xpAmount: {
    fontSize: 42,
    fontWeight: '800',
    color: COLORS.gold,
    lineHeight: 48,
    marginBottom: 4,
  },
  xpFormula: {
    fontSize: 11,
    color: COLORS.textTertiary,
    textAlign: 'center',
    marginBottom: 14,
  },
  xpBarContainer: {
    width: '100%',
  },
  xpBarBg: {
    height: 6,
    backgroundColor: COLORS.xpBarBg,
    borderRadius: 3,
    overflow: 'hidden',
  },
  xpBarFill: {
    height: '100%',
    borderRadius: 3,
    overflow: 'hidden',
  },
  xpBarGradient: {
    flex: 1,
  },

  // Level Up
  levelUpBadge: {
    marginTop: 14,
    width: '100%',
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
  },
  levelUpGradient: {
    padding: 14,
    alignItems: 'center',
    gap: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.15)',
  },
  levelUpText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.gold,
    letterSpacing: 2,
  },
  levelUpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  levelBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  levelBadgeNew: {
    backgroundColor: 'rgba(255, 215, 0, 0.08)',
    borderColor: 'rgba(255, 215, 0, 0.15)',
  },
  levelBadgeLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: COLORS.textTertiary,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  levelBadgeValue: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },

  // Button
  buttonContainer: {
    marginTop: 18,
  },
  continueButton: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
  },
  continueGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: Spacing.xl,
    gap: 6,
  },
  continueText: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.buttonText,
    letterSpacing: 1.5,
  },

  // Bottom accent
  bottomAccent: {
    position: 'absolute',
    bottom: 0,
    left: 30,
    right: 30,
    height: 1,
  },
  bottomAccentGradient: {
    flex: 1,
  },
});
