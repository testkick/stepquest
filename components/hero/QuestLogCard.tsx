/**
 * QuestLogCard
 * Parchment-styled quest log showing active zone info and step milestone
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { ParchmentCard } from './ParchmentCard';
import { ZONE_ACCENT } from './WorldBackground';

interface QuestLogCardProps {
  steps: number;
  dailyGoal: number;
  zone: string;
}

const ZONE_DESCRIPTIONS: Record<string, { name: string; lore: string; milestone: string; nextZone: string }> = {
  village: {
    name: 'Starting Village',
    lore: 'Your journey begins in the peaceful hamlet of Fernhollow. The cobblestone paths await your first steps.',
    milestone: 'Reach 1,500 steps to enter the Forest Trail',
    nextZone: 'Forest Trail',
  },
  forest: {
    name: 'Enchanted Forest',
    lore: 'Ancient trees whisper secrets of distant lands. Fireflies guide your path through the emerald canopy.',
    milestone: 'Reach 3,500 steps to scale the Mountain Pass',
    nextZone: 'Mountain Pass',
  },
  mountain: {
    name: 'Mountain Pass',
    lore: 'The air thins as you climb higher. Snow-capped peaks reveal the vast world below.',
    milestone: 'Reach 6,000 steps to discover the Ancient Ruins',
    nextZone: 'Ancient Ruins',
  },
  ruins: {
    name: 'Ancient Ruins',
    lore: 'Crumbling stone columns hold the memory of a forgotten civilization. Mystic runes pulse with dormant power.',
    milestone: 'Reach 8,500 steps to ascend to the Celestial Peak',
    nextZone: 'Celestial Peak',
  },
  celestial: {
    name: 'Celestial Peak',
    lore: 'You have reached the summit of legend. Stars bow to your unwavering determination and iron will.',
    milestone: 'Daily goal reached! Legendary Explorer!',
    nextZone: 'Transcendence',
  },
};

const ZONE_MILESTONES: Record<string, number> = {
  village: 1500,
  forest: 3500,
  mountain: 6000,
  ruins: 8500,
  celestial: 10000,
};

export function QuestLogCard({ steps, dailyGoal, zone }: QuestLogCardProps) {
  const zoneInfo = ZONE_DESCRIPTIONS[zone] || ZONE_DESCRIPTIONS.village;
  const accentColor = ZONE_ACCENT[zone as keyof typeof ZONE_ACCENT] || '#C8A84E';
  const milestone = ZONE_MILESTONES[zone] || dailyGoal;
  const nextMilestoneSteps = Math.max(0, milestone - steps);
  const blinkAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const blink = Animated.loop(
      Animated.sequence([
        Animated.timing(blinkAnim, { toValue: 0.3, duration: 800, useNativeDriver: true }),
        Animated.timing(blinkAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    );
    blink.start();
    return () => blink.stop();
  }, [blinkAnim]);

  return (
    <ParchmentCard style={styles.card} variant="dark">
      {/* Zone title */}
      <View style={styles.zoneHeader}>
        <Animated.View style={[styles.activeDot, { opacity: blinkAnim, backgroundColor: accentColor }]} />
        <Text style={[styles.zoneName, { color: accentColor }]}>{zoneInfo.name}</Text>
      </View>

      {/* Lore text */}
      <Text style={styles.loreText}>{zoneInfo.lore}</Text>

      {/* Divider */}
      <View style={styles.divider}>
        <View style={[styles.dividerLine, { backgroundColor: accentColor + '30' }]} />
        <Text style={[styles.dividerRune, { color: accentColor }]}>⚑</Text>
        <View style={[styles.dividerLine, { backgroundColor: accentColor + '30' }]} />
      </View>

      {/* Next objective */}
      <View style={styles.objectiveRow}>
        <Text style={styles.objectiveLabel}>▶ NEXT OBJECTIVE</Text>
        <Text style={[styles.objectiveText, { color: accentColor }]}>{zoneInfo.milestone}</Text>
      </View>

      {zone !== 'celestial' && (
        <View style={styles.distanceRow}>
          <Text style={styles.distanceLabel}>Steps to {zoneInfo.nextZone}:</Text>
          <Text style={[styles.distanceValue, { color: accentColor }]}>
            {nextMilestoneSteps.toLocaleString()} remaining
          </Text>
        </View>
      )}
    </ParchmentCard>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
  },
  zoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  zoneName: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  loreText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#C8B89A',
    lineHeight: 17,
    paddingHorizontal: 16,
    paddingBottom: 12,
    fontStyle: 'italic',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 10,
    gap: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerRune: {
    fontSize: 10,
  },
  objectiveRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  objectiveLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    color: '#8A7860',
    letterSpacing: 2,
    marginBottom: 4,
  },
  objectiveText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
  },
  distanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 14,
    marginTop: 2,
  },
  distanceLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 10,
    color: '#8A7860',
  },
  distanceValue: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 10,
    fontWeight: '700',
  },
});
