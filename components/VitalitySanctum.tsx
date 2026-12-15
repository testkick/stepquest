/**
 * ============================================================================
 * ⚙️ VITALITY SANCTUM — Full-screen Immersive Health Dashboard
 * ============================================================================
 *
 * A steampunk-themed full-screen overlay presenting:
 *  - Grand Ledger: Distance Traversed + Vitality Earned (XP) with circular gauges
 *  - Connection Oracle: HealthKit + Location status with mechanical icons
 *  - Recalibration Chamber: Manual sync / permission re-trigger
 *  - Weekly Vitality Chart: 7-day charcoal bar graph
 *  - Lore Snippets: Randomized narrative elements
 *  - Weather Overlays: Atmospheric effects reflecting local weather
 *  - Mechanical shutter open/close animation
 *  - Animated brass gears in corners
 *  - Haptics: heavy open, light tick per 1000 steps
 */

import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Platform,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { usePermissionStatus } from '@/hooks/usePermissionStatus';
import { useHealth } from '@/hooks/useHealth';
import { fetchWeather, WeatherCondition } from '@/services/weatherService';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

// ============================================================================
// DESIGN TOKENS
// ============================================================================
const S = {
  obsidian: '#0d0b08',
  charcoal: '#1a1510',
  parchment: '#e8d8b8',
  parchmentDim: '#b0a088',
  brass: '#C8A84E',
  brassLight: '#e8c870',
  brassDark: '#8a6e2e',
  copperGlow: 'rgba(200, 168, 78, 0.18)',
  healthRed: '#e05050',
  locationBlue: '#5AC8FA',
  activeGreen: '#4CD964',
  warningAmber: '#FF9500',
  textMuted: '#7a6a50',
} as const;

// ============================================================================
// LORE SNIPPETS
// ============================================================================
const LORE_SNIPPETS = [
  'The body is a compass — every step narrows the distance between self and destiny.',
  'The Sanctum records all traversals. What is measured becomes legend.',
  'Vitality Earned is not currency; it is memory crystallised into will.',
  'Each heartbeat is a message sealed in brass, delivered to tomorrow.',
  'The Oracle has spoken: your sinew and breath are your greatest relics.',
  'In the ledger of locomotion, no step is forgotten. Walk boldly.',
  'Calibration is not weakness — it is the precision of the determined.',
  'The gears of your physiology turn in concert with the great machine of the world.',
  'Distance traversed is distance remembered. The body keeps the score.',
  'Those who recalibrate often discover they were never truly lost.',
];

// ============================================================================
// ANIMATED BRASS GEAR
// ============================================================================
interface GearProps {
  size: number;
  style?: object;
  direction?: 1 | -1;
  speed?: number;
  opacity?: number;
}

function BrassGear({ size, style, direction = 1, speed = 12000, opacity = 0.12 }: GearProps) {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const spin = Animated.loop(
      Animated.timing(rotation, {
        toValue: direction,
        duration: speed,
        useNativeDriver: true,
      })
    );
    spin.start();
    return () => spin.stop();
  }, [rotation, direction, speed]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', `${direction * 360}deg`],
  });

  // Draw gear teeth as a circle with notches via border approach
  const teeth = 8;
  const toothSize = size * 0.12;

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          opacity,
          transform: [{ rotate }],
        },
        style,
      ]}
    >
      {/* Gear body */}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: S.brass,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'transparent',
        }}
      >
        {/* Inner circle */}
        <View
          style={{
            width: size * 0.45,
            height: size * 0.45,
            borderRadius: (size * 0.45) / 2,
            borderWidth: 1.5,
            borderColor: S.brass,
          }}
        />
        {/* Spokes */}
        {Array.from({ length: 4 }).map((_, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: size * 0.55,
              height: 1.5,
              backgroundColor: S.brass,
              transform: [{ rotate: `${i * 45}deg` }],
            }}
          />
        ))}
      </View>
      {/* Gear teeth */}
      {Array.from({ length: teeth }).map((_, i) => {
        const angle = (i / teeth) * Math.PI * 2;
        const r = size / 2;
        const tx = Math.cos(angle) * r;
        const ty = Math.sin(angle) * r;
        return (
          <View
            key={`tooth-${i}`}
            style={{
              position: 'absolute',
              width: toothSize,
              height: toothSize,
              borderRadius: 2,
              backgroundColor: S.brass,
              left: size / 2 - toothSize / 2 + tx,
              top: size / 2 - toothSize / 2 + ty,
            }}
          />
        );
      })}
    </Animated.View>
  );
}

