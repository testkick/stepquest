/**
 * Tactical Operative Header
 * Consolidated premium header with profile, level, XP, and operational stats
 * High-end UI with glassmorphic design and tactical aesthetics
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RPGTheme, getLevelTitle } from '@/types/progression';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { useAuth } from '@/contexts/AuthContext';
import { Colors } from '@/constants/theme';

interface TacticalOperativeHeaderProps {
  steps: number;
  isStepsAvailable: boolean;
  batteryLevel: number;
  isBatteryAvailable: boolean;
  distance?: number;
}

const COLLAPSED_HEIGHT = 110;
const EXPANDED_HEIGHT = 200;

export default function TacticalOperativeHeader({
  steps,
  isStepsAvailable,
  batteryLevel,
  isBatteryAvailable,
  distance,
}: TacticalOperativeHeaderProps) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { profile, currentLevel, xpProgress, loading } = usePlayerProgression();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const heightAnim = useRef(new Animated.Value(COLLAPSED_HEIGHT)).current;
  const xpBarAnim = useRef(new Animated.Value(0)).current;
  const pressAnim = useRef(new Animated.Value(1)).current;

  // Animate XP bar when progress changes
  useEffect(() => {
    Animated.timing(xpBarAnim, {
      toValue: xpProgress,
      duration: 800,
      useNativeDriver: false,
    }).start();
  }, [xpProgress, xpBarAnim]);

  // Toggle drawer expansion
  const toggleExpanded = () => {
    const toValue = isExpanded ? COLLAPSED_HEIGHT : EXPANDED_HEIGHT;

    Animated.spring(heightAnim, {
      toValue,
      useNativeDriver: false,
      tension: 50,
      friction: 8,
    }).start();

    setIsExpanded(!isExpanded);
  };

  // Handle press states for tactical feedback
  const handlePressIn = () => {
    setIsPressing(true);
    Animated.timing(pressAnim, {
      toValue: 0.98,
      duration: 100,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    setIsPressing(false);
    Animated.timing(pressAnim, {
      toValue: 1,
      duration: 100,
      useNativeDriver: true,
    }).start();
  };

  // Don't render if no user or still loading
  if (!user || loading || !profile) {
    return null;
  }

  const levelTitle = getLevelTitle(currentLevel);
  const energyLevel = Math.round(batteryLevel * 100);
  const calculatedDistance = distance || (steps * 0.000762);

  const getEnergyColor = (level: number) => {
    if (level >= 70) return Colors.energyHigh;
    if (level >= 30) return Colors.energyMedium;
    return Colors.energyLow;
  };

  const getEnergyIcon = (level: number): keyof typeof Ionicons.glyphMap => {
    if (level >= 70) return 'flash';
    if (level >= 30) return 'flash-outline';
    return 'battery-half-outline';
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {
          top: insets.top,
          height: heightAnim,
        },
      ]}
    >
      <BlurView intensity={95} tint="dark" style={styles.blur}>
        <LinearGradient
          colors={[
            'rgba(10, 14, 39, 0.98)',
            'rgba(15, 20, 48, 0.96)',
            'rgba(10, 14, 39, 0.98)',
          ]}
          style={styles.gradient}
        >
          <Animated.View style={{ transform: [{ scale: pressAnim }] }}>
            <TouchableOpacity
              style={styles.touchable}
              onPress={toggleExpanded}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              activeOpacity={1}
            >
              {/* Main Operative Bar */}
              <View style={styles.operativeBar}>
                {/* Left: Avatar + User Info */}
                <View style={styles.leftSection}>
                  {/* Avatar with Tactical Glow */}
                  <View style={styles.avatarContainer}>
                    <View style={[styles.avatarGlowOuter, isPressing && styles.avatarGlowActive]}>
                      <LinearGradient
                        colors={[RPGTheme.tactical, RPGTheme.electric]}
                        style={styles.avatarGradient}
                      >
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>
                            {user?.email?.charAt(0).toUpperCase() || 'U'}
                          </Text>
                        </View>
                      </LinearGradient>
                    </View>
                    {/* Level Badge */}
                    <View style={styles.levelBadge}>
                      <Text style={styles.levelBadgeText}>{currentLevel}</Text>
                    </View>
                  </View>

                  {/* User Info */}
                  <View style={styles.userInfo}>
                    <View style={styles.callsignBar}>
                      <LinearGradient
                        colors={[
                          'rgba(46, 125, 50, 0.08)',
                          'rgba(0, 176, 255, 0.05)',
                        ]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.callsignGradient}
                      />
                      <View style={styles.callsignContent}>
                        <Ionicons
                          name="shield-checkmark"
                          size={11}
                          color={RPGTheme.tactical}
                          style={styles.callsignIcon}
                        />
                        <Text style={styles.callsignText} numberOfLines={1}>
                          {user?.email?.split('@')[0] || 'OPERATIVE'}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.rankRow}>
                      <Ionicons
                        name="flash"
                        size={10}
                        color={RPGTheme.xpGold}
                        style={styles.rankIcon}
                      />
                      <Text style={styles.rankText} numberOfLines={1}>
                        {levelTitle}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Right: Operational Stats */}
                <View style={styles.statsSection}>
                  {/* Steps */}
                  <View style={styles.statBox}>
                    <View style={[styles.statIconWrapper, { backgroundColor: 'rgba(46, 125, 50, 0.12)' }]}>
                      <Ionicons name="footsteps" size={14} color={RPGTheme.tactical} />
                    </View>
                    <View style={styles.statData}>
                      <Text style={styles.statValue}>
                        {isStepsAvailable ? formatStat(steps) : '--'}
                      </Text>
                      <Text style={styles.statLabel}>STEPS</Text>
                    </View>
                  </View>

                  {/* Distance */}
                  <View style={styles.statBox}>
                    <View style={[styles.statIconWrapper, { backgroundColor: 'rgba(0, 176, 255, 0.12)' }]}>
                      <Ionicons name="navigate" size={14} color={RPGTheme.electric} />
                    </View>
                    <View style={styles.statData}>
                      <Text style={styles.statValue}>
                        {isStepsAvailable ? calculatedDistance.toFixed(1) : '--'}
                      </Text>
                      <Text style={styles.statLabel}>KM</Text>
                    </View>
                  </View>

                  {/* Energy */}
                  <View style={styles.statBox}>
                    <View style={[styles.statIconWrapper, { backgroundColor: `${getEnergyColor(energyLevel)}20` }]}>
                      <Ionicons
                        name={getEnergyIcon(energyLevel)}
                        size={14}
                        color={getEnergyColor(energyLevel)}
                      />
                    </View>
                    <View style={styles.statData}>
                      <Text style={styles.statValue}>
                        {isBatteryAvailable ? energyLevel : '--'}
                      </Text>
                      <Text style={styles.statLabel}>PWR</Text>
                    </View>
                  </View>
                </View>

                {/* Expand Indicator */}
                <View style={styles.expandIndicator}>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={isPressing ? RPGTheme.tactical : 'rgba(255, 255, 255, 0.4)'}
                  />
                </View>
              </View>

              {/* XP Progress Bar - Always Visible */}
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
                      colors={[RPGTheme.xpGold, '#FFA500', RPGTheme.xpGold]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.xpGradient}
                    />
                  </Animated.View>
                  {/* Glowing Progress Indicator */}
                  <Animated.View
                    style={[
                      styles.xpIndicator,
                      {
                        left: xpBarAnim.interpolate({
                          inputRange: [0, 100],
                          outputRange: ['0%', '100%'],
                        }),
                      },
                    ]}
                  />
                </View>
                <View style={styles.xpTextRow}>
                  <Text style={styles.xpLabel}>EXPERIENCE</Text>
                  <Text style={styles.xpText}>
                    {Math.round(xpProgress)}% → LVL {currentLevel + 1}
                  </Text>
                </View>
              </View>

              {/* Expanded Stats */}
              {isExpanded && (
                <View style={styles.expandedContent}>
                  <View style={styles.statsGrid}>
                    <DetailStatCard
                      icon="🏆"
                      label="Quests"
                      value={profile.stats.questsCompleted.toString()}
                      color={RPGTheme.tactical}
                    />
                    <DetailStatCard
                      icon="🗺️"
                      label="Distance"
                      value={`${(profile.stats.totalDistance / 1000).toFixed(1)}km`}
                      color={RPGTheme.electric}
                    />
                    <DetailStatCard
                      icon="👟"
                      label="Steps"
                      value={formatNumber(profile.stats.totalSteps)}
                      color={RPGTheme.xpGold}
                    />
                    <DetailStatCard
                      icon="🔥"
                      label="Streak"
                      value={`${profile.stats.currentStreak}d`}
                      color="#FF6B6B"
                    />
                  </View>
                </View>
              )}
            </TouchableOpacity>
          </Animated.View>
        </LinearGradient>
      </BlurView>
    </Animated.View>
  );
}

