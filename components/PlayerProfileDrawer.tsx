/**
 * Player Profile Drawer
 * Retractable RPG-style profile display with animated XP bar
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
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { RPGTheme, getLevelTitle } from '@/types/progression';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { useAuth } from '@/contexts/AuthContext';
import { useVirtualExpedition } from '@/contexts/VirtualExpeditionContext';
const DRAWER_HEIGHT = 250; // Expanded to include settings button + virtual badge
const COLLAPSED_HEIGHT = 70; // Increased for better content fit

export default function PlayerProfileDrawer() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { profile, currentLevel, xpProgress, loading } = usePlayerProgression();
  const { isVirtualExpeditionActive } = useVirtualExpedition();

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
    const toValue = isExpanded ? COLLAPSED_HEIGHT : DRAWER_HEIGHT;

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
      toValue: 0.95,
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
      <BlurView intensity={90} tint="dark" style={styles.blur}>
        <LinearGradient
          colors={[RPGTheme.tacticalGlass, 'rgba(10, 14, 39, 0.98)']}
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
              {/* Tactical Header Bar with Glassmorphism */}
              <View style={styles.header}>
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
                  <View style={styles.levelBadge}>
                    <Text style={styles.levelText}>{currentLevel}</Text>
                  </View>
                </View>

                {/* Email and Level Title */}
                <View style={styles.headerInfo}>
                  {/* Tactical Glassmorphic Email Bar */}
                  <View style={[styles.emailBar, isPressing && styles.emailBarActive]}>
                    {/* Tactical Glow Background */}
                    <LinearGradient
                      colors={[
                        'rgba(46, 125, 50, 0.08)',
                        'rgba(0, 176, 255, 0.05)',
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.emailBarGradient}
                    />
                    <View style={styles.emailBarContent}>
                      <View style={styles.emailIconContainer}>
                        <Ionicons
                          name="shield-checkmark"
                          size={14}
                          color={RPGTheme.tactical}
                          style={styles.emailIcon}
                        />
                      </View>
                      <Text style={styles.emailText} numberOfLines={1}>
                        {user?.email || 'operative@mission.hq'}
                      </Text>
                      <View style={styles.statusDot} />
                    </View>
                  </View>
                  <View style={styles.levelTitleContainer}>
                    <View style={styles.levelIconWrapper}>
                      <Ionicons
                        name="flash"
                        size={12}
                        color={RPGTheme.tactical}
                        style={styles.levelIcon}
                      />
                    </View>
                    <Text style={styles.levelTitle} numberOfLines={1}>
                      {levelTitle}
                    </Text>
                  </View>
                </View>

                {/* Expand/Collapse Indicator */}
                <View style={styles.expandIcon}>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={20}
                    color={isPressing ? RPGTheme.tactical : RPGTheme.glassLight}
                  />
                </View>
              </View>

              {/* Animated XP Bar */}
              <View style={styles.xpBarContainer}>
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
                      colors={[RPGTheme.xpGold, '#FFA500']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.xpGradient}
                    />
                  </Animated.View>
                </View>
                <Text style={styles.xpText}>
                  {Math.round(xpProgress)}% to Level {currentLevel + 1}
                </Text>
              </View>

              {/* Expanded Stats */}
              {isExpanded && (
                <View style={styles.expandedContent}>
                  <View style={styles.statsGrid}>
                    <StatCard
                      icon="🏆"
                      label="Quests"
                      value={profile.stats.questsCompleted.toString()}
                    />
                    <StatCard
                      icon="🗺️"
                      label="Distance"
                      value={`${(profile.stats.totalDistance / 1000).toFixed(1)}km`}
                    />
                    <StatCard
                      icon="👟"
                      label="Steps"
                      value={formatNumber(profile.stats.totalSteps)}
                    />
                    <StatCard
                      icon="🔥"
                      label="Streak"
                      value={`${profile.stats.currentStreak}d`}
                    />
                  </View>

                  {/* Virtual Pathfinder Badge — shown when simulation is active */}
                  {isVirtualExpeditionActive && (
                    <View style={styles.virtualPathfinderBadge}>
                      <Ionicons name="navigate" size={11} color="#7AB4D8" />
                      <Text style={styles.virtualPathfinderText}>
                        VIRTUAL PATHFINDER · SF SIMULATION
                      </Text>
                    </View>
                  )}

                  {/* Account Settings Button */}
                  <TouchableOpacity
                    style={styles.settingsButton}
                    onPress={() => {
                      try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
                      router.push('/account-settings');
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="settings-sharp" size={16} color={RPGTheme.glassLight} />
                    <Text style={styles.settingsButtonText}>Account Settings</Text>
                    <Ionicons name="chevron-forward" size={14} color={RPGTheme.glassLight} />
                  </TouchableOpacity>
                </View>
              )}
            </TouchableOpacity>
          </Animated.View>
        </LinearGradient>
      </BlurView>
    </Animated.View>
  );
}

interface StatCardProps {
  icon: string;
  label: string;
  value: string;
}

function StatCard({ icon, label, value }: StatCardProps) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2000, // Higher z-index to sit above ExplorerHUD
    overflow: 'hidden',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    // Premium shadow for depth
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 20,
  },
  blur: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    borderWidth: 1,
    borderColor: RPGTheme.tacticalBorder,
    borderTopWidth: 0,
  },
  touchable: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 16,
  },
  avatarGlowOuter: {
    borderRadius: 28,
    padding: 3,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 8,
  },
  avatarGlowActive: {
    shadowOpacity: 0.9,
    shadowRadius: 12,
  },
  avatarGradient: {
    width: 50,
    height: 50,
    borderRadius: 25,
    padding: 2,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: RPGTheme.midnight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: RPGTheme.tactical,
  },
  levelBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    backgroundColor: RPGTheme.tactical,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: RPGTheme.midnight,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  levelText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: RPGTheme.midnight,
  },
  headerInfo: {
    flex: 1,
  },
  emailBar: {
    position: 'relative',
    borderRadius: 10,
    marginBottom: 6,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(46, 125, 50, 0.3)',
    backgroundColor: 'rgba(10, 14, 39, 0.7)',
    // Premium tactical shadow with glow
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  emailBarActive: {
    borderColor: 'rgba(46, 125, 50, 0.6)',
    backgroundColor: 'rgba(10, 14, 39, 0.85)',
    shadowOpacity: 0.7,
    shadowRadius: 12,
  },
  emailBarGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  emailBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  emailIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(46, 125, 50, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(46, 125, 50, 0.3)',
  },
  emailIcon: {
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  emailText: {
    flex: 1,
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: 'rgba(255, 255, 255, 0.95)',
    fontWeight: '600',
    letterSpacing: 0.8,
    textShadowColor: 'rgba(46, 125, 50, 0.3)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: RPGTheme.tactical,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 4,
  },
  levelTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  levelIconWrapper: {
    marginRight: 6,
    shadowColor: RPGTheme.tactical,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  levelIcon: {
    // Icon glow
  },
  levelTitle: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textShadowColor: RPGTheme.tactical,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  expandIcon: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  xpBarContainer: {
    marginTop: 12,
  },
  xpBarBackground: {
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  xpBarFill: {
    height: '100%',
  },
  xpGradient: {
    flex: 1,
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
  },
  xpText: {
    fontSize: 10,
    color: RPGTheme.xpGold,
    marginTop: 4,
    textAlign: 'center',
    fontWeight: '600',
  },
  expandedContent: {
    marginTop: 16,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  statCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 12,
    marginHorizontal: 4,
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
  },
  statIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 2,
  },
  statLabel: {
    fontSize: 9,
    color: RPGTheme.glassLight,
    textTransform: 'uppercase',
  },
  virtualPathfinderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: 'rgba(74, 127, 165, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(74, 127, 165, 0.45)',
    alignSelf: 'flex-start',
  },
  virtualPathfinderText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#7AB4D8',
    letterSpacing: 1.5,
  },
  settingsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  settingsButtonText: {
    flex: 1,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});
