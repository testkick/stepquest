/**
 * LiquidXPBar
 * Fluid, liquid-animated progress bar for displaying XP progress
 * Uses Reanimated for smooth wave animation
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Defs, ClipPath, Rect } from 'react-native-svg';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const BAR_WIDTH = SCREEN_WIDTH - 64;
const BAR_HEIGHT = 28;

interface LiquidXPBarProps {
  progress: number; // 0–100
  currentXP: number;
  xpForNext: number;
  level: number;
}

// Animated wave using Animated API
function LiquidWave({ progress, color1, color2 }: { progress: number; color1: string; color2: string }) {
  const waveOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(waveOffset, {
        toValue: 1,
        duration: 2200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [waveOffset]);

  const clampedProgress = Math.min(100, Math.max(0, progress));
  const fillWidth = (clampedProgress / 100) * BAR_WIDTH;

  return (
    <View style={[styles.waveContainer, { width: BAR_WIDTH, height: BAR_HEIGHT }]}>
      {/* Base fill */}
      <LinearGradient
        colors={[color1, color2]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.liquidFill, { width: fillWidth }]}
      />
      {/* Wave shimmer overlay */}
      <Animated.View
        style={[
          styles.shimmer,
          {
            width: fillWidth,
            transform: [
              {
                translateX: waveOffset.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-BAR_WIDTH, BAR_WIDTH],
                }),
              },
            ],
          },
        ]}
      >
        <LinearGradient
          colors={['transparent', 'rgba(255,255,255,0.28)', 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

export function LiquidXPBar({ progress, currentXP, xpForNext, level }: LiquidXPBarProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const prevProgress = useRef(progress);

  // Bounce on progress update
  useEffect(() => {
    if (progress !== prevProgress.current) {
      prevProgress.current = progress;
      Animated.sequence([
        Animated.timing(scaleAnim, { toValue: 1.04, duration: 150, useNativeDriver: true }),
        Animated.timing(scaleAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    }
  }, [progress, scaleAnim]);

  return (
    <Animated.View style={[styles.container, { transform: [{ scaleX: scaleAnim }] }]}>
      <View style={styles.labelRow}>
        <Text style={styles.xpLabel}>✦ XP</Text>
        <Text style={styles.xpNumbers}>
          {currentXP.toLocaleString()} / {xpForNext.toLocaleString()}
        </Text>
      </View>

      <View style={styles.barTrack}>
        <LiquidWave progress={progress} color1="#1A6BB5" color2="#3BAAD4" />
        {/* Bubble particles */}
        {progress > 5 && (
          <>
            <BubbleParticle x={(BAR_WIDTH * Math.min(progress, 100)) / 100 * 0.25} delay={0} />
            <BubbleParticle x={(BAR_WIDTH * Math.min(progress, 100)) / 100 * 0.6} delay={700} />
            <BubbleParticle x={(BAR_WIDTH * Math.min(progress, 100)) / 100 * 0.85} delay={1400} />
          </>
        )}
        {/* Percentage marker */}
        {progress > 10 && (
          <View style={[styles.percentageMarker, { left: Math.min((BAR_WIDTH * progress) / 100 - 22, BAR_WIDTH - 44) }]}>
            <Text style={styles.percentageText}>{Math.round(progress)}%</Text>
          </View>
        )}
      </View>

      {/* Level badges */}
      <View style={styles.levelRow}>
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>LVL {level}</Text>
        </View>
        <View style={styles.levelBadge}>
          <Text style={styles.levelBadgeText}>LVL {level + 1}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

function BubbleParticle({ x, delay }: { x: number; delay: number }) {
  const posY = useRef(new Animated.Value(BAR_HEIGHT - 6)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const run = () => {
      posY.setValue(BAR_HEIGHT - 6);
      opacity.setValue(0.7);
      Animated.parallel([
        Animated.timing(posY, { toValue: 2, duration: 1200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.8, duration: 200, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0, duration: 1000, useNativeDriver: true }),
        ]),
      ]).start();
    };

    const timer = setTimeout(() => {
      run();
      const interval = setInterval(run, 1800);
      return () => clearInterval(interval);
    }, delay);

    return () => clearTimeout(timer);
  }, [posY, opacity, delay]);

  return (
    <Animated.View
      style={[
        styles.bubble,
        {
          left: x,
          opacity,
          transform: [{ translateY: posY }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 4,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  xpLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 12,
    color: '#3BAAD4',
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  xpNumbers: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#7BAFD4',
    letterSpacing: 0.5,
  },
  barTrack: {
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    backgroundColor: 'rgba(10,20,40,0.6)',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(59,170,212,0.35)',
    position: 'relative',
  },
  waveContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: 14,
    overflow: 'hidden',
  },
  liquidFill: {
    height: BAR_HEIGHT,
    borderRadius: 14,
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    height: BAR_HEIGHT,
    width: 80,
  },
  percentageMarker: {
    position: 'absolute',
    top: 5,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  percentageText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    color: 'rgba(255,255,255,0.9)',
    letterSpacing: 0.5,
  },
  bubble: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(180,230,255,0.9)',
  },
  levelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  levelBadge: {
    backgroundColor: 'rgba(26,107,181,0.25)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'rgba(59,170,212,0.3)',
  },
  levelBadgeText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 9,
    color: '#7BAFD4',
    letterSpacing: 0.8,
  },
});
