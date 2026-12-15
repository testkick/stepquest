/**
 * Historical Mission Log
 * Campaign-style progress tracking for completed missions
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';
import { CompletedMission } from '@/services/storage';
import { VIBE_CONFIG } from '@/types/mission';
import { formatRelativeDate } from '@/utils/timeFormat';

interface HistoricalMissionLogProps {
  missions: CompletedMission[];
}

const MissionCard: React.FC<{ mission: CompletedMission; index: number }> = ({
  mission,
  index,
}) => {
  const vibeConfig = VIBE_CONFIG[mission.vibe];
  const date = new Date(mission.completedAt);
  const isRecent = Date.now() - date.getTime() < 24 * 60 * 60 * 1000; // Within last 24 hours

  return (
    <View style={styles.missionCard}>
      {/* Timeline connector */}
      {index > 0 && <View style={styles.timelineConnector} />}

      {/* Timeline dot */}
      <View style={[styles.timelineDot, { backgroundColor: vibeConfig.color }]}>
        <View style={styles.timelineDotInner} />
      </View>

      {/* Card content */}
      <View style={styles.cardContent}>
        <LinearGradient
          colors={['rgba(255, 255, 255, 1)', 'rgba(245, 245, 220, 0.3)']}
          style={styles.cardGradient}
        >
          {/* Badge */}
          <View style={styles.cardBadges}>
            <View
              style={[
                styles.vibeBadge,
                { backgroundColor: `${vibeConfig.color}20` },
              ]}
            >
              <Text style={styles.vibeEmoji}>{vibeConfig.emoji}</Text>
              <Text style={[styles.vibeText, { color: vibeConfig.color }]}>
                {vibeConfig.label}
              </Text>
            </View>
            {isRecent && (
              <View style={styles.recentBadge}>
                <Ionicons name="sparkles" size={12} color="#FFD700" />
                <Text style={styles.recentText}>New</Text>
              </View>
            )}
          </View>

          {/* Title */}
          <Text style={styles.missionTitle} numberOfLines={2}>
            {mission.title}
          </Text>

          {/* Metrics row */}
          <View style={styles.metricsRow}>
            <View style={styles.metric}>
              <Ionicons name="footsteps" size={16} color={Colors.primary} />
              <Text style={styles.metricValue}>
                {mission.stepsCompleted.toLocaleString()}
              </Text>
              <Text style={styles.metricLabel}>steps</Text>
            </View>

            <View style={styles.metricDivider} />

            <View style={styles.metric}>
              <Ionicons name="time-outline" size={16} color={Colors.accent} />
              <Text style={styles.metricValue}>{mission.durationMinutes}</Text>
              <Text style={styles.metricLabel}>min</Text>
            </View>

            <View style={styles.metricDivider} />

            <View style={styles.metric}>
              <Ionicons name="navigate" size={16} color={Colors.primary} />
              <Text style={styles.metricValue}>
                {((mission.stepsCompleted * 0.000762)).toFixed(1)}
              </Text>
              <Text style={styles.metricLabel}>km</Text>
            </View>
          </View>

          {/* Timestamp */}
          <View style={styles.timestampRow}>
            <Ionicons name="calendar-outline" size={14} color={Colors.text} />
            <Text style={styles.timestamp}>
              {formatRelativeDate(mission.completedAt)}
            </Text>
          </View>
        </LinearGradient>
      </View>
    </View>
  );
};

export const HistoricalMissionLog: React.FC<HistoricalMissionLogProps> = ({
  missions,
}) => {
  if (missions.length === 0) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Ionicons name="book" size={20} color={Colors.white} />
          </View>
          <Text style={styles.headerTitle}>Mission Campaign</Text>
        </View>

        <View style={styles.emptyState}>
          <Ionicons
            name="map-outline"
            size={48}
            color={Colors.primary}
            style={styles.emptyIcon}
          />
          <Text style={styles.emptyTitle}>No Missions This Week</Text>
          <Text style={styles.emptySubtitle}>
            Complete quests to build your campaign log
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name="book" size={20} color={Colors.white} />
        </View>
        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>Mission Campaign</Text>
          <Text style={styles.headerSubtitle}>
            {missions.length} {missions.length === 1 ? 'quest' : 'quests'} completed
          </Text>
        </View>
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>7 Days</Text>
        </View>
      </View>

      {/* Timeline */}
      <View style={styles.timeline}>
        {missions.map((mission, index) => (
          <MissionCard key={mission.id} mission={mission} index={index} />
        ))}
      </View>

      {/* Footer stats */}
      <View style={styles.footer}>
        <View style={styles.footerStat}>
          <Text style={styles.footerStatValue}>
            {missions.reduce((sum, m) => sum + m.stepsCompleted, 0).toLocaleString()}
          </Text>
          <Text style={styles.footerStatLabel}>Total Steps</Text>
        </View>
        <View style={styles.footerStatDivider} />
        <View style={styles.footerStat}>
          <Text style={styles.footerStatValue}>
            {missions.reduce((sum, m) => sum + m.durationMinutes, 0)}
          </Text>
          <Text style={styles.footerStatLabel}>Total Minutes</Text>
        </View>
        <View style={styles.footerStatDivider} />
        <View style={styles.footerStat}>
          <Text style={styles.footerStatValue}>
            {missions.reduce((sum, m) => sum + (m.stepsCompleted * 0.000762), 0).toFixed(1)}
          </Text>
          <Text style={styles.footerStatLabel}>Total Km</Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    ...Shadows.medium,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: 'rgba(46, 125, 50, 0.05)',
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(46, 125, 50, 0.1)',
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  headerSubtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    marginTop: 2,
  },
  headerBadge: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  headerBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.white,
  },
  timeline: {
    padding: Spacing.md,
    paddingTop: Spacing.lg,
  },
  missionCard: {
    flexDirection: 'row',
    marginBottom: Spacing.lg,
    position: 'relative',
  },
  timelineConnector: {
    position: 'absolute',
    left: 15,
    top: -Spacing.lg,
    width: 2,
    height: Spacing.lg,
    backgroundColor: 'rgba(46, 125, 50, 0.2)',
  },
  timelineDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm,
    zIndex: 1,
  },
  timelineDotInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.white,
  },
  cardContent: {
    flex: 1,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    ...Shadows.small,
  },
  cardGradient: {
    padding: Spacing.md,
  },
  cardBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  vibeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  vibeEmoji: {
    fontSize: 12,
  },
  vibeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
  },
  recentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  recentText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: '#FFD700',
  },
  missionTitle: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.sm,
    lineHeight: 20,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    marginBottom: Spacing.sm,
  },
  metric: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  metricValue: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  metricLabel: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.5,
  },
  metricDivider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  timestampRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timestamp: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: 'rgba(46, 125, 50, 0.05)',
    borderTopWidth: 2,
    borderTopColor: 'rgba(46, 125, 50, 0.1)',
  },
  footerStat: {
    flex: 1,
    alignItems: 'center',
  },
  footerStatValue: {
    fontSize: FontSizes.xl,
    fontWeight: '800',
    color: Colors.primary,
  },
  footerStatLabel: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.6,
    marginTop: 2,
  },
  footerStatDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  emptyState: {
    alignItems: 'center',
    padding: Spacing.xxl,
  },
  emptyIcon: {
    opacity: 0.3,
    marginBottom: Spacing.md,
  },
  emptyTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: Spacing.xs,
  },
  emptySubtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    textAlign: 'center',
  },
});
