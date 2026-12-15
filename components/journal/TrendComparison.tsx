/**
 * Trend Comparison Component
 * Week-over-week performance comparison with visual indicators
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';
import {
  WeekComparison,
  formatTrendPercent,
  getTrendIndicator,
} from '@/services/trendsAnalysis';

interface TrendComparisonProps {
  comparison: WeekComparison;
}

interface MetricComparisonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  currentValue: string;
  previousValue: string;
  change: number;
  changePercent: number;
  unit: string;
  delay: number;
}

const MetricComparison: React.FC<MetricComparisonProps> = ({
  icon,
  label,
  currentValue,
  previousValue,
  change,
  changePercent,
  unit,
  delay,
}) => {
  const trend = getTrendIndicator(change);
  const trendIcon = trend.icon as keyof typeof Ionicons.glyphMap;

  return (
    <Animated.View
      entering={FadeInUp.delay(delay).springify()}
      style={styles.metricCard}
    >
      <View style={styles.metricHeader}>
        <View style={styles.metricIconContainer}>
          <Ionicons name={icon} size={20} color={Colors.white} />
        </View>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>

      <View style={styles.metricBody}>
        <View style={styles.currentValueRow}>
          <Text style={styles.currentValue}>{currentValue}</Text>
          <Text style={styles.unit}>{unit}</Text>
        </View>

        <View style={styles.trendRow}>
          <View
            style={[
              styles.trendBadge,
              { backgroundColor: `${trend.color}20` },
            ]}
          >
            <Ionicons name={trendIcon} size={14} color={trend.color} />
            <Text style={[styles.trendText, { color: trend.color }]}>
              {formatTrendPercent(changePercent)}
            </Text>
          </View>
          <Text style={styles.previousValueText}>vs {previousValue} last week</Text>
        </View>
      </View>

      {/* Trend indicator bar */}
      <View style={styles.trendBar}>
        <View
          style={[
            styles.trendBarFill,
            {
              width: `${Math.min(Math.abs(changePercent), 100)}%`,
              backgroundColor: trend.color,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
};

export const TrendComparison: React.FC<TrendComparisonProps> = ({ comparison }) => {
  const { currentWeek, previousWeek, changes } = comparison;

  // Calculate if there's any data for previous week
  const hasPreviousData = previousWeek.totalSteps > 0;

  return (
    <View style={styles.container}>
      {/* Header */}
      <Animated.View entering={FadeIn} style={styles.header}>
        <LinearGradient
          colors={[Colors.accent, Colors.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerGradient}
        >
          <View style={styles.headerContent}>
            <Ionicons name="analytics" size={24} color={Colors.white} />
            <View style={styles.headerText}>
              <Text style={styles.headerTitle}>Performance Analysis</Text>
              <Text style={styles.headerSubtitle}>
                {hasPreviousData
                  ? 'This week vs last week'
                  : 'First week of activity!'}
              </Text>
            </View>
          </View>
        </LinearGradient>
      </Animated.View>

      {!hasPreviousData ? (
        <Animated.View entering={FadeInUp.delay(200)} style={styles.firstWeekCard}>
          <Ionicons name="rocket" size={48} color={Colors.primary} style={styles.firstWeekIcon} />
          <Text style={styles.firstWeekTitle}>Welcome Adventurer!</Text>
          <Text style={styles.firstWeekText}>
            Keep up the great work! You&apos;ll see your week-over-week progress here
            once you&apos;ve completed another full week.
          </Text>
        </Animated.View>
      ) : (
        <View style={styles.metrics}>
          <MetricComparison
            icon="footsteps"
            label="Steps"
            currentValue={currentWeek.totalSteps.toLocaleString()}
            previousValue={previousWeek.totalSteps.toLocaleString()}
            change={changes.stepsChange}
            changePercent={changes.stepsChangePercent}
            unit="steps"
            delay={100}
          />

          <MetricComparison
            icon="navigate"
            label="Distance"
            currentValue={currentWeek.totalDistance.toFixed(1)}
            previousValue={previousWeek.totalDistance.toFixed(1)}
            change={changes.distanceChange}
            changePercent={changes.distanceChangePercent}
            unit="km"
            delay={200}
          />

          <MetricComparison
            icon="flame"
            label="Calories"
            currentValue={currentWeek.totalCalories.toLocaleString()}
            previousValue={previousWeek.totalCalories.toLocaleString()}
            change={changes.caloriesChange}
            changePercent={changes.caloriesChangePercent}
            unit="cal"
            delay={300}
          />

          <MetricComparison
            icon="trophy"
            label="Missions"
            currentValue={currentWeek.totalMissions.toString()}
            previousValue={previousWeek.totalMissions.toString()}
            change={changes.missionsChange}
            changePercent={
              previousWeek.totalMissions > 0
                ? (changes.missionsChange / previousWeek.totalMissions) * 100
                : 0
            }
            unit="quests"
            delay={400}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.lg,
  },
  header: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    marginBottom: Spacing.md,
    ...Shadows.medium,
  },
  headerGradient: {
    padding: Spacing.md,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.white,
  },
  headerSubtitle: {
    fontSize: FontSizes.sm,
    color: Colors.white,
    opacity: 0.9,
    marginTop: 2,
  },
  firstWeekCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    ...Shadows.medium,
  },
  firstWeekIcon: {
    opacity: 0.8,
    marginBottom: Spacing.md,
  },
  firstWeekTitle: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.sm,
  },
  firstWeekText: {
    fontSize: FontSizes.md,
    color: Colors.text,
    opacity: 0.7,
    textAlign: 'center',
    lineHeight: 22,
  },
  metrics: {
    gap: Spacing.sm,
  },
  metricCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    ...Shadows.small,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: 'rgba(46, 125, 50, 0.05)',
  },
  metricIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
  },
  metricBody: {
    padding: Spacing.md,
  },
  currentValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  currentValue: {
    fontSize: FontSizes.xxxl,
    fontWeight: '800',
    color: Colors.text,
  },
  unit: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
    opacity: 0.5,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  trendText: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
  },
  previousValueText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
  },
  trendBar: {
    height: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  trendBarFill: {
    height: '100%',
  },
});