// ============================================================================
// CIRCULAR GAUGE
// ============================================================================
interface CircularGaugeProps {
  value: number;    // 0-1
  size: number;
  color: string;
  label: string;
  displayValue: string;
  unit: string;
}

function CircularGauge({ value, size, color, label, displayValue, unit }: CircularGaugeProps) {
  const breathScale = useRef(new Animated.Value(1)).current;
  const clampedValue = Math.min(1, Math.max(0, value));

  // Breathing animation
  useEffect(() => {
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(breathScale, { toValue: 1.025, duration: 2200, useNativeDriver: true }),
        Animated.timing(breathScale, { toValue: 0.975, duration: 2200, useNativeDriver: true }),
      ])
    );
    breathe.start();
    return () => breathe.stop();
  }, [breathScale]);

  const radius = (size - 12) / 2;
  const startAngle = 120; // degrees (300° sweep, 60° gap at bottom)

  return (
    <Animated.View
      style={[
        styles.gaugeContainer,
        { width: size, height: size, transform: [{ scale: breathScale }] },
      ]}
    >
      {/* Outer track */}
      <View
        style={[
          styles.gaugeTrack,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: `${color}22`,
          },
        ]}
      />
      {/* Arc fill — rendered as segments */}
      <View style={[StyleSheet.absoluteFillObject, { borderRadius: size / 2, overflow: 'hidden' }]}>
        {Array.from({ length: 30 }).map((_, i) => {
          const segAngle = startAngle + (i / 30) * 300;
          const isActive = i / 30 <= clampedValue;
          if (!isActive) return null;
          const rad = (segAngle * Math.PI) / 180;
          const cx = size / 2;
          const cy = size / 2;
          const r = radius;
          const x = cx + r * Math.cos(rad);
          const y = cy + r * Math.sin(rad);
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                width: 4,
                height: 4,
                borderRadius: 2,
                backgroundColor: color,
                left: x - 2,
                top: y - 2,
                opacity: 0.85,
              }}
            />
          );
        })}
      </View>
      {/* Tick marks */}
      {Array.from({ length: 10 }).map((_, i) => {
        const tickAngle = startAngle + (i / 9) * 300;
        const rad = (tickAngle * Math.PI) / 180;
        const outerR = size / 2 - 2;
        const x1 = size / 2 + outerR * Math.cos(rad);
        const y1 = size / 2 + outerR * Math.sin(rad);
        return (
          <View
            key={`tick-${i}`}
            style={{
              position: 'absolute',
              width: 2,
              height: 6,
              backgroundColor: `${color}55`,
              left: x1 - 1,
              top: y1 - 3,
              transform: [{ rotate: `${tickAngle}deg` }],
            }}
          />
        );
      })}
      {/* Center content */}
      <View style={styles.gaugeCenterContent}>
        <Text style={[styles.gaugeValue, { color }]}>{displayValue}</Text>
        <Text style={styles.gaugeUnit}>{unit}</Text>
        <Text style={styles.gaugeLabel}>{label}</Text>
      </View>
    </Animated.View>
  );
}

// ============================================================================
// WEEKLY BAR CHART
// ============================================================================
interface WeeklyChartProps {
  data: { date: string; steps: number; distance: number }[];
}

