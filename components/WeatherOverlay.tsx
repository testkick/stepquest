/**
 * ============================================================================
 * 🌦️ WEATHER OVERLAY — Field Journal Atmospheric Effects
 * ============================================================================
 *
 * Renders subtle animated atmospheric effects over the map that reflect
 * the user's real-world weather conditions. All effects maintain the
 * "Field Journal" aesthetic using ink-wash, charcoal, and watercolour
 * visual language.
 *
 * Effects:
 *  - mist     → Drifting ink-wash fog patches (translucent greys)
 *  - rain     → Fine vertical charcoal rain lines with drip animation
 *  - dust     → Swirling sepia particle bloom
 *  - overcast → Slow moving dark watercolour wash
 *  - snow     → Fine white/grey stipple particles
 *  - clear    → Nothing rendered
 */

import React, { useEffect, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
  Text,
} from 'react-native';
import Svg, { Line, G } from 'react-native-svg';
import { WeatherCondition } from '@/services/weatherService';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

// ============================================================================
// MIST OVERLAY
// ============================================================================
// Drifting ink-wash fog patches that slowly move across the map.

function MistOverlay({ intensity = 0.5 }: { intensity?: number }) {
  const patches = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => ({
      id: i,
      x: (i * 0.18 * SCREEN_W) % SCREEN_W,
      y: (i * 0.14 * SCREEN_H) % (SCREEN_H * 0.7),
      width: 100 + (i % 3) * 60,
      height: 40 + (i % 4) * 20,
      opacity: 0.04 + (i % 3) * 0.02,
      driftX: 12 + (i % 3) * 8,
      driftDuration: 8000 + i * 2000,
    }));
  }, []);

  const driftAnims = useRef(patches.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const animations = patches.map((patch, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(driftAnims[i], {
            toValue: 1,
            duration: patch.driftDuration,
            useNativeDriver: true,
          }),
          Animated.timing(driftAnims[i], {
            toValue: 0,
            duration: patch.driftDuration,
            useNativeDriver: true,
          }),
        ])
      )
    );
    animations.forEach((anim, i) => {
      setTimeout(() => anim.start(), i * 1200);
    });
    return () => animations.forEach((a) => a.stop());
  }, [driftAnims, patches]);

  return (
    <View style={[styles.overlayBase, { opacity: intensity }]} pointerEvents="none">
      {patches.map((patch, i) => (
        <Animated.View
          key={patch.id}
          style={[
            styles.mistPatch,
            {
              left: patch.x,
              top: patch.y,
              width: patch.width,
              height: patch.height,
              opacity: patch.opacity / intensity,
              transform: [{
                translateX: driftAnims[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, patch.driftX],
                }),
              }],
            },
          ]}
        />
      ))}
    </View>
  );
}

// ============================================================================
// RAIN OVERLAY
// ============================================================================
// Fine vertical charcoal rain lines that fall diagonally.

interface RainDrop {
  id: number;
  x: number;
  length: number;
  opacity: number;
  duration: number;
  delay: number;
}

function RainOverlay({ intensity = 0.5 }: { intensity?: number }) {
  const drops = useMemo<RainDrop[]>(() => {
    return Array.from({ length: 28 }, (_, i) => ({
      id: i,
      x: (i * (SCREEN_W / 28)) + Math.sin(i * 2.4) * 12,
      length: 16 + (i % 4) * 6,
      opacity: 0.12 + (i % 3) * 0.06,
      duration: 900 + (i % 5) * 200,
      delay: (i * 130) % 1800,
    }));
  }, []);

  const fallAnims = useRef(drops.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const animations = drops.map((drop, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(drop.delay),
          Animated.timing(fallAnims[i], {
            toValue: 1,
            duration: drop.duration,
            useNativeDriver: true,
          }),
          Animated.timing(fallAnims[i], {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      )
    );
    animations.forEach((a) => a.start());
    return () => animations.forEach((a) => a.stop());
  }, [fallAnims, drops]);

  return (
    <View style={[styles.overlayBase, { opacity: intensity * 0.7 }]} pointerEvents="none">
      <Svg width={SCREEN_W} height={SCREEN_H} style={StyleSheet.absoluteFill}>
        {drops.map((drop, i) => (
          <G key={drop.id}>
            <Line
              x1={drop.x}
              y1={0}
              x2={drop.x + 4}
              y2={drop.length}
              stroke="rgba(44, 27, 14, 0.3)"
              strokeWidth="0.8"
              opacity={drop.opacity}
              strokeDasharray={`${drop.length},${SCREEN_H}`}
            />
          </G>
        ))}
      </Svg>
      {/* Animated falling drops layer */}
      {drops.slice(0, 14).map((drop, i) => (
        <Animated.View
          key={`anim-${drop.id}`}
          style={[
            styles.rainDrop,
            {
              left: drop.x,
              width: 0.8,
              height: drop.length,
              opacity: drop.opacity,
              transform: [{
                translateY: fallAnims[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: [-drop.length, SCREEN_H + drop.length],
                }),
              }],
            },
          ]}
        />
      ))}
    </View>
  );
}

