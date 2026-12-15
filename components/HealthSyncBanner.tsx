import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { Colors, Spacing, FontSizes, BorderRadius, Shadows } from '@/constants/theme';

interface HealthSyncBannerProps {
  onEnable: () => void;
  onDismiss: () => void;
}

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

export const HealthSyncBanner: React.FC<HealthSyncBannerProps> = ({ onEnable, onDismiss }) => {
  // Only show on native platforms
  if (Platform.OS === 'web') {
    return null;
  }

  return (
    <AnimatedBlurView
      intensity={80}
      tint="dark"
      style={styles.container}
      entering={FadeInDown.duration(400).springify()}
      exiting={FadeOutUp.duration(300)}
    >
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="heart-circle" size={32} color={Colors.primary} />
        </View>
        <View style={styles.textContainer}>
          <Text style={styles.title}>Enable Health Sync</Text>
          <Text style={styles.subtitle}>
            Track your progress with {Platform.OS === 'ios' ? 'Apple Health' : 'Google Fit'}
          </Text>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity onPress={onEnable} style={styles.enableButton} activeOpacity={0.8}>
            <Text style={styles.enableText}>Enable</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onDismiss} style={styles.dismissButton} activeOpacity={0.7}>
            <Ionicons name="close" size={20} color={Colors.white} />
          </TouchableOpacity>
        </View>
      </View>
    </AnimatedBlurView>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: Spacing.xl,
    left: Spacing.md,
    right: Spacing.md,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(46, 125, 50, 0.3)',
    ...Shadows.large,
    zIndex: 50,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(46, 125, 50, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.white,
    marginBottom: 2,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.secondary,
    opacity: 0.9,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  enableButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
  },
  enableText: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.white,
  },
  dismissButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default HealthSyncBanner;
