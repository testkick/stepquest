/**
 * Unified Activity Dashboard
 * Displays activity data from the unified sync manager
 * Ensures consistent data across all UI components
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';
import { ActivitySnapshot } from '@/services/activitySyncManager';
import { SmoothActivityCounter } from './SmoothActivityCounter';

interface UnifiedActivityDashboardProps {
  snapshot: ActivitySnapshot;
  onRefresh?: () => void;
}

export const UnifiedActivityDashboard: React.FC<UnifiedActivityDashboardProps> = ({
  snapshot,
  onRefresh,
}) => {
  const stepsGoal = 10000;
  const distanceGoal = 8.0; // km
  const stepsProgress = Math.min(snapshot.totalSteps / stepsGoal, 1);
  const distanceProgress = Math.min(snapshot.totalDistance / distanceGoal, 1);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>Today&apos;s Progress</Text>
          {snapshot.hasPendingSync && (
            <View style={styles.pendingSyncBadge}>
              <Ionicons name="cloud-offline-outline" size={12} color={Colors.primary} />
              <Text style={styles.pendingSyncText}>Syncing...</Text>
            </View>
          )}
        </View>
        {onRefresh && (
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={onRefresh}
            activeOpacity={0.7}
          >
            <Ionicons name="refresh" size={18} color={Colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Main Stats Grid */}
      <View style={styles.statsGrid}>
        {/* Steps */}
        <View style={styles.statCard}>
          <View style={styles.statIconContainer}>
            <Ionicons name="footsteps" size={24} color={Colors.primary} />
          </View>
          <View style={styles.statContent}>
            <SmoothActivityCounter
              value={snapshot.totalSteps}
              formatter={(v) => Math.round(v).toLocaleString()}
              style={styles.statValue}
            />
            <Text style={styles.statLabel}>Steps</Text>

            {/* Progress bar */}
            <View style={styles.progressBarContainer}>
              <View style={[styles.progressBar, { width: `${stepsProgress * 100}%` }]} />
            </View>
            <Text style={styles.goalText}>
              {snapshot.totalSteps.toLocaleString()} / {stepsGoal.toLocaleString()}
            </Text>

            {/* Breakdown */}
            {(snapshot.passiveSteps > 0 || snapshot.missionSteps > 0) && (
              <View style={styles.breakdown}>
                {snapshot.passiveSteps > 0 && (
                  <View style={styles.breakdownItem}>
                    <View style={[styles.breakdownDot, { backgroundColor: '#FF6B6B' }]} />
                    <Text style={styles.breakdownText}>
                      {snapshot.passiveSteps.toLocaleString()}
                    </Text>
                  </View>
                )}
                {snapshot.missionSteps > 0 && (
                  <View style={styles.breakdownItem}>
                    <View style={[styles.breakdownDot, { backgroundColor: Colors.accent }]} />
                    <Text style={styles.breakdownText}>
                      {snapshot.missionSteps.toLocaleString()}
                    </Text>
                  </View>
                )}
                {snapshot.activeMissionSteps > 0 && (
                  <View style={styles.breakdownItem}>
                    <View style={[styles.breakdownDot, { backgroundColor: '#4CAF50' }]} />
                    <Text style={[styles.breakdownText, styles.breakdownTextActive]}>
                      +{snapshot.activeMissionSteps.toLocaleString()}
                    </Text>
                    <View style={styles.liveBadge}>
                      <Text style={styles.liveBadgeText}>LIVE</Text>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>

        {/* Distance */}
        <View style={styles.statCard}>
          <View style={[styles.statIconContainer, { backgroundColor: `${Colors.accent}15` }]}>
            <Ionicons name="navigate" size={24} color={Colors.accent} />
          </View>
          <View style={styles.statContent}>
            <SmoothActivityCounter
              value={snapshot.totalDistance}
              formatter={(v) => v.toFixed(2)}
              style={styles.statValue}
            />
            <Text style={styles.statLabel}>Kilometers</Text>

            {/* Progress bar */}
            <View style={styles.progressBarContainer}>
              <View
                style={[
                  styles.progressBar,
                  { width: `${distanceProgress * 100}%`, backgroundColor: Colors.accent },
                ]}
              />
            </View>
            <Text style={styles.goalText}>
              {snapshot.totalDistance.toFixed(1)} / {distanceGoal.toFixed(1)} km
            </Text>
          </View>
        </View>

        {/* Calories */}
        <View style={styles.statCard}>
          <View style={[styles.statIconContainer, { backgroundColor: '#FF6B6B15' }]}>
            <Ionicons name="flame" size={24} color="#FF6B6B" />
          </View>
          <View style={styles.statContent}>
            <SmoothActivityCounter
              value={snapshot.totalCalories}
              formatter={(v) => Math.round(v).toLocaleString()}
              style={styles.statValue}
            />
            <Text style={styles.statLabel}>Calories</Text>
          </View>
        </View>
      </View>

      {/* Data Sources Legend */}
      <View style={styles.legend}>
        <Text style={styles.legendTitle}>Data Sources</Text>
        <View style={styles.legendItems}>
          {snapshot.passiveSteps > 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#FF6B6B' }]} />
              <Text style={styles.legendLabel}>Health App</Text>
            </View>
          )}
          {snapshot.missionSteps > 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: Colors.accent }]} />
              <Text style={styles.legendLabel}>Completed Missions</Text>
            </View>
          )}
          {snapshot.activeMissionSteps > 0 && (
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#4CAF50' }]} />
              <Text style={styles.legendLabel}>Active Mission</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    ...Shadows.medium,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  headerLeft: {
    flexDirection: 'column',
    gap: 2,
  },
  title: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  pendingSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    opacity: 0.6,
  },
  pendingSyncText: {
    fontSize: FontSizes.xs,
    color: Colors.primary,
    fontWeight: '500',
  },
  refreshButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: `${Colors.primary}10`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsGrid: {
    gap: Spacing.md,
  },
  statCard: {
    flexDirection: 'row',
    padding: Spacing.md,
    backgroundColor: Colors.secondary,
    borderRadius: BorderRadius.md,
    gap: Spacing.md,
  },
  statIconContainer: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    backgroundColor: `${Colors.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statContent: {
    flex: 1,
  },
  statValue: {
    fontSize: FontSizes.xxl,
    fontWeight: '800',
    color: Colors.text,
  },
  statLabel: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    marginTop: 2,
  },
  progressBarContainer: {
    height: 4,
    backgroundColor: 'rgba(0,0,0,0.1)',
    borderRadius: 2,
    marginTop: Spacing.sm,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 2,
  },
  goalText: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.5,
    marginTop: 4,
  },
  breakdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  breakdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  breakdownDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  breakdownText: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.7,
    fontWeight: '600',
  },
  breakdownTextActive: {
    color: '#4CAF50',
    opacity: 1,
  },
  liveBadge: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
    marginLeft: 2,
  },
  liveBadgeText: {
    fontSize: 8,
    color: Colors.white,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  legend: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.05)',
  },
  legendTitle: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.text,
    opacity: 0.5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.xs,
  },
  legendItems: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.7,
  },
});
