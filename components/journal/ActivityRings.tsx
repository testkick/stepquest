/**
 * Activity Rings - Premium animated circular progress indicators
 * Shows steps, distance, and calories with smooth fill animations
 * Enhanced with glassmorphic effects and glowing rings
 */

import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  withTiming,
  withDelay,
  withRepeat,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Spacing, FontSizes, Shadows } from '@/constants/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface RingProps {
  value: number;
  max: number;
  color: string;
  size: number;
  strokeWidth: number;
  delay?: number;
}

const Ring: React.FC<RingProps> = ({ value, max, color, size, strokeWidth, delay = 0 }) => {
  const progress = useSharedValue(0);
  const glowOpacity = useSharedValue(0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const percentage = Math.min(value / max, 1);
    progress.value = withDelay(
      delay,
      withTiming(percentage, {
        duration: 1500,
        easing: Easing.out(Easing.cubic),
      })
    );

    // Pulsing glow effect for completed rings
    if (percentage >= 1) {
      glowOpacity.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1000 }),
          withTiming(0.3, { duration: 1000 })
        ),
        -1,
        true
      );
    } else {
      glowOpacity.value = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, max, delay]);

  const animatedProps = useAnimatedProps(() => {
    const strokeDashoffset = circumference * (1 - progress.value);
    return {
      strokeDashoffset,
    };
  });

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
  }));

  return (
    <View style={styles.ringWrapper}>
      {/* Glowing shadow for completed rings */}
      <Animated.View
        style={[
          styles.ringGlow,
          glowStyle,
          {
            width: size + 16,
            height: size + 16,
            borderRadius: (size + 16) / 2,
            shadowColor: color,
          },
        ]}
      />

      <Svg width={size} height={size} style={styles.ring}>
        <Defs>
          {/* Gradient for progress ring */}
          <RadialGradient id={`gradient-${color}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity="1" />
            <Stop offset="100%" stopColor={color} stopOpacity="0.8" />
          </RadialGradient>
        </Defs>

        {/* Background circle with subtle glassmorphism */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(0, 0, 0, 0.08)"
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Progress circle with enhanced visuals */}
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={`url(#gradient-${color})`}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={circumference}
          strokeLinecap="round"
          animatedProps={animatedProps}
          rotation="-90"
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
    </View>
  );
};

interface ActivityRingsProps {
  steps: number;
  stepsGoal: number;
  distance: number;
  distanceGoal: number;
  calories: number;
  caloriesGoal: number;
}

export const ActivityRings: React.FC<ActivityRingsProps> = ({
  steps,
  stepsGoal,
  distance,
  distanceGoal,
  calories,
  caloriesGoal,
}) => {
  return (
    <LinearGradient
      colors={['rgba(255, 255, 255, 1)', 'rgba(245, 245, 245, 0.6)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={styles.container}
    >
      {/* Glassmorphic overlay */}
      <View style={styles.glassOverlay} />

      <View style={styles.ringsRow}>
        {/* Steps Ring */}
        <View style={styles.ringItem}>
          <Ring
            value={steps}
            max={stepsGoal}
            color={Colors.primary}
            size={100}
            strokeWidth={9}
            delay={0}
          />
          <View style={styles.ringContent}>
            <Ionicons name="footsteps" size={24} color={Colors.primary} />
            <Text style={styles.ringValue}>{steps.toLocaleString()}</Text>
            <Text style={styles.ringLabel}>steps</Text>
          </View>
        </View>

        {/* Distance Ring */}
        <View style={styles.ringItem}>
          <Ring
            value={distance}
            max={distanceGoal}
            color={Colors.accent}
            size={100}
            strokeWidth={9}
            delay={200}
          />
          <View style={styles.ringContent}>
            <Ionicons name="navigate" size={24} color={Colors.accent} />
            <Text style={styles.ringValue}>{distance.toFixed(1)}</Text>
            <Text style={styles.ringLabel}>km</Text>
          </View>
        </View>

        {/* Calories Ring */}
        <View style={styles.ringItem}>
          <Ring
            value={calories}
            max={caloriesGoal}
            color="#FF6B6B"
            size={100}
            strokeWidth={9}
            delay={400}
          />
          <View style={styles.ringContent}>
            <Ionicons name="flame" size={24} color="#FF6B6B" />
            <Text style={styles.ringValue}>{calories.toLocaleString()}</Text>
            <Text style={styles.ringLabel}>cal</Text>
          </View>
        </View>
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    padding: Spacing.lg,
    overflow: 'hidden',
    position: 'relative',
    ...Shadows.medium,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.8)',
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    backdropFilter: 'blur(10px)',
  },
  ringsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  ringItem: {
    alignItems: 'center',
    position: 'relative',
  },
  ringWrapper: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ring: {
    transform: [{ rotate: '0deg' }],
  },
  ringGlow: {
    position: 'absolute',
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    ...Platform.select({
      ios: {
        shadowOpacity: 0.5,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  ringContent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ringValue: {
    fontSize: FontSizes.lg,
    fontWeight: '800',
    color: Colors.text,
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.1)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  ringLabel: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.6,
    marginTop: -2,
    fontWeight: '600',
  },
});
