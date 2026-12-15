/**
 * Health Authorization Prompt - Premium glassmorphic design
 * Explains benefits of syncing health data and triggers native permission flow
 */

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';

interface HealthAuthPromptProps {
  onAuthorize: () => Promise<void>;
  onDismiss: () => void;
}

export const HealthAuthPrompt: React.FC<HealthAuthPromptProps> = ({
  onAuthorize,
  onDismiss,
}) => {
  const [isLoading, setIsLoading] = useState(false);

  const handleAuthorize = async () => {
    setIsLoading(true);
    try {
      await onAuthorize();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.overlay}>
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={isLoading ? undefined : onDismiss}
        disabled={isLoading}
      />

      <BlurView intensity={40} style={styles.card} tint="light">
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.8)', 'rgba(255, 255, 255, 0.6)']}
          style={styles.gradient}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.iconContainer}>
              <LinearGradient
                colors={[Colors.primary, Colors.accent]}
                style={styles.iconGradient}
              >
                <Ionicons name="heart" size={32} color={Colors.white} />
              </LinearGradient>
            </View>
            <Text style={styles.title}>Sync Health Data</Text>
          </View>

          {/* Benefits */}
          <View style={styles.benefits}>
            <View style={styles.benefit}>
              <View style={[styles.benefitIcon, { backgroundColor: 'rgba(46, 125, 50, 0.1)' }]}>
                <Ionicons name="analytics" size={20} color={Colors.primary} />
              </View>
              <View style={styles.benefitText}>
                <Text style={styles.benefitTitle}>Track All Activity</Text>
                <Text style={styles.benefitSubtitle}>
                  View steps, distance, and calories from your daily life
                </Text>
              </View>
            </View>

            <View style={styles.benefit}>
              <View style={[styles.benefitIcon, { backgroundColor: 'rgba(255, 111, 0, 0.1)' }]}>
                <Ionicons name="trophy" size={20} color={Colors.accent} />
              </View>
              <View style={styles.benefitText}>
                <Text style={styles.benefitTitle}>Earn More XP</Text>
                <Text style={styles.benefitSubtitle}>
                  Get rewarded for passive activity and completed quests
                </Text>
              </View>
            </View>

            <View style={styles.benefit}>
              <View style={[styles.benefitIcon, { backgroundColor: 'rgba(33, 150, 243, 0.1)' }]}>
                <Ionicons name="trending-up" size={20} color="#2196F3" />
              </View>
              <View style={styles.benefitText}>
                <Text style={styles.benefitTitle}>See Your Progress</Text>
                <Text style={styles.benefitSubtitle}>
                  Visualize weekly trends and hit your fitness goals
                </Text>
              </View>
            </View>
          </View>

          {/* Privacy Note */}
          <View style={styles.privacyNote}>
            <Ionicons name="shield-checkmark" size={14} color={Colors.primary} />
            <Text style={styles.privacyText}>
              Your health data stays private and secure
            </Text>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.primaryButton, isLoading && styles.primaryButtonLoading]}
              onPress={handleAuthorize}
              activeOpacity={0.8}
              disabled={isLoading}
            >
              <LinearGradient
                colors={[Colors.primary, Colors.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.primaryButtonGradient}
              >{isLoading ? (<><ActivityIndicator size="small" color={Colors.white} /><Text style={styles.primaryButtonText}>Connecting...</Text></>
                ) : (<><Text style={styles.primaryButtonText}>Enable Health Sync</Text><Ionicons name="arrow-forward" size={18} color={Colors.white} /></>
                )}</LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={onDismiss}
              disabled={isLoading}
            >
              <Text style={[styles.secondaryButtonText, isLoading && styles.secondaryButtonTextDisabled]}>
                Maybe Later
              </Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </BlurView>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  card: {
    width: '90%',
    maxWidth: 400,
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    ...Shadows.large,
  },
  gradient: {
    padding: Spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  iconContainer: {
    marginBottom: Spacing.md,
  },
  iconGradient: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.medium,
  },
  title: {
    fontSize: FontSizes.xxl,
    fontWeight: '800',
    color: Colors.text,
    textAlign: 'center',
  },
  benefits: {
    marginBottom: Spacing.lg,
  },
  benefit: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  benefitIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  benefitText: {
    flex: 1,
  },
  benefitTitle: {
    fontSize: FontSizes.md,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 2,
  },
  benefitSubtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.7,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(46, 125, 50, 0.1)',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    marginBottom: Spacing.lg,
    gap: Spacing.xs,
  },
  privacyText: {
    fontSize: FontSizes.sm,
    color: Colors.primary,
    fontWeight: '500',
  },
  actions: {
    gap: Spacing.sm,
  },
  primaryButton: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    ...Shadows.medium,
  },
  primaryButtonLoading: {
    opacity: 0.9,
  },
  primaryButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  primaryButtonText: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.white,
  },
  secondaryButton: {
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: FontSizes.md,
    color: Colors.text,
    opacity: 0.6,
    fontWeight: '500',
  },
  secondaryButtonTextDisabled: {
    opacity: 0.3,
  },
});
