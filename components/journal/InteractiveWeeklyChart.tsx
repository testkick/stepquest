/**
 * Interactive Weekly Activity Chart
 * Premium bar chart with tap-to-view daily details
 */

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withDelay,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';

interface DayData {
  date: string;
  steps: number;
  distance: number;
  calories: number;
}

interface InteractiveWeeklyChartProps {
  data: DayData[];
  maxValue: number;
}

interface DayBarProps {
  label: string;
  day: DayData;
  maxValue: number;
  index: number;
  onPress: () => void;
  isSelected: boolean;
}

const DayBar: React.FC<DayBarProps> = ({ label, day, maxValue, index, onPress, isSelected }) => {
  const width = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    const percentage = maxValue > 0 ? (day.steps / maxValue) * 100 : 0;
    width.value = withDelay(
      index * 80,
      withTiming(percentage, {
        duration: 1000,
        easing: Easing.out(Easing.cubic),
      })
    );
  }, [day.steps, maxValue, index, width]);

  useEffect(() => {
    scale.value = withSpring(isSelected ? 1.05 : 1, {
      damping: 12,
      stiffness: 150,
    });
  }, [isSelected, scale]);

  const animatedBarStyle = useAnimatedStyle(() => ({
    width: `${width.value}%`,
  }));

  const animatedContainerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isToday = new Date(day.date).toDateString() === new Date().toDateString();
  const barColor = isToday ? Colors.accent : Colors.primary;

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={styles.dayBarWrapper}
    >
      <Animated.View style={[styles.dayBar, animatedContainerStyle]}>
        <View style={styles.dayLabelContainer}>
          <Text style={[styles.dayLabel, isToday && styles.todayLabel]}>{label}</Text>
          {isToday && <View style={styles.todayDot} />}
        </View>
        <View style={styles.barContainer}>
          <Animated.View style={[styles.barFill, animatedBarStyle]}>
            <LinearGradient
              colors={[barColor, `${barColor}CC`]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.barGradient, isSelected && styles.barSelected]}
            />
          </Animated.View>
        </View>
        <Text style={[styles.dayValue, isToday && styles.todayValue]}>
          {day.steps.toLocaleString()}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
};

const DayDetailsModal: React.FC<{
  visible: boolean;
  day: DayData | null;
  onClose: () => void;
}> = ({ visible, day, onClose }) => {
  if (!day) return null;

  const date = new Date(day.date);
  const isToday = date.toDateString() === new Date().toDateString();
  const formattedDate = isToday
    ? 'Today'
    : date.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity
        style={styles.modalOverlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <BlurView intensity={40} style={styles.blurContainer}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalContent}>
              {/* Header */}
              <LinearGradient
                colors={[Colors.primary, Colors.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.modalHeader}
              >
                <View style={styles.modalHeaderContent}>
                  <Ionicons name="calendar" size={24} color={Colors.white} />
                  <Text style={styles.modalTitle}>{formattedDate}</Text>
                </View>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.closeButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={24} color={Colors.white} />
                </TouchableOpacity>
              </LinearGradient>

              {/* Metrics */}
              <View style={styles.modalBody}>
                <View style={styles.metricRow}>
                  <View style={styles.metricIcon}>
                    <Ionicons name="footsteps" size={24} color={Colors.primary} />
                  </View>
                  <View style={styles.metricContent}>
                    <Text style={styles.metricLabel}>Steps</Text>
                    <Text style={styles.metricValue}>
                      {day.steps.toLocaleString()}
                    </Text>
                  </View>
                </View>

                <View style={styles.metricDivider} />

                <View style={styles.metricRow}>
                  <View style={styles.metricIcon}>
                    <Ionicons name="navigate" size={24} color={Colors.accent} />
                  </View>
                  <View style={styles.metricContent}>
                    <Text style={styles.metricLabel}>Distance</Text>
                    <Text style={styles.metricValue}>
                      {day.distance.toFixed(2)} km
                    </Text>
                  </View>
                </View>

                <View style={styles.metricDivider} />

                <View style={styles.metricRow}>
                  <View style={styles.metricIcon}>
                    <Ionicons name="flame" size={24} color="#FF6B6B" />
                  </View>
                  <View style={styles.metricContent}>
                    <Text style={styles.metricLabel}>Calories</Text>
                    <Text style={styles.metricValue}>
                      {day.calories.toLocaleString()} cal
                    </Text>
                  </View>
                </View>
              </View>

              {/* Footer */}
              <TouchableOpacity
                style={styles.modalFooter}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <Text style={styles.modalFooterText}>Tap anywhere to close</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </BlurView>
      </TouchableOpacity>
    </Modal>
  );
};

export const InteractiveWeeklyChart: React.FC<InteractiveWeeklyChartProps> = ({
  data,
  maxValue,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayData | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  const getDayLabel = (dateString: string): string => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (date.toDateString() === yesterday.toDateString()) {
      return 'Yest.';
    }

    return date.toLocaleDateString('en-US', { weekday: 'short' });
  };

  const handleBarPress = (day: DayData) => {
    setSelectedDay(day);
    setModalVisible(true);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="trending-up" size={20} color={Colors.primary} />
          <Text style={styles.title}>Weekly Activity</Text>
        </View>
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>Last 7 Days</Text>
        </View>
      </View>

      <Text style={styles.subtitle}>Tap any bar for detailed stats</Text>

      {/* Chart */}
      <View style={styles.chart}>
        {data.map((day, index) => (
          <DayBar
            key={day.date}
            label={getDayLabel(day.date)}
            day={day}
            maxValue={maxValue}
            index={index}
            onPress={() => handleBarPress(day)}
            isSelected={selectedDay?.date === day.date}
          />
        ))}
      </View>

      {/* Details Modal */}
      <DayDetailsModal
        visible={modalVisible}
        day={selectedDay}
        onClose={() => {
          setModalVisible(false);
          setSelectedDay(null);
        }}
      />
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  headerBadge: {
    backgroundColor: 'rgba(46, 125, 50, 0.1)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  headerBadgeText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.primary,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    marginBottom: Spacing.md,
  },
  chart: {
    gap: Spacing.sm,
  },
  dayBarWrapper: {
    width: '100%',
  },
  dayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  dayLabelContainer: {
    width: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dayLabel: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.text,
  },
  todayLabel: {
    color: Colors.accent,
    fontWeight: '700',
  },
  todayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  barContainer: {
    flex: 1,
    height: 32,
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
  barSelected: {
    opacity: 0.9,
  },
  dayValue: {
    width: 70,
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.text,
    textAlign: 'right',
  },
  todayValue: {
    color: Colors.accent,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  blurContainer: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    ...Shadows.large,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
  },
  modalHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  modalTitle: {
    fontSize: FontSizes.xl,
    fontWeight: '700',
    color: Colors.white,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: {
    padding: Spacing.lg,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  metricIcon: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(46, 125, 50, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricContent: {
    flex: 1,
  },
  metricLabel: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: FontSizes.xxl,
    fontWeight: '800',
    color: Colors.text,
  },
  metricDivider: {
    height: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    marginVertical: Spacing.xs,
  },
  modalFooter: {
    padding: Spacing.md,
    backgroundColor: 'rgba(46, 125, 50, 0.05)',
    alignItems: 'center',
  },
  modalFooterText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.5,
    fontStyle: 'italic',
  },
});
