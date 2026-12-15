import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withRepeat,
  Easing,
} from 'react-native-reanimated';
import {
  Colors,
  Spacing,
  FontSizes,
  BorderRadius,
  stepsToKm,
} from '@/constants/theme';

interface ExplorerHUDProps {
  steps: number;
  isAvailable: boolean;
  batteryLevel: number; // 0.0 to 1.0
  isBatteryAvailable: boolean;
  dailyGoal?: number;
  distanceToGoal?: number; // Distance to mission goal in meters
  destinationNarrative?: string; // AI-generated narrative hook for the destination
  // Mission tracking data
  isMissionActive?: boolean;
  missionProgress?: number; // 0.0 to 1.0
  missionSteps?: number; // Steps taken in this mission
  missionXP?: number; // XP earned so far
  missionElapsedTime?: number; // Seconds since mission start
  // Health sync status
  isSyncing?: boolean;
  isHealthAuthorized?: boolean;
}

const ExplorerHUDComponent: React.FC<ExplorerHUDProps> = ({
  steps,
  isAvailable,
  batteryLevel,
  isBatteryAvailable,
  dailyGoal = 10000,
  distanceToGoal,
  destinationNarrative,
  isMissionActive = false,
  missionProgress = 0,
  missionSteps = 0,
  missionXP = 0,
  missionElapsedTime = 0,
  isSyncing = false,
  isHealthAuthorized = false,
}) => {
  const insets = useSafeAreaInsets();
  const distance = stepsToKm(steps);
  // Convert battery level (0.0-1.0) to percentage (0-100)
  const energyLevel = Math.round(batteryLevel * 100);

  // Format elapsed time for mission
  const formatElapsedTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins === 0) return `${secs}s`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Animated values for smooth transitions
  const missionTrackingHeight = useSharedValue(0);
  const missionTrackingOpacity = useSharedValue(0);
  const syncRotation = useSharedValue(0);

  // Animate sync icon rotation
  useEffect(() => {
    if (isSyncing) {
      syncRotation.value = withRepeat(
        withTiming(360, { duration: 1000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      syncRotation.value = 0;
    }
  }, [isSyncing, syncRotation]);

  // Animate mission tracking section when mission becomes active
  useEffect(() => {
    if (isMissionActive) {
      missionTrackingHeight.value = withSpring(1, {
        damping: 15,
        stiffness: 120,
      });
      missionTrackingOpacity.value = withTiming(1, { duration: 300 });
    } else {
      missionTrackingHeight.value = withTiming(0, { duration: 200 });
      missionTrackingOpacity.value = withTiming(0, { duration: 150 });
    }
  }, [isMissionActive, missionTrackingHeight, missionTrackingOpacity]);

  const animatedMissionTrackingStyle = useAnimatedStyle(() => ({
    height: missionTrackingHeight.value * 70, // Target height when expanded
    opacity: missionTrackingOpacity.value,
    overflow: 'hidden',
  }));

  const animatedSyncStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${syncRotation.value}deg` }],
  }));

  // Check if close to goal (within 50m)
  const isCloseToGoal = distanceToGoal !== undefined && distanceToGoal < 50;

  // Format distance to goal
  const formatDistanceToGoal = (meters: number): string => {
    if (meters < 1000) {
      return `${Math.round(meters)}m`;
    }
    return `${(meters / 1000).toFixed(2)}km`;
  };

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

  // Account for TacticalOperativeHeader height (110px collapsed) + safe area + spacing
  const topOffset = insets.top + 110 + Spacing.md;

  return (
    <View style={[styles.container, { top: topOffset }]}>
      <BlurView intensity={80} tint="dark" style={styles.blurContainer}>
        <View style={styles.hudContent}>
          {/* Steps Section */}
          <View style={styles.statItem}>
            <View style={styles.iconContainer}>
              <Ionicons name="footsteps" size={20} color={Colors.primary} />
            </View>
            <View style={styles.statInfo}>
              <View style={styles.valueRow}>
                <Text style={styles.statValue}>
                  {isAvailable ? steps.toLocaleString() : '--'}
                </Text>
                {(isSyncing && isHealthAuthorized) ? (
                  <Animated.View style={[styles.syncIconContainer, animatedSyncStyle]}>
                    <Ionicons name="sync" size={12} color={Colors.primary} />
                  </Animated.View>
                ) : null}
              </View>
              <Text style={styles.statLabel}>
                {isHealthAuthorized ? 'HEALTH STEPS' : 'STEPS'}
              </Text>
            </View>
          </View>

          {/* Divider */}
          <View style={styles.divider} />

          {/* Distance Section */}
          <View style={styles.statItem}>
            <View style={styles.iconContainer}>
              <Ionicons name="navigate" size={20} color={Colors.accent} />
            </View>
            <View style={styles.statInfo}>
              <Text style={styles.statValue}>
                {isAvailable ? distance.toFixed(2) : '--'}
              </Text>
              <Text style={styles.statLabel}>KM</Text>
            </View>
          </View>

          {/* Divider */}
          <View style={styles.divider} />

          {/* Energy Section */}
          <View style={styles.statItem}>
            <View style={styles.iconContainer}>
              <Ionicons
                name={getEnergyIcon(energyLevel)}
                size={20}
                color={getEnergyColor(energyLevel)}
              />
            </View>
            <View style={styles.statInfo}>
              <View style={styles.energyBarContainer}>
                <View
                  style={[
                    styles.energyBar,
                    {
                      width: `${energyLevel}%`,
                      backgroundColor: getEnergyColor(energyLevel),
                    },
                  ]}
                />
              </View>
              <Text style={styles.statLabel}>
                {isBatteryAvailable ? `${energyLevel}%` : 'ENERGY'}
              </Text>
            </View>
          </View>
        </View>

        {/* Mission Tracking - Slides in when active */}
        {isMissionActive ? (
          <Animated.View style={[styles.missionTrackingContainer, animatedMissionTrackingStyle]}>
            {/* Mission Progress Bar */}
            <View style={styles.missionProgressBar}>
              <View
                style={[
                  styles.missionProgressFill,
                  { width: `${Math.round(missionProgress * 100)}%` },
                ]}
              />
            </View>

            {/* Mission Stats Row */}
            <View style={styles.missionStatsRow}>
              {/* Mission Steps */}
              <View style={styles.missionStat}>
                <Ionicons name="footsteps" size={12} color={Colors.primary} />
                <Text style={styles.missionStatValue}>
                  {missionSteps.toLocaleString()}
                </Text>
                <Text style={styles.missionStatLabel}>steps</Text>
              </View>

              {/* Elapsed Time */}
              <View style={styles.missionStat}>
                <Ionicons name="time" size={12} color={Colors.accent} />
                <Text style={styles.missionStatValue}>
                  {formatElapsedTime(missionElapsedTime)}
                </Text>
                <Text style={styles.missionStatLabel}>time</Text>
              </View>

              {/* XP Progress */}
              <View style={styles.missionStat}>
                <Ionicons name="flash" size={12} color="#FFD700" />
                <Text style={styles.missionStatValue}>
                  {missionXP.toLocaleString()}
                </Text>
                <Text style={styles.missionStatLabel}>XP</Text>
              </View>
            </View>
          </Animated.View>
        ) : null}

        {/* Distance to Goal Indicator with Narrative */}
        {distanceToGoal !== undefined ? (
          <View style={[styles.goalContainer, isCloseToGoal && styles.goalContainerProximity]}>
            <Ionicons
              name={isCloseToGoal ? 'flag' : 'compass'}
              size={16}
              color={isCloseToGoal ? '#FFD700' : '#00B0FF'}
            />
            <View style={styles.goalTextContainer}>
              <Text style={[styles.goalDistance, isCloseToGoal && styles.goalDistanceProximity]}>
                {formatDistanceToGoal(distanceToGoal)}
              </Text>
              {destinationNarrative ? (
                <Text style={[styles.goalNarrative, isCloseToGoal && styles.goalNarrativeProximity]} numberOfLines={1}>
                  {destinationNarrative}
                </Text>
              ) : (
                <Text style={[styles.goalText, isCloseToGoal && styles.goalTextProximity]}>
                  TO GOAL
                </Text>
              )}
            </View>
            {isCloseToGoal ? (
              <Ionicons name="warning" size={14} color="#FFD700" />
            ) : null}
          </View>
        ) : null}
      </BlurView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 1000, // Below PlayerProfileDrawer (2000) but above map content
  },
  blurContainer: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)', // Enhanced glass border
    backgroundColor: 'rgba(0, 0, 0, 0.05)', // Subtle background tint for better legibility
    // Premium shadow for clear depth separation
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 12,
  },
  hudContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  statItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  statInfo: {
    alignItems: 'flex-start',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.white,
    letterSpacing: 0.5,
  },
  syncIconContainer: {
    opacity: 0.7,
  },
  statLabel: {
    fontSize: FontSizes.xs,
    color: Colors.secondary,
    opacity: 0.8,
    fontWeight: '500',
    letterSpacing: 1,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    marginHorizontal: Spacing.sm,
  },
  energyBarContainer: {
    width: 50,
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  energyBar: {
    height: '100%',
    borderRadius: BorderRadius.sm,
  },
  goalContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    backgroundColor: 'rgba(0, 176, 255, 0.15)',
    borderRadius: BorderRadius.md,
    gap: Spacing.xs,
    borderWidth: 1,
    borderColor: 'rgba(0, 176, 255, 0.3)',
  },
  goalContainerProximity: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
    borderColor: 'rgba(255, 215, 0, 0.5)',
  },
  goalTextContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalDistance: {
    fontSize: FontSizes.xs,
    color: '#00B0FF',
    fontWeight: '700',
    letterSpacing: 1,
  },
  goalDistanceProximity: {
    color: '#FFD700',
  },
  goalNarrative: {
    fontSize: 11,
    color: '#00B0FF',
    fontWeight: '500',
    opacity: 0.9,
    marginTop: 2,
    textAlign: 'center',
  },
  goalNarrativeProximity: {
    color: '#FFD700',
  },
  goalText: {
    fontSize: FontSizes.xs,
    color: '#00B0FF',
    fontWeight: '700',
    letterSpacing: 1,
  },
  goalTextProximity: {
    color: '#FFD700',
  },
  missionTrackingContainer: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  missionProgressBar: {
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  missionProgressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.sm,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
  },
  missionStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  missionStat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  missionStatValue: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.white,
    letterSpacing: 0.3,
  },
  missionStatLabel: {
    fontSize: 10,
    color: Colors.secondary,
    opacity: 0.7,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});

// Memoized to prevent re-renders when parent updates but props don't change
export const ExplorerHUD = React.memo(ExplorerHUDComponent);

export default ExplorerHUD;
