/**
 * StaminaBar
 * Stamina indicator based on daily activity — styled as a health bar in fantasy RPGs
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface StaminaBarProps {
  stamina: number; // 0–100 (percentage of daily goal)
}

function getStaminaLabel(stamina: number): string {
  if (stamina >= 90) return 'LEGENDARY';
  if (stamina >= 70) return 'ENERGIZED';
  if (stamina >= 50) return 'STEADY';
  if (stamina >= 25) return 'WEARY';
  return 'DEPLETED';
}

function getStaminaColors(stamina: number): [string, string] {
  if (stamina >= 70) return ['#4CAF50', '#81C784'];
  if (stamina >= 40) return ['#FF9800', '#FFB74D'];
  return ['#F44336', '#E57373'];
}

export function StaminaBar({ stamina }: StaminaBarProps) {
  const widthAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.7)).current;
  const prevStamina = useRef(-1);

  const clampedStamina = Math.min(100, Math.max(0, stamina));
  const colors = getStaminaColors(clampedStamina);
  const label = getStaminaLabel(clampedStamina);

  useEffect(() => {
    if (prevStamina.current !== clampedStamina) {
      prevStamina.current = clampedStamina;
      Animated.spring(widthAnim, {
        toValue: clampedStamina,
        useNativeDriver: false,
        tension: 40,
        friction: 8,
      }).start();
    }
  }, [clampedStamina, widthAnim]);

  // Pulsing glow for high stamina
  useEffect(() => {
    if (clampedStamina >= 70) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
          Animated.timing(glowAnim, { toValue: 0.6, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [clampedStamina, glowAnim]);

  const barWidth = widthAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  const segments = [0, 25, 50, 75].map((pct) => (
    <View key={pct} style={[styles.segment, { left: `${pct}%` as unknown as number }]} />
  ));

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.labelIcon}>❤️</Text>
        <Text style={styles.labelText}>STAMINA</Text>
        <Animated.View style={[styles.statusPill, { opacity: glowAnim, backgroundColor: colors[0] + '30' }]}>
          <Text style={[styles.statusText, { color: colors[0] }]}>{label}</Text>
        </Animated.View>
        <Text style={styles.valueText}>{Math.round(clampedStamina)}%</Text>
      </View>

      <View style={styles.trackOuter}>
        <View style={styles.trackInner}>
          <Animated.View style={[styles.fill, { width: barWidth }]}>
            <LinearGradient
              colors={colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
            {/* Highlight stripe */}
            <View style={styles.highlight} />
          </Animated.View>
          {/* Segment dividers */}
          {segments}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    gap: 6,
  },
  labelIcon: {
    fontSize: 13,
  },
  labelText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#8A7060',
    letterSpacing: 2,
    fontWeight: '700',
  },
  statusPill: {
    flex: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  statusText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    letterSpacing: 1.5,
    fontWeight: '700',
  },
  valueText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#6A5040',
    fontWeight: '700',
  },
  trackOuter: {
    height: 18,
    backgroundColor: 'rgba(100,70,40,0.2)',
    borderRadius: 9,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(160,120,60,0.3)',
  },
  trackInner: {
    flex: 1,
    position: 'relative',
  },
  fill: {
    height: '100%',
    borderRadius: 9,
    overflow: 'hidden',
    position: 'relative',
  },
  highlight: {
    position: 'absolute',
    top: 2,
    left: 4,
    right: 4,
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 3,
  },
  segment: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(100,70,40,0.25)',
  },
});
