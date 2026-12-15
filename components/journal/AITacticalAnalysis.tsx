/**
 * AI Tactical Analysis Component
 * Generates AI-powered performance briefings using Newell AI Gateway
 */

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';
import { WeeklyMetrics } from '@/services/trendsAnalysis';
import { generateText, configureNewell } from '@fastshot/ai';
import { getEnvVar } from '@/utils/envConfig';

/**
 * Ensure Newell AI SDK is configured before API calls.
 */
let newellConfigured = false;
const ensureNewellConfigured = () => {
  if (newellConfigured) return;
  const projectId = getEnvVar('EXPO_PUBLIC_PROJECT_ID');
  const apiUrl = getEnvVar('EXPO_PUBLIC_NEWELL_API_URL');
  if (projectId) {
    configureNewell({
      projectId,
      ...(apiUrl ? { apiUrl } : {}),
    });
    newellConfigured = true;
  }
};

interface AITacticalAnalysisProps {
  weeklyMetrics: WeeklyMetrics;
  previousWeekMetrics?: WeeklyMetrics;
}

export const AITacticalAnalysis: React.FC<AITacticalAnalysisProps> = ({
  weeklyMetrics,
  previousWeekMetrics,
}) => {
  const [briefing, setBriefing] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    generateTacticalBriefing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeklyMetrics]);

  const generateTacticalBriefing = async () => {
    ensureNewellConfigured();
    try {
      setIsLoading(true);
      setError(null);

      // Build context about the week's performance
      const hasComparison = previousWeekMetrics && previousWeekMetrics.totalSteps > 0;
      const stepsTrend = hasComparison
        ? weeklyMetrics.totalSteps - previousWeekMetrics.totalSteps
        : 0;
      const trendDirection = stepsTrend > 0 ? 'increased' : stepsTrend < 0 ? 'decreased' : 'stable';

      const prompt = `You are an elite tactical mission commander analyzing an adventurer's weekly performance data. Generate a punchy, motivational briefing (2-3 sentences max) in a military/special-ops style with urgency and excitement.

Performance Data:
- Total Steps: ${weeklyMetrics.totalSteps.toLocaleString()}
- Total Distance: ${weeklyMetrics.totalDistance.toFixed(2)} km
- Missions Completed: ${weeklyMetrics.totalMissions}
- Average Daily Steps: ${weeklyMetrics.avgDailySteps.toLocaleString()}
- Most Active Day: ${weeklyMetrics.mostActiveDay}
${hasComparison ? `- Week Comparison: Steps ${trendDirection} by ${Math.abs(stepsTrend).toLocaleString()}` : '- First week of activity'}

Write a SHORT, intense tactical analysis that:
1. Opens with direct impact ("Operative," "Commander," "Agent")
2. Highlights their best achievement with military terminology
3. Ends with a powerful call-to-action
${hasComparison ? '4. If improved, praise tactical excellence; if declined, motivate to dominate next week' : ''}

CRITICAL: Under 75 words. No fluff. Sharp, commanding tone. Use terms like "operative," "field deployment," "tactical superiority," "mission zone," "sector dominance." NO markdown. Be intense and motivating like a special ops briefing.`;

      const response = await generateText({ prompt });

      setBriefing(response.trim());
    } catch (err) {
      console.error('Failed to generate tactical briefing:', err);
      setError('Unable to generate tactical analysis at this time.');
      // Fallback briefing with military intensity
      setBriefing(
        `Operative, ${weeklyMetrics.totalSteps.toLocaleString()} steps logged this week—excellent field deployment. Your ${weeklyMetrics.mostActiveDay} showed peak tactical endurance. Maintain this operational tempo to achieve sector dominance.`
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Animated.View entering={FadeIn.delay(200)} style={styles.container}>
      {/* Header */}
      <LinearGradient
        colors={['rgba(38, 50, 56, 0.95)', 'rgba(46, 125, 50, 0.9)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.header}
      >
        <View style={styles.headerIcon}>
          <Ionicons name="shield-checkmark" size={24} color="#00FFB3" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>Tactical Performance Briefing</Text>
          <View style={styles.aiPoweredBadge}>
            <Ionicons name="hardware-chip" size={12} color="#00FFB3" />
            <Text style={styles.aiPoweredText}>AI-Powered Analysis</Text>
          </View>
        </View>
      </LinearGradient>

      {/* Content */}
      <View style={styles.content}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={styles.loadingText}>Analyzing field data...</Text>
          </View>
        ) : error ? (
          <Animated.View entering={FadeInDown} style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={24} color={Colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInDown}>
            {/* Terminal-style frame */}
            <View style={styles.terminalFrame}>
              <View style={styles.terminalHeader}>
                <View style={styles.terminalDot} />
                <View style={styles.terminalDot} />
                <View style={styles.terminalDot} />
                <Text style={styles.terminalTitle}>COMMAND_CENTER.log</Text>
              </View>
              <View style={styles.terminalBody}>
                <View style={styles.terminalPrompt}>
                  <Text style={styles.terminalPromptText}>{'>'}</Text>
                  <View style={styles.terminalPromptLine} />
                </View>
                <Text style={styles.briefingText}>{briefing}</Text>
              </View>
            </View>

            {/* Mission stats bar */}
            <View style={styles.statsBar}>
              <View style={styles.statItem}>
                <Ionicons name="pulse" size={16} color="#00FFB3" />
                <Text style={styles.statLabel}>Tactical Readiness</Text>
                <Text style={styles.statValue}>
                  {Math.min(100, Math.round((weeklyMetrics.totalSteps / 70000) * 100))}%
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Ionicons name="globe" size={16} color="#00FFB3" />
                <Text style={styles.statLabel}>Mission Zone Coverage</Text>
                <Text style={styles.statValue}>
                  {weeklyMetrics.totalDistance.toFixed(1)} km
                </Text>
              </View>
            </View>
          </Animated.View>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    ...Shadows.large,
    borderWidth: 2,
    borderColor: 'rgba(46, 125, 50, 0.2)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 255, 179, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#00FFB3',
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.white,
    marginBottom: 4,
  },
  aiPoweredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0, 255, 179, 0.15)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: '#00FFB3',
  },
  aiPoweredText: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: '#00FFB3',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  content: {
    padding: Spacing.md,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
    fontStyle: 'italic',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: 'rgba(244, 67, 54, 0.1)',
    borderRadius: BorderRadius.md,
  },
  errorText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.error,
  },
  terminalFrame: {
    backgroundColor: 'rgba(38, 50, 56, 0.05)',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(46, 125, 50, 0.2)',
    overflow: 'hidden',
  },
  terminalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: Spacing.sm,
    backgroundColor: 'rgba(38, 50, 56, 0.1)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(46, 125, 50, 0.2)',
  },
  terminalDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(46, 125, 50, 0.4)',
  },
  terminalTitle: {
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.text,
    opacity: 0.5,
    marginLeft: Spacing.xs,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  terminalBody: {
    padding: Spacing.md,
  },
  terminalPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  terminalPromptText: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.primary,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  terminalPromptLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(46, 125, 50, 0.2)',
  },
  briefingText: {
    fontSize: FontSizes.md,
    lineHeight: 22,
    color: Colors.text,
    fontWeight: '500',
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.md,
    padding: Spacing.sm,
    backgroundColor: 'rgba(0, 255, 179, 0.05)',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(0, 255, 179, 0.1)',
  },
  statItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  statLabel: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.6,
  },
  statValue: {
    fontSize: FontSizes.xs,
    fontWeight: '700',
    color: '#00FFB3',
    marginLeft: 'auto',
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(0, 255, 179, 0.2)',
    marginHorizontal: Spacing.sm,
  },
});
