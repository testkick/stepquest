/**
 * Weekly Trends Chart - Horizontal bar chart for last 7 days
 * Shows activity progress with smooth animations
 */

import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';

interface DayData {
  date: string;
  steps: number;
}

interface WeeklyTrendsChartProps {
  data: DayData[];
  maxValue: number;
}

const DayBar: React.FC<{
  label: string;
  value: number;
  maxValue: number;
  index: number;
  color: string;
}> = ({ label, value, maxValue, index, color }) => {
  const width = useSharedValue(0);

  useEffect(() => {
    const percentage = maxValue > 0 ? (value / maxValue) * 100 : 0;
    width.value = withDelay(
      index * 50,
      withTiming(percentage, {
        duration: 800,
        easing: Easing.out(Easing.cubic),
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, maxValue, index]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      width: `${width.value}%`,
    };
  });

  return (
    <View style={styles.dayBar}>
      <Text style={styles.dayLabel}>{label}</Text>
      <View style={styles.barContainer}>
        <Animated.View style={[styles.barFill, animatedStyle]}>
          <LinearGradient
            colors={[color, `${color}CC`]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.barGradient}
          />
        </Animated.View>
      </View>
      <Text style={styles.dayValue}>{value.toLocaleString()}</Text>
    </View>
  );
};

export const WeeklyTrendsChart: React.FC<WeeklyTrendsChartProps> = ({ data, maxValue }) => {
  const getDayLabel = (dateString: string): string => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }

    return date.toLocaleDateString('en-US', { weekday: 'short' });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Weekly Activity</Text>
        <Text style={styles.subtitle}>Last 7 days</Text>
      </View>

      <View style={styles.chart}>
        {data.map((day, index) => (
          <DayBar
            key={day.date}
            label={getDayLabel(day.date)}
            value={day.steps}
            maxValue={maxValue}
            index={index}
            color={Colors.primary}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    ...Shadows.medium,
  },
  header: {
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    marginTop: 2,
  },
  chart: {
    gap: Spacing.sm,
  },
  dayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  dayLabel: {
    width: 70,
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  barContainer: {
    flex: 1,
    height: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    borderRadius: BorderRadius.sm,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
  },
  barGradient: {
    flex: 1,
    borderRadius: BorderRadius.sm,
  },
  dayValue: {
    width: 60,
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'right',
  },
});