function WeeklyChart({ data }: WeeklyChartProps) {
  const maxSteps = Math.max(...data.map(d => d.steps), 1000);

  const dayLabels = data.map(d => {
    const date = new Date(d.date);
    return ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][date.getDay()];
  });

  // Staggered bar entrance animations
  const barAnims = useRef(
    data.map(() => new Animated.Value(0))
  ).current;

  useEffect(() => {
    const anims = barAnims.map((anim, i) =>
      Animated.timing(anim, {
        toValue: 1,
        duration: 500,
        delay: i * 60,
        useNativeDriver: false,
      })
    );
    Animated.parallel(anims).start();
  }, [barAnims]);

  const today = new Date().getDay();
  const BAR_H = 80;

  return (
    <View style={styles.chartContainer}>
      <View style={styles.chartInner}>
        {data.map((day, i) => {
          const ratio = day.steps / maxSteps;
          const isToday = (new Date(day.date).getDay()) === today && i === data.length - 1;
          const barColor = isToday ? S.brass : S.parchmentDim;

          const animatedHeight = barAnims[i].interpolate({
            inputRange: [0, 1],
            outputRange: [0, Math.max(4, ratio * BAR_H)],
          });

          return (
            <View key={i} style={styles.chartBar}>
              <View style={[styles.chartBarTrack, { height: BAR_H }]}>
                {/* Sketch guidelines */}
                {[0.25, 0.5, 0.75, 1.0].map(level => (
                  <View
                    key={level}
                    style={{
                      position: 'absolute',
                      bottom: level * BAR_H,
                      left: 0,
                      right: 0,
                      height: 0.5,
                      backgroundColor: 'rgba(200,168,78,0.08)',
                    }}
                  />
                ))}
                <Animated.View
                  style={[
                    styles.chartBarFill,
                    {
                      height: animatedHeight,
                      backgroundColor: barColor,
                      opacity: isToday ? 0.9 : 0.45,
                      borderColor: isToday ? S.brass : 'transparent',
                      borderWidth: isToday ? 0.5 : 0,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.chartDayLabel,
                  { color: isToday ? S.brass : S.textMuted },
                ]}
              >
                {dayLabels[i]}
              </Text>
              {day.steps > 0 ? (
                <Text style={styles.chartStepLabel}>
                  {day.steps >= 1000
                    ? `${(day.steps / 1000).toFixed(1)}k`
                    : `${day.steps}`}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

// ============================================================================
// WEATHER SANCTUM OVERLAY (atmospheric ambiance)
// ============================================================================
function SanctumWeatherLayer({ condition }: { condition: WeatherCondition }) {
  const mistOpacity = useRef(new Animated.Value(0)).current;
  const rainOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (condition === 'mist') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(mistOpacity, { toValue: 0.08, duration: 3000, useNativeDriver: true }),
          Animated.timing(mistOpacity, { toValue: 0.03, duration: 3000, useNativeDriver: true }),
        ])
      ).start();
    } else if (condition === 'rain') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(rainOpacity, { toValue: 0.06, duration: 400, useNativeDriver: true }),
          Animated.timing(rainOpacity, { toValue: 0.02, duration: 400, useNativeDriver: true }),
        ])
      ).start();
    }
  }, [condition, mistOpacity, rainOpacity]);

  if (condition === 'mist') {
    return (
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: '#b0c8e0', opacity: mistOpacity, pointerEvents: 'none' },
        ]}
        pointerEvents="none"
      />
    );
  }

  if (condition === 'rain') {
    return (
      <>
        {Array.from({ length: 20 }).map((_, i) => (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: (i / 20) * SCREEN_W,
              top: -20,
              width: 1,
              height: SCREEN_H + 40,
              backgroundColor: '#7090a8',
              opacity: rainOpacity,
            }}
          />
        ))}
      </>
    );
  }

  if (condition === 'snow') {
    return (
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        {Array.from({ length: 30 }).map((_, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: ((i * 137) % SCREEN_W),
              top: ((i * 97) % SCREEN_H),
              width: 2,
              height: 2,
              borderRadius: 1,
              backgroundColor: '#e8e8e8',
              opacity: 0.12,
            }}
          />
        ))}
      </View>
    );
  }

  if (condition === 'overcast') {
    return (
      <View
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: '#2a2a3a', opacity: 0.06 },
        ]}
        pointerEvents="none"
      />
    );
  }

  return null;
}

