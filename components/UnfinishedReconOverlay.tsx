/**
 * Unfinished Reconnaissance Overlay
 *
 * Shown on app launch when an interrupted quest is detected.
 * Offers the user a chance to resume their journey with a premium
 * journal aesthetic and smooth animations.
 */

import React, { useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { UnfinishedQuest, resumeQuestLog, dismissUnfinishedQuest } from '@/services/dataBackboneService';

const Journal = {
  bg: '#F9F6F1',
  charcoal: '#2C2C2E',
  slate: '#8E8E93',
  slateLight: '#AEAEB2',
  gold: '#D4A547',
  goldLight: '#E8C878',
  goldDark: '#B8893A',
  goldSubtle: 'rgba(212, 165, 71, 0.10)',
  goldBorder: 'rgba(212, 165, 71, 0.25)',
  warning: '#FF9F0A',
  shadow: 'rgba(45, 35, 20, 0.08)',
  divider: 'rgba(212, 165, 71, 0.12)',
} as const;

interface UnfinishedReconOverlayProps {
  quest: UnfinishedQuest;
  onResume: () => void;
  onDismiss: () => void;
  visible: boolean;
}

export const UnfinishedReconOverlay: React.FC<UnfinishedReconOverlayProps> = ({
  quest,
  onResume,
  onDismiss,
  visible,
}) => {
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.85)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  const iconPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.spring(cardScale, {
          toValue: 1,
          tension: 50,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 1,
          duration: 350,
          useNativeDriver: true,
        }),
      ]).start();

      // Icon pulse
      Animated.loop(
        Animated.sequence([
          Animated.timing(iconPulse, { toValue: 1.1, duration: 1200, useNativeDriver: true }),
          Animated.timing(iconPulse, { toValue: 1, duration: 1200, useNativeDriver: true }),
        ]),
      ).start();
    } else {
      Animated.parallel([
        Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(cardOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(cardScale, { toValue: 0.85, duration: 200, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, backdropOpacity, cardScale, cardOpacity, iconPulse]);

  const handleResume = useCallback(async () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }
    await resumeQuestLog(quest.questId);
    onResume();
  }, [quest.questId, onResume]);

  const handleDismiss = useCallback(async () => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
    await dismissUnfinishedQuest(quest.questId);
    onDismiss();
  }, [quest.questId, onDismiss]);

  const formatDistance = (meters: number): string => {
    if (meters < 1000) return `${Math.round(meters)}m`;
    return `${(meters / 1000).toFixed(1)}km`;
  };

  const formatTime = (isoString: string): string => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffDays > 0) return `${diffDays}d ago`;
      if (diffHours > 0) return `${diffHours}h ago`;
      if (diffMins > 0) return `${diffMins}m ago`;
      return 'Just now';
    } catch {
      return 'Recently';
    }
  };

  if (!visible) return null;

  return (
    <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
      <Animated.View
        style={[
          styles.card,
          {
            opacity: cardOpacity,
            transform: [{ scale: cardScale }],
          },
        ]}
      >
        <BlurView intensity={50} tint="light" style={styles.cardBlur}>
          <View style={styles.cardInner}>
            {/* Header icon */}
            <Animated.View style={[styles.iconWrap, { transform: [{ scale: iconPulse }] }]}>
              <LinearGradient
                colors={[Journal.warning, '#E8891A']}
                style={styles.iconGradient}
              >
                <Ionicons name="alert-circle" size={32} color="#fff" />
              </LinearGradient>
            </Animated.View>

            <Text style={styles.title}>Unfinished Reconnaissance</Text>
            <Text style={styles.subtitle}>
              {quest.recoveredState?.missionTitle
                ? `Your mission "${quest.recoveredState.missionTitle}" was interrupted. Progress has been preserved.`
                : 'A previous mission was interrupted. Your progress has been preserved.'}
            </Text>

            {/* Recovered mission info */}
            {quest.recoveredState?.poiName ? (
              <View style={styles.missionInfoRow}>
                <Ionicons name="location-outline" size={14} color={Journal.gold} />
                <Text style={styles.missionInfoText} numberOfLines={1}>
                  {quest.recoveredState.poiName}
                </Text>
              </View>
            ) : null}

            {/* Quest stats */}
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Ionicons name="footsteps-outline" size={16} color={Journal.gold} />
                <Text style={styles.statValue}>
                  {(quest.recoveredState?.stepsCompleted ?? quest.totalSteps).toLocaleString()}
                </Text>
                <Text style={styles.statLabel}>
                  {quest.recoveredState?.stepTarget
                    ? `of ${quest.recoveredState.stepTarget.toLocaleString()}`
                    : 'steps'}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Ionicons name="navigate-outline" size={16} color={Journal.gold} />
                <Text style={styles.statValue}>{formatDistance(quest.totalDistance)}</Text>
                <Text style={styles.statLabel}>covered</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Ionicons name="time-outline" size={16} color={Journal.gold} />
                <Text style={styles.statValue}>{formatTime(quest.lastLoggedAt)}</Text>
                <Text style={styles.statLabel}>last seen</Text>
              </View>
            </View>

            {/* Step progress bar (when we have target) */}
            {(quest.recoveredState?.stepTarget && quest.recoveredState.stepTarget > 0) ? (
              <View style={styles.progressBarContainer}>
                <View style={styles.progressBarBg}>
                  <View
                    style={[
                      styles.progressBarFill,
                      {
                        width: `${Math.min(
                          100,
                          ((quest.recoveredState.stepsCompleted ?? quest.totalSteps) / quest.recoveredState.stepTarget) * 100
                        )}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.progressText}>
                  {Math.round(
                    ((quest.recoveredState.stepsCompleted ?? quest.totalSteps) / quest.recoveredState.stepTarget) * 100
                  )}% complete
                </Text>
              </View>
            ) : null}

            {/* Actions */}
            <TouchableOpacity
              style={styles.resumeButton}
              onPress={handleResume}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={[Journal.gold, Journal.goldDark]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.resumeButtonGradient}
              >
                <Ionicons name="play-circle" size={20} color="#fff" />
                <Text style={styles.resumeButtonText}>Resume Journey</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.dismissButton}
              onPress={handleDismiss}
              activeOpacity={0.7}
            >
              <Text style={styles.dismissButtonText}>Dismiss & Start Fresh</Text>
            </TouchableOpacity>
          </View>
        </BlurView>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Journal.goldBorder,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.2,
        shadowRadius: 28,
      },
      android: { elevation: 16 },
    }),
  },
  cardBlur: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  cardInner: {
    padding: 28,
    backgroundColor: 'rgba(249, 246, 241, 0.92)',
    alignItems: 'center',
  },

  // Icon
  iconWrap: {
    marginBottom: 20,
  },
  iconGradient: {
    width: 64,
    height: 64,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Text
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: Journal.charcoal,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    color: Journal.slate,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
  },

  // Mission info
  missionInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Journal.goldSubtle,
    borderRadius: 8,
    alignSelf: 'center',
  },
  missionInfoText: {
    fontSize: 13,
    fontWeight: '600',
    color: Journal.charcoal,
    maxWidth: 220,
  },

  // Progress bar
  progressBarContainer: {
    width: '100%',
    marginBottom: 20,
    alignItems: 'center',
  },
  progressBarBg: {
    width: '100%',
    height: 6,
    backgroundColor: Journal.goldSubtle,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: Journal.gold,
    borderRadius: 3,
  },
  progressText: {
    fontSize: 11,
    color: Journal.slate,
    fontWeight: '500',
  },

  // Stats
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Journal.goldSubtle,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 24,
    width: '100%',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '700',
    color: Journal.charcoal,
  },
  statLabel: {
    fontSize: 11,
    color: Journal.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: Journal.divider,
    marginHorizontal: 4,
  },

  // Buttons
  resumeButton: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
      },
      android: { elevation: 6 },
    }),
  },
  resumeButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  resumeButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  dismissButton: {
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  dismissButtonText: {
    fontSize: 14,
    color: Journal.slate,
    fontWeight: '500',
  },
});

export default UnfinishedReconOverlay;
