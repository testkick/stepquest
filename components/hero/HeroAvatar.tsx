/**
 * HeroAvatar
 * Central hero avatar with animated level aura and zone-based appearance
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Defs, RadialGradient, Stop, G, Ellipse } from 'react-native-svg';

interface HeroAvatarProps {
  level: number;
  zone: string;
  steps: number;
}

// Emoji-based hero icons per zone
const ZONE_ICONS: Record<string, string> = {
  village:   '🧙',
  forest:    '🌿',
  mountain:  '⛰️',
  ruins:     '🏛️',
  celestial: '✨',
};

const ZONE_AURA_COLORS: Record<string, [string, string]> = {
  village:   ['#C8A84E', '#E8D48B'],
  forest:    ['#3A7A3A', '#7BC67A'],
  mountain:  ['#5A8AB5', '#8AB5D4'],
  ruins:     ['#C8601A', '#E89050'],
  celestial: ['#7C3AED', '#C084FC'],
};

export function HeroAvatar({ level, zone, steps }: HeroAvatarProps) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.6)).current;

  const auraColors = ZONE_AURA_COLORS[zone] || ZONE_AURA_COLORS.village;
  const heroIcon = ZONE_ICONS[zone] || '🧙';

  useEffect(() => {
    // Gentle breathing pulse
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.06, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    pulse.start();

    // Slow orbit rotation for aura ring
    const rotate = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    rotate.start();

    // Glow pulse
    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0.55, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    glow.start();

    return () => {
      pulse.stop();
      rotate.stop();
      glow.stop();
    };
  }, [pulseAnim, rotateAnim, glowAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={styles.container}>
      {/* Outer glow ring */}
      <Animated.View style={[styles.outerGlow, { opacity: glowAnim }]}>
        <LinearGradient
          colors={[auraColors[0] + '30', auraColors[1] + '10', 'transparent']}
          style={styles.glowGradient}
          start={{ x: 0.5, y: 0.5 }}
          end={{ x: 0, y: 0 }}
        />
      </Animated.View>

      {/* Rotating orbit ring */}
      <Animated.View style={[styles.orbitRing, { transform: [{ rotate: spin }] }]}>
        <Svg width={120} height={120} viewBox="0 0 120 120">
          <Defs>
            <RadialGradient id="orbitGrad" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={auraColors[0]} stopOpacity="0.6" />
              <Stop offset="100%" stopColor={auraColors[0]} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          {/* Dotted orbit */}
          {[...Array(12)].map((_, i) => {
            const angle = (i / 12) * Math.PI * 2;
            const r = 52;
            const cx = 60 + r * Math.cos(angle);
            const cy = 60 + r * Math.sin(angle);
            return (
              <Circle
                key={i}
                cx={cx}
                cy={cy}
                r={i % 3 === 0 ? 3 : 1.8}
                fill={auraColors[i % 2 === 0 ? 0 : 1]}
                opacity={i % 3 === 0 ? 0.9 : 0.5}
              />
            );
          })}
        </Svg>
      </Animated.View>

      {/* Main avatar circle with pulse */}
      <Animated.View style={[styles.avatarWrapper, { transform: [{ scale: pulseAnim }] }]}>
        <LinearGradient
          colors={[auraColors[0] + 'AA', auraColors[1] + '66']}
          style={styles.avatarBorder}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <LinearGradient
            colors={['#2A1E10', '#1A1208']}
            style={styles.avatarInner}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Text style={styles.heroEmoji}>{heroIcon}</Text>
          </LinearGradient>
        </LinearGradient>
      </Animated.View>

      {/* Level badge */}
      <View style={[styles.levelBadge, { backgroundColor: auraColors[0] }]}>
        <Text style={styles.levelText}>LVL {level}</Text>
      </View>

      {/* Steps badge */}
      <View style={styles.stepsBadge}>
        <Text style={styles.stepsText}>⚡ {steps.toLocaleString()} steps</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 130,
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerGlow: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    overflow: 'hidden',
  },
  glowGradient: {
    flex: 1,
    borderRadius: 65,
  },
  orbitRing: {
    position: 'absolute',
    width: 120,
    height: 120,
    top: 4,
    alignSelf: 'center',
  },
  avatarWrapper: {
    width: 88,
    height: 88,
    borderRadius: 44,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBorder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInner: {
    flex: 1,
    width: '100%',
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEmoji: {
    fontSize: 40,
  },
  levelBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 4,
  },
  levelText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 10,
    color: '#FFF',
    fontWeight: '700',
    letterSpacing: 1,
  },
  stepsBadge: {
    position: 'absolute',
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.4)',
  },
  stepsText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    color: '#C8A84E',
    letterSpacing: 0.5,
  },
});