// ============================================================================
// SHUTTER PANEL (mechanical plate animation)
// ============================================================================
interface ShutterProps {
  anim: Animated.Value;
  side: 'left' | 'right' | 'top' | 'bottom';
}

function ShutterPanel({ anim, side }: ShutterProps) {
  const isHorizontal = side === 'left' || side === 'right';
  const size = isHorizontal ? SCREEN_W / 2 + 10 : SCREEN_H / 2 + 10;

  const translateX = isHorizontal
    ? anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, side === 'left' ? -size : size],
      })
    : undefined;

  const translateY = !isHorizontal
    ? anim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, side === 'top' ? -size : size],
      })
    : undefined;

  const transform = [];
  if (translateX) transform.push({ translateX });
  if (translateY) transform.push({ translateY });

  const posStyle = isHorizontal
    ? {
        width: size,
        height: SCREEN_H,
        top: 0,
        [side]: 0,
      }
    : {
        width: SCREEN_W,
        height: size,
        left: 0,
        [side]: 0,
      };

  return (
    <Animated.View
      style={[
        styles.shutterPanel,
        posStyle,
        { transform },
      ]}
      pointerEvents="none"
    >
      <LinearGradient
        colors={
          side === 'left'
            ? ['#2e2210', '#4a3820', '#1e160a']
            : side === 'right'
            ? ['#1e160a', '#4a3820', '#2e2210']
            : side === 'top'
            ? ['#2e2210', '#4a3820', '#1e160a']
            : ['#1e160a', '#4a3820', '#2e2210']
        }
        start={{ x: 0, y: 0 }}
        end={isHorizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      {/* Rivets */}
      {Array.from({ length: isHorizontal ? 4 : 3 }).map((_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: S.brass,
            opacity: 0.6,
            ...(isHorizontal
              ? {
                  top: 20 + i * (SCREEN_H / 5),
                  left: side === 'left' ? size - 16 : 8,
                }
              : {
                  left: 20 + i * (SCREEN_W / 4),
                  top: side === 'top' ? size - 16 : 8,
                }),
          }}
        />
      ))}
    </Animated.View>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================
interface VitalitySanctumProps {
  isVisible: boolean;
  onClose: () => void;
  userLocation?: { latitude: number; longitude: number } | null;
  totalXP?: number;
  currentLevel?: number;
}

