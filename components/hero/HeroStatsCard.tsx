/**
 * HeroStatsCard
 * Profile area showing hero level, total distance, and stamina
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ParchmentCard } from './ParchmentCard';
import { StaminaBar } from './StaminaBar';
import { getLevelTitle } from '@/types/progression';
import { stepsToKm } from '@/constants/theme';

interface HeroStatsCardProps {
  level: number;
  totalSteps: number;
  dailySteps: number;
  dailyGoal: number;
  questsCompleted: number;
  currentStreak: number;
  heroName?: string;
}

function StatPill({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return (
    <View style={[styles.statPill, { borderColor: color + '40' }]}>
      <Text style={styles.statPillIcon}>{icon}</Text>
      <View style={styles.statPillText}>
        <Text style={[styles.statPillValue, { color }]}>{value}</Text>
        <Text style={styles.statPillLabel}>{label}</Text>
      </View>
    </View>
  );
}

export function HeroStatsCard({
  level,
  totalSteps,
  dailySteps,
  dailyGoal,
  questsCompleted,
  currentStreak,
  heroName = 'Adventurer',
}: HeroStatsCardProps) {
  const totalKm = stepsToKm(totalSteps);
  const stamina = Math.min(100, Math.round((dailySteps / dailyGoal) * 100));
  const title = getLevelTitle(level);
  const distanceStr = totalKm >= 1000
    ? `${(totalKm / 1000).toFixed(1)}k km`
    : `${totalKm.toFixed(1)} km`;

  return (
    <ParchmentCard style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={styles.heroName}>{heroName}</Text>
          <Text style={styles.heroTitle}>{title}</Text>
        </View>
        <View style={styles.levelCircle}>
          <Text style={styles.levelNumber}>{level}</Text>
          <Text style={styles.levelLabel}>LEVEL</Text>
        </View>
      </View>

      {/* Divider */}
      <View style={styles.divider}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerRune}>✦</Text>
        <View style={styles.dividerLine} />
      </View>

      {/* Stats row */}
      <View style={styles.statsRow}>
        <StatPill icon="🗺️" label="Distance" value={distanceStr} color="#5A6A3A" />
        <StatPill icon="⚔️" label="Quests" value={String(questsCompleted)} color="#8A5A20" />
        <StatPill icon="🔥" label="Streak" value={`${currentStreak}d`} color="#A03020" />
      </View>

      {/* Divider */}
      <View style={[styles.divider, { marginTop: 14 }]}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerRune}>❤</Text>
        <View style={styles.dividerLine} />
      </View>

      {/* Stamina */}
      <View style={styles.staminaSection}>
        <StaminaBar stamina={stamina} />
        <Text style={styles.staminaSubtext}>
          {dailySteps.toLocaleString()} / {dailyGoal.toLocaleString()} steps today
        </Text>
      </View>
    </ParchmentCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingBottom: 8,
  },
  titleBlock: {
    flex: 1,
  },
  heroName: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 20,
    color: '#3A2510',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  heroTitle: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#7A5A30',
    letterSpacing: 1.2,
    marginTop: 2,
  },
  levelCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#C8A84E',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#C8A84E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 4,
  },
  levelNumber: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 20,
    color: '#FFF',
    fontWeight: '700',
    lineHeight: 22,
  },
  levelLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 8,
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 1.5,
    marginTop: -2,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 4,
    gap: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(160,120,60,0.3)',
  },
  dividerRune: {
    fontSize: 10,
    color: '#C8A84E',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  statPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(100,70,30,0.1)',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: 1,
  },
  statPillIcon: {
    fontSize: 16,
  },
  statPillText: {
    flex: 1,
  },
  statPillValue: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statPillLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 8,
    color: '#8A7060',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  staminaSection: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
  },
  staminaSubtext: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    color: '#9A8070',
    marginTop: 5,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
});