// Helper function to format large numbers
function formatStat(num: number): string {
  if (num >= 10000) return `${(num / 1000).toFixed(1)}k`;
  return num.toLocaleString();
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

interface DetailStatCardProps {
  icon: string;
  label: string;
  value: string;
  color: string;
}

function DetailStatCard({ icon, label, value, color }: DetailStatCardProps) {
  return (
    <View style={styles.detailStatCard}>
      <LinearGradient
        colors={[`${color}15`, `${color}08`]}
        style={styles.detailStatGradient}
      ><Text style={styles.detailStatIcon}>{icon}</Text><Text style={[styles.detailStatValue, { color }]}>{value}</Text><Text style={styles.detailStatLabel}>{label}</Text></LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2000,
    overflow: 'hidden',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 24,
  },
  blur: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(46, 125, 50, 0.25)',
    borderTopWidth: 0,
  },
  touchable: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
  },
  operativeBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  avatarGlowOuter: {
    borderRadius: 26,
    padding: 2.5,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 10,
    elevation: 10,
  },
  avatarGlowActive: {
    shadowOpacity: 1,
    shadowRadius: 14,
  },
  avatarGradient: {
    width: 48,
    height: 48,
    borderRadius: 24,
    padding: 2,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: RPGTheme.midnight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: RPGTheme.tactical,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  levelBadge: {
    position: 'absolute',
    bottom: -3,
    right: -3,
    backgroundColor: RPGTheme.tactical,
    borderRadius: 11,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 2.5,
    borderColor: RPGTheme.midnight,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 8,
  },
  levelBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: RPGTheme.midnight,
    fontFamily: Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace',
  },
  userInfo: {
    flex: 1,
  },
  callsignBar: {
    position: 'relative',
    borderRadius: 8,
    marginBottom: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(46, 125, 50, 0.25)',
    backgroundColor: 'rgba(10, 14, 39, 0.6)',
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  callsignGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  callsignContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 5,
  },
  callsignIcon: {
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 4,
  },
  callsignText: {
    flex: 1,
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace',
    color: 'rgba(255, 255, 255, 0.98)',
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(46, 125, 50, 0.4)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 4,
  },
  rankIcon: {
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
  },
  rankText: {
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.75)',
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    textShadowColor: RPGTheme.xpGold,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
  statsSection: {
    flexDirection: 'row',
    gap: 6,
    marginLeft: 8,
  },
  statBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  statIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  statData: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255, 255, 255, 0.98)',
    letterSpacing: 0.3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  statLabel: {
    fontSize: 7,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  expandIndicator: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  xpSection: {
    marginTop: 12,
  },
  xpBarBackground: {
    position: 'relative',
    height: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.15)',
  },
  xpBarFill: {
    height: '100%',
  },
  xpGradient: {
    flex: 1,
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
  xpIndicator: {
    position: 'absolute',
    top: -2,
    width: 6,
    height: 14,
    backgroundColor: '#FFF',
    borderRadius: 3,
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 8,
  },
  xpTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 5,
    paddingHorizontal: 2,
  },
  xpLabel: {
    fontSize: 8,
    color: 'rgba(255, 255, 255, 0.4)',
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  xpText: {
    fontSize: 9,
    color: RPGTheme.xpGold,
    fontWeight: '700',
    letterSpacing: 0.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace',
    textShadowColor: 'rgba(255, 215, 0, 0.5)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  expandedContent: {
    marginTop: 16,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  detailStatCard: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  detailStatGradient: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  detailStatIcon: {
    fontSize: 22,
    marginBottom: 6,
  },
  detailStatValue: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo-Bold' : 'monospace',
    textShadowColor: 'rgba(0, 0, 0, 0.2)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  detailStatLabel: {
    fontSize: 8,
    color: 'rgba(255, 255, 255, 0.6)',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
});