export function VitalitySanctum({
  isVisible,
  onClose,
  userLocation,
  totalXP = 0,
  currentLevel = 1,
}: VitalitySanctumProps) {
  const insets = useSafeAreaInsets();
  const { health, location, isPending, isChecking, recheck } = usePermissionStatus();
  const { metrics, isSyncing, requestAuthorization, syncData } = useHealth();

  const [weather, setWeather] = useState<WeatherCondition>('clear');
  const [weatherDescription, setWeatherDescription] = useState('');
  const [loreIndex] = useState(() => Math.floor(Math.random() * LORE_SNIPPETS.length));
  const [stepHapticRef] = useState({ lastThousand: 0 });

  // Shutter animations — 4 panels
  const shutterAnim = useRef(new Animated.Value(0)).current;
  // Content fade
  const contentAnim = useRef(new Animated.Value(0)).current;

  // ── Fetch weather on mount/location change ──────────────────────────────────
  useEffect(() => {
    if (!userLocation) return;
    fetchWeather(userLocation.latitude, userLocation.longitude)
      .then(w => {
        if (w) {
          setWeather(w.condition);
          setWeatherDescription(w.description);
        }
      })
      .catch(() => {});
  }, [userLocation]);

  // ── Step haptic — light tick per 1000 steps ─────────────────────────────────
  useEffect(() => {
    if (!metrics) return;
    const steps = metrics.today.steps;
    const thousand = Math.floor(steps / 1000);
    if (thousand > stepHapticRef.lastThousand) {
      stepHapticRef.lastThousand = thousand;
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    }
  }, [metrics, stepHapticRef]);

  // ── Open/Close shutter animation ────────────────────────────────────────────
  useEffect(() => {
    if (isVisible) {
      // Shutters slide open, then content fades in
      shutterAnim.setValue(0);
      contentAnim.setValue(0);
      Animated.sequence([
        Animated.spring(shutterAnim, {
          toValue: 1,
          tension: 55,
          friction: 10,
          useNativeDriver: true,
        }),
        Animated.timing(contentAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      // Content fades, shutters close
      Animated.sequence([
        Animated.timing(contentAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.spring(shutterAnim, {
          toValue: 0,
          tension: 60,
          friction: 12,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isVisible, shutterAnim, contentAnim]);

  const handleClose = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }
    onClose();
  }, [onClose]);

  const handleRecalibrate = useCallback(async () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    recheck();
    if (!health) {
      await requestAuthorization();
    } else {
      await syncData();
    }
  }, [health, recheck, requestAuthorization, syncData]);

  // ── Computed values ─────────────────────────────────────────────────────────
  const todaySteps = metrics?.today.steps ?? 0;
  const todayDistanceKm = metrics?.today.distance ?? 0;

  // Distance gauge: 0–10 km max
  const distanceRatio = Math.min(todayDistanceKm / 10, 1);
  // XP gauge: 0–1000 per session approximation
  const xpRatio = Math.min((totalXP % 1000) / 1000, 1);

  const formatDistance = (km: number) => {
    if (km >= 1) return km.toFixed(2);
    return (km * 1000).toFixed(0);
  };
  const distanceUnit = todayDistanceKm >= 1 ? 'km' : 'm';
  const displayDistance = formatDistance(todayDistanceKm);

  // Pad weekly history
  const chartData = useMemo(() => {
    const history = metrics?.weeklyHistory ?? [];
    if (history.length >= 7) return history.slice(-7);
    const now = new Date();
    const padded = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (6 - i));
      const found = history.find(w => {
        const wd = new Date(w.date);
        return wd.toDateString() === d.toDateString();
      });
      return found ?? { date: d.toISOString(), steps: 0, distance: 0, calories: 0 };
    });
    return padded;
  }, [metrics]);

  if (!isVisible) return null;

  return (
    <Modal
      visible={isVisible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      {/* Full-screen obsidian background */}
      <View style={styles.fullScreen}>
        {/* Deep obsidian + parchment texture base */}
        <LinearGradient
          colors={['#0d0b08', '#151008', '#1a1408', '#0f0d0a']}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />

        {/* Parchment texture vignette */}
        <View style={styles.parchmentTexture} pointerEvents="none" />

        {/* Corner vignette */}
        <LinearGradient
          colors={['rgba(200,168,78,0.06)', 'transparent', 'rgba(200,168,78,0.03)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
          pointerEvents="none"
        />

        {/* Weather atmospheric layer */}
        <SanctumWeatherLayer condition={weather} />

        {/* ── BRASS GEARS — corners ──────────────────────────────────────── */}
        <BrassGear
          size={90}
          style={{ position: 'absolute', top: -22, left: -22 }}
          direction={1}
          speed={16000}
          opacity={0.14}
        />
        <BrassGear
          size={70}
          style={{ position: 'absolute', top: -10, right: -10 }}
          direction={-1}
          speed={12000}
          opacity={0.12}
        />
        <BrassGear
          size={80}
          style={{ position: 'absolute', bottom: -20, left: -20 }}
          direction={-1}
          speed={18000}
          opacity={0.12}
        />
        <BrassGear
          size={60}
          style={{ position: 'absolute', bottom: -10, right: -10 }}
          direction={1}
          speed={14000}
          opacity={0.10}
        />

        {/* ── SHUTTER PANELS ─────────────────────────────────────────────── */}
        <ShutterPanel anim={shutterAnim} side="left" />
        <ShutterPanel anim={shutterAnim} side="right" />
        <ShutterPanel anim={shutterAnim} side="top" />
        <ShutterPanel anim={shutterAnim} side="bottom" />

        {/* ── MAIN CONTENT (fades in after shutters open) ─────────────────── */}
        <Animated.View
          style={[styles.contentWrapper, { opacity: contentAnim }]}
        >
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {/* ── HEADER ─────────────────────────────────────────────────── */}
            <View style={styles.header}>
              <View style={styles.headerTitleWrap}>
                <Ionicons name="shield" size={16} color={S.brass} style={{ marginRight: 8 }} />
                <Text style={styles.headerTitle}>VITALITY SANCTUM</Text>
                <Ionicons name="shield" size={16} color={S.brass} style={{ marginLeft: 8 }} />
              </View>
              <Text style={styles.headerSubtitle}>
                {weatherDescription ? `The Oracle reads: ${weatherDescription}` : 'The Grand Ledger of the Wanderer'}
              </Text>
              <View style={styles.headerDivider} />
            </View>

            {/* ── GRAND LEDGER — Circular Gauges ─────────────────────────── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>⚙ THE GRAND LEDGER</Text>
              <View style={styles.gaugesRow}>
                <View style={styles.gaugeWrap}>
                  <CircularGauge
                    value={distanceRatio}
                    size={140}
                    color={S.locationBlue}
                    label="DISTANCE"
                    displayValue={displayDistance}
                    unit={distanceUnit}
                  />
                  <Text style={styles.gaugeSub}>Traversed Today</Text>
                </View>
                <View style={styles.gaugeWrap}>
                  <CircularGauge
                    value={xpRatio}
                    size={140}
                    color={S.brass}
                    label="VITALITY XP"
                    displayValue={totalXP.toLocaleString()}
                    unit="xp"
                  />
                  <Text style={styles.gaugeSub}>Earned Total</Text>
                </View>
              </View>
              {/* Steps readout */}
              <View style={styles.stepsReadout}>
                <Ionicons name="walk" size={14} color={S.parchmentDim} />
                <Text style={styles.stepsText}>
                  {todaySteps.toLocaleString()} steps today
                </Text>
                {isSyncing ? (
                  <Text style={[styles.stepsText, { color: S.brass, marginLeft: 8 }]}>
                    ⚙ Syncing…
                  </Text>
                ) : null}
              </View>
            </View>

            {/* ── WEEKLY VITALITY CHART ──────────────────────────────────── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>📊 WEEKLY VITALITY RECORD</Text>
              <View style={styles.sectionCard}>
                <WeeklyChart data={chartData} />
                <Text style={styles.chartFootnote}>
                  Charcoal sketch — 7-day activity ledger
                </Text>
              </View>
            </View>

            {/* ── CONNECTION ORACLE ─────────────────────────────────────── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>🔮 CONNECTION ORACLE</Text>
              <View style={styles.sectionCard}>
                {/* HealthKit row */}
                <View style={styles.oracleRow}>
                  <View style={[
                    styles.oracleIconWrap,
                    { borderColor: health ? `${S.healthRed}55` : `${S.warningAmber}55` },
                    { backgroundColor: health ? `${S.healthRed}18` : `${S.warningAmber}18` },
                  ]}>
                    <Ionicons
                      name={health ? 'heart' : 'heart-dislike'}
                      size={20}
                      color={health ? S.healthRed : S.warningAmber}
                    />
                  </View>
                  <View style={styles.oracleTextWrap}>
                    <Text style={styles.oracleName}>HealthKit Oracle</Text>
                    <Text style={[
                      styles.oracleStatus,
                      { color: health ? S.activeGreen : S.warningAmber },
                    ]}>
                      {isPending || isChecking
                        ? '⚙ Consulting Oracle…'
                        : health
                        ? '✦ Active — Vitality flows freely'
                        : '⚠ Needs Recalibration'}
                    </Text>
                  </View>
                  <View style={[
                    styles.oracleLight,
                    { backgroundColor: health ? S.activeGreen : S.warningAmber },
                  ]} />
                </View>

                <View style={styles.oracleDivider} />

                {/* Location row */}
                <View style={styles.oracleRow}>
                  <View style={[
                    styles.oracleIconWrap,
                    { borderColor: location ? `${S.locationBlue}55` : `${S.warningAmber}55` },
                    { backgroundColor: location ? `${S.locationBlue}18` : `${S.warningAmber}18` },
                  ]}>
                    <Ionicons
                      name={location ? 'compass' : 'compass-outline'}
                      size={20}
                      color={location ? S.locationBlue : S.warningAmber}
                    />
                  </View>
                  <View style={styles.oracleTextWrap}>
                    <Text style={styles.oracleName}>Compass Needle</Text>
                    <Text style={[
                      styles.oracleStatus,
                      { color: location ? S.activeGreen : S.warningAmber },
                    ]}>
                      {isPending || isChecking
                        ? '⚙ Seeking true north…'
                        : location
                        ? '✦ Active — Position locked'
                        : '⚠ Needs Recalibration'}
                    </Text>
                  </View>
                  <View style={[
                    styles.oracleLight,
                    { backgroundColor: location ? S.activeGreen : S.warningAmber },
                  ]} />
                </View>
              </View>
            </View>

            {/* ── RECALIBRATION CHAMBER ─────────────────────────────────── */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>🔧 RECALIBRATION CHAMBER</Text>
              <TouchableOpacity
                onPress={handleRecalibrate}
                activeOpacity={0.78}
                style={styles.recalibrateButton}
              >
                <LinearGradient
                  colors={['#3a2d14', '#c8a84e22', '#3a2d14']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.recalibrateGradient}
                >
                  <Ionicons name="sync" size={18} color={S.brass} />
                  <Text style={styles.recalibrateText}>
                    {isSyncing
                      ? 'SYNCHRONISING…'
                      : !health
                      ? 'GRANT HEALTH ACCESS'
                      : 'SYNCHRONISE VITALS'}
                  </Text>
                  <Ionicons name="cog" size={16} color={`${S.brass}88`} />
                </LinearGradient>
              </TouchableOpacity>
              <Text style={styles.recalibrateHint}>
                {!health && !location
                  ? 'Recalibrate both Health & Location to restore full Sanctum function.'
                  : !health
                  ? 'Grant Health access to record vitality fully.'
                  : !location
                  ? 'Grant Location access to chart your traversals.'
                  : 'All instruments calibrated. Synchronise to refresh readings.'}
              </Text>
            </View>

            {/* ── LORE SNIPPET ──────────────────────────────────────────── */}
            <View style={styles.loreWrap}>
              <View style={styles.loreDivider} />
              <Ionicons name="book" size={12} color={`${S.brass}88`} style={{ marginBottom: 8 }} />
              <Text style={styles.loreText}>&ldquo;{LORE_SNIPPETS[loreIndex]}&rdquo;</Text>
              <View style={styles.loreDivider} />
            </View>
          </ScrollView>

          {/* ── CLOSE SHUTTER BUTTON ─────────────────────────────────────── */}
          <View
            style={[
              styles.closeButtonWrap,
              { paddingBottom: insets.bottom + 16 },
            ]}
          >
            <TouchableOpacity
              onPress={handleClose}
              activeOpacity={0.78}
              style={styles.closeButton}
            >
              <LinearGradient
                colors={['#3a2d14', '#c8a84e', '#3a2d14']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.closeButtonGradient}
              >
                <Ionicons name="close-circle" size={16} color={S.obsidian} />
                <Text style={styles.closeButtonText}>CLOSE SHUTTER</Text>
                <Ionicons name="cog" size={14} color={`${S.obsidian}88`} />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
    backgroundColor: '#0d0b08',
  },
  parchmentTexture: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.03,
    backgroundColor: '#e8d8b8',
  },
  shutterPanel: {
    position: 'absolute',
    zIndex: 50,
    overflow: 'hidden',
  },
  contentWrapper: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    gap: 0,
  },

  // Header
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: S.brass,
    letterSpacing: 4,
  },
  headerSubtitle: {
    fontSize: 11,
    color: S.textMuted,
    fontStyle: 'italic',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginBottom: 12,
  },
  headerDivider: {
    width: 120,
    height: 1,
    backgroundColor: `${S.brass}44`,
  },

  // Sections
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: S.parchmentDim,
    letterSpacing: 2.5,
    marginBottom: 12,
  },
  sectionCard: {
    backgroundColor: 'rgba(200,168,78,0.04)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: `${S.brass}25`,
    padding: 16,
  },

  // Gauges
  gaugesRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 12,
  },
  gaugeWrap: {
    alignItems: 'center',
    gap: 6,
  },
  gaugeSub: {
    fontSize: 9,
    color: S.textMuted,
    letterSpacing: 1,
    fontStyle: 'italic',
  },
  gaugeContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeTrack: {
    position: 'absolute',
    borderWidth: 2,
  },
  gaugeCenterContent: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  gaugeValue: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  gaugeUnit: {
    fontSize: 10,
    color: S.textMuted,
    letterSpacing: 1.5,
    fontWeight: '700',
    marginTop: -2,
  },
  gaugeLabel: {
    fontSize: 8,
    color: S.textMuted,
    letterSpacing: 1.5,
    fontWeight: '700',
    marginTop: 2,
  },

  // Steps readout
  stepsReadout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    marginTop: 4,
  },
  stepsText: {
    fontSize: 11,
    color: S.parchmentDim,
    fontWeight: '600',
    letterSpacing: 0.5,
  },

  // Weekly chart
  chartContainer: {
    paddingVertical: 4,
  },
  chartInner: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  chartBar: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  chartBarTrack: {
    width: '60%',
    justifyContent: 'flex-end',
    position: 'relative',
  },
  chartBarFill: {
    width: '100%',
    borderRadius: 2,
    minHeight: 2,
  },
  chartDayLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  chartStepLabel: {
    fontSize: 7,
    color: 'rgba(200,168,78,0.5)',
    fontWeight: '600',
  },
  chartFootnote: {
    fontSize: 9,
    color: S.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 8,
  },

  // Oracle
  oracleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  oracleIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  oracleTextWrap: {
    flex: 1,
  },
  oracleName: {
    fontSize: 12,
    fontWeight: '700',
    color: S.parchment,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  oracleStatus: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  oracleLight: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  oracleDivider: {
    height: 1,
    backgroundColor: `${S.brass}18`,
    marginVertical: 2,
  },

  // Recalibrate
  recalibrateButton: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: `${S.brass}55`,
    marginBottom: 10,
  },
  recalibrateGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  recalibrateText: {
    fontSize: 13,
    fontWeight: '800',
    color: S.brass,
    letterSpacing: 2,
  },
  recalibrateHint: {
    fontSize: 10,
    color: S.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    letterSpacing: 0.3,
  },

  // Lore
  loreWrap: {
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 8,
  },
  loreDivider: {
    width: 80,
    height: 1,
    backgroundColor: `${S.brass}30`,
  },
  loreText: {
    fontSize: 12,
    color: S.parchmentDim,
    fontStyle: 'italic',
    textAlign: 'center',
    lineHeight: 20,
    letterSpacing: 0.3,
  },

  // Close button
  closeButtonWrap: {
    paddingHorizontal: 24,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: `${S.brass}20`,
    backgroundColor: 'rgba(13, 11, 8, 0.95)',
  },
  closeButton: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: `${S.brass}66`,
  },
  closeButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 15,
  },
  closeButtonText: {
    fontSize: 13,
    fontWeight: '900',
    color: S.obsidian,
    letterSpacing: 3,
  },
});