// ============================================================================
// DUST OVERLAY
// ============================================================================
// Swirling sepia particles with organic motion.

function DustOverlay({ intensity = 0.5 }: { intensity?: number }) {
  const particles = useMemo(() => {
    return Array.from({ length: 20 }, (_, i) => ({
      id: i,
      x: (i * SCREEN_W) / 20 + Math.sin(i) * 30,
      y: (i * SCREEN_H) / 20 + Math.cos(i) * 20,
      size: 2 + (i % 4),
      opacity: 0.06 + (i % 4) * 0.03,
      duration: 4000 + i * 600,
      delay: i * 300,
    }));
  }, []);

  const particleAnims = useRef(particles.map(() => ({
    x: new Animated.Value(0),
    y: new Animated.Value(0),
  }))).current;

  useEffect(() => {
    const animations = particles.map((p, i) => {
      const dx = Math.sin(i * 1.3) * 40;
      const dy = Math.cos(i * 0.9) * 30;
      return Animated.loop(
        Animated.sequence([
          Animated.delay(p.delay),
          Animated.parallel([
            Animated.timing(particleAnims[i].x, {
              toValue: dx,
              duration: p.duration,
              useNativeDriver: true,
            }),
            Animated.timing(particleAnims[i].y, {
              toValue: dy,
              duration: p.duration,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(particleAnims[i].x, {
              toValue: 0,
              duration: p.duration,
              useNativeDriver: true,
            }),
            Animated.timing(particleAnims[i].y, {
              toValue: 0,
              duration: p.duration,
              useNativeDriver: true,
            }),
          ]),
        ])
      );
    });
    animations.forEach((a) => a.start());
    return () => animations.forEach((a) => a.stop());
  }, [particleAnims, particles]);

  return (
    <View style={[styles.overlayBase, { opacity: intensity }]} pointerEvents="none">
      {particles.map((p, i) => (
        <Animated.View
          key={p.id}
          style={[
            styles.dustParticle,
            {
              left: p.x,
              top: p.y,
              width: p.size,
              height: p.size,
              borderRadius: p.size / 2,
              opacity: p.opacity,
              transform: [
                { translateX: particleAnims[i].x },
                { translateY: particleAnims[i].y },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

// ============================================================================
// OVERCAST OVERLAY
// ============================================================================
// Subtle dark watercolour wash moving slowly across the top.

function OvercastOverlay({ intensity = 0.5 }: { intensity?: number }) {
  const washAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(washAnim, { toValue: 1, duration: 12000, useNativeDriver: true }),
        Animated.timing(washAnim, { toValue: 0, duration: 12000, useNativeDriver: true }),
      ])
    ).start();
    return () => washAnim.stopAnimation();
  }, [washAnim]);

  return (
    <View style={[styles.overlayBase, { opacity: intensity * 0.4 }]} pointerEvents="none">
      <Animated.View
        style={[
          styles.overcastWash,
          {
            transform: [{
              translateX: washAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [-30, 30],
              }),
            }],
          },
        ]}
      />
    </View>
  );
}

// ============================================================================
// SNOW OVERLAY
// ============================================================================
// Fine stipple particles drifting down.

function SnowOverlay({ intensity = 0.5 }: { intensity?: number }) {
  const flakes = useMemo(() => {
    return Array.from({ length: 24 }, (_, i) => ({
      id: i,
      x: (i * SCREEN_W) / 24,
      size: 1.5 + (i % 3) * 0.8,
      opacity: 0.15 + (i % 4) * 0.06,
      duration: 3000 + i * 400,
      delay: (i * 200) % 4000,
      drift: Math.sin(i * 1.8) * 20,
    }));
  }, []);

  const fallAnims = useRef(flakes.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const anims = flakes.map((f, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(f.delay),
          Animated.timing(fallAnims[i], {
            toValue: 1,
            duration: f.duration,
            useNativeDriver: true,
          }),
          Animated.timing(fallAnims[i], {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [fallAnims, flakes]);

  return (
    <View style={[styles.overlayBase, { opacity: intensity }]} pointerEvents="none">
      {flakes.map((f, i) => (
        <Animated.View
          key={f.id}
          style={[
            styles.snowFlake,
            {
              left: f.x,
              width: f.size,
              height: f.size,
              borderRadius: f.size / 2,
              opacity: f.opacity,
              transform: [{
                translateY: fallAnims[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: [-10, SCREEN_H + 10],
                }),
              }, {
                translateX: f.drift,
              }],
            },
          ]}
        />
      ))}
    </View>
  );
}

// ============================================================================
// WEATHER CONDITION LABEL
// ============================================================================

function WeatherLabel({
  description,
  condition,
}: {
  description: string;
  condition: WeatherCondition;
}) {
  if (condition === 'clear') return null;

  const conditionIcons: Record<WeatherCondition, string> = {
    mist: '〰',
    rain: '｜',
    dust: '·',
    overcast: '▪',
    snow: '∗',
    clear: '',
  };

  return (
    <View style={styles.weatherLabel} pointerEvents="none">
      <Text style={styles.weatherLabelText}>
        {conditionIcons[condition]} {description}
      </Text>
    </View>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

interface WeatherOverlayProps {
  condition: WeatherCondition;
  description?: string;
  /** 0-1 intensity multiplier */
  intensity?: number;
  /** Show the weather condition label */
  showLabel?: boolean;
}

export function WeatherOverlay({
  condition,
  description = '',
  intensity = 0.6,
  showLabel = true,
}: WeatherOverlayProps) {
  if (condition === 'clear') return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {condition === 'mist' ? <MistOverlay intensity={intensity} /> : null}
      {condition === 'rain' ? <RainOverlay intensity={intensity} /> : null}
      {condition === 'dust' ? <DustOverlay intensity={intensity} /> : null}
      {condition === 'overcast' ? <OvercastOverlay intensity={intensity} /> : null}
      {condition === 'snow' ? <SnowOverlay intensity={intensity} /> : null}
      {showLabel ? (
        <WeatherLabel description={description} condition={condition} />
      ) : null}
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  overlayBase: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: 'none',
  },

  // Mist
  mistPatch: {
    position: 'absolute',
    borderRadius: 100,
    backgroundColor: 'rgba(180, 170, 155, 0.9)',
  },

  // Rain
  rainDrop: {
    position: 'absolute',
    backgroundColor: 'rgba(44, 27, 14, 0.5)',
  },

  // Dust
  dustParticle: {
    position: 'absolute',
    backgroundColor: '#B8860B',
  },

  // Overcast
  overcastWash: {
    position: 'absolute',
    top: 0,
    left: -30,
    right: -30,
    height: SCREEN_H * 0.4,
    backgroundColor: 'rgba(100, 90, 80, 0.15)',
    borderBottomLeftRadius: SCREEN_W,
    borderBottomRightRadius: SCREEN_W,
  },

  // Snow
  snowFlake: {
    position: 'absolute',
    backgroundColor: 'rgba(220, 215, 205, 0.9)',
  },

  // Label
  weatherLabel: {
    position: 'absolute',
    bottom: 160,
    left: 16,
    backgroundColor: 'rgba(26, 18, 8, 0.55)',
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.25)',
  },
  weatherLabelText: {
    fontSize: 10,
    color: 'rgba(212, 197, 160, 0.85)',
    letterSpacing: 1,
    fontStyle: 'italic',
  },
});
