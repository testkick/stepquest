/**
 * ============================================================================
 * TACTICAL DEBRIEF PANEL -- AI-Generated Mission Completion Screen
 * ============================================================================
 *
 * DEEP SYSTEMS HARDENING v2:
 * - AI Resilience: Debrief generation is fully decoupled from save process.
 *   If AI fails, a standard 'Tactical Success' fallback is shown immediately.
 *   The dismiss button is NEVER disabled -- mission data is already safe.
 * - Ink Spread Effect: Animated ink-spread reveal on narrative text.
 * - Haptic Feedback: Mechanical haptics during stamp and report reveal.
 *
 * Design: Brass-and-parchment aesthetic matching the app's explorer theme.
 */

import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  withSequence,
  Easing,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ActiveMission, VIBE_CONFIG } from '@/types/mission';
import { Colors, Spacing, FontSizes } from '@/constants/theme';
import {
  generateTacticalDebrief,
  getTimeOfDay,
  type TacticalDebrief,
  type DebriefInput,
} from '@/services/tacticalDebrief';
import { LedgerStampAnimation } from '@/components/LedgerStampAnimation';

const isWeb = Platform.OS === 'web';

interface TacticalDebriefPanelProps {
  mission: ActiveMission;
  onDismiss: () => void;
  isVisible: boolean;
}

export const TacticalDebriefPanel: React.FC<TacticalDebriefPanelProps> = ({
  mission,
  onDismiss,
  isVisible,
}) => {
  const insets = useSafeAreaInsets();
  const [debrief, setDebrief] = useState<TacticalDebrief | null>(null);
  const [isGenerating, setIsGenerating] = useState(true);
  const [showStamp, setShowStamp] = useState(false);
  const [stampComplete, setStampComplete] = useState(false);
  const debriefTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Animation values
  const panelOpacity = useSharedValue(0);
  const panelScale = useSharedValue(0.92);
  const headerSlide = useSharedValue(-30);
  const contentOpacity = useSharedValue(0);
  const statsOpacity = useSharedValue(0);
  const buttonOpacity = useSharedValue(0);

  // Ink spread effect animations for narrative reveal
  const inkSpreadScale = useSharedValue(0);
  const inkSpreadOpacity = useSharedValue(0);
  const narrativeReveal = useSharedValue(0);
  const narrativeClipHeight = useSharedValue(0);
  const assessmentOpacity = useSharedValue(0);

  // SAFETY: Guard against invalid/missing mission data to prevent crashes
  // during edge-case transitions (e.g., state mutated while panel renders)
  const vibeConfig = VIBE_CONFIG[mission.vibe] || VIBE_CONFIG.discovery;
  const stepsCompleted = Math.max(0, (mission.currentSteps || 0) - (mission.stepsAtStart || 0));
  let durationMinutes = 1;
  try {
    const startMs = new Date(mission.startedAt).getTime();
    if (!isNaN(startMs)) {
      durationMinutes = Math.max(1, Math.round((Date.now() - startMs) / 60000));
    }
  } catch {
    // If startedAt is invalid, keep default 1 minute
  }
  const distanceKm = (stepsCompleted * 0.762) / 1000;

  // Trigger "Stamping the Ledger" animation when panel appears
  useEffect(() => {
    if (isVisible && mission.isSavingToVault) {
      setShowStamp(true);
    } else if (isVisible && !stampComplete) {
      // If vault save already completed by the time we render, show stamp briefly
      setShowStamp(true);
    }
  }, [isVisible, mission.isSavingToVault]); // eslint-disable-line react-hooks/exhaustive-deps

  // Generate debrief on mount -- FULLY DECOUPLED from save process
  // If AI fails or times out, a fallback is shown immediately.
  useEffect(() => {
    if (!isVisible) return;

    // Safety timeout: If AI doesn't respond within 8 seconds, show fallback
    debriefTimeoutRef.current = setTimeout(() => {
      if (isGenerating) {
        console.warn('AI debrief timed out after 8s, using fallback');
        setDebrief({
          operationName: 'OP FIELD STRIDE',
          narrative: `Completed ${mission.title}. ${stepsCompleted} paces logged across ${distanceKm.toFixed(1)} km. Objective secured.`,
          assessment: 'Tactical success. All systems nominal.',
        });
        setIsGenerating(false);
      }
    }, 8000);

    const generateDebrief = async () => {
      setIsGenerating(true);
      try {
        const input: DebriefInput = {
          title: mission.title,
          vibe: mission.vibe,
          stepsCompleted,
          durationMinutes,
          distanceKm,
          poiName: mission.poiName,
          poiAddress: mission.poiAddress,
          completionType: mission.completionType,
          destinationArchetype: mission.destinationArchetype,
          timeOfDay: getTimeOfDay(),
        };

        const result = await generateTacticalDebrief(input);
        setDebrief(result);
      } catch (error) {
        console.error('Debrief generation failed:', error);
        // AI RESILIENCE: Use a standard 'Tactical Success' log
        setDebrief({
          operationName: 'OP FIELD STRIDE',
          narrative: `Completed ${mission.title}. ${stepsCompleted} paces logged across ${distanceKm.toFixed(1)} km. Objective secured.`,
          assessment: 'Tactical success. All systems nominal.',
        });
      } finally {
        setIsGenerating(false);
        // Clear the safety timeout
        if (debriefTimeoutRef.current) {
          clearTimeout(debriefTimeoutRef.current);
          debriefTimeoutRef.current = null;
        }
      }
    };

    generateDebrief();

    return () => {
      if (debriefTimeoutRef.current) {
        clearTimeout(debriefTimeoutRef.current);
        debriefTimeoutRef.current = null;
      }
    };
  }, [isVisible, mission.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger ink spread animation when debrief arrives
  useEffect(() => {
    if (debrief && !isGenerating) {
      const timers: ReturnType<typeof setTimeout>[] = [];

      // Haptic feedback when report is revealed — fire-and-forget
      if (!isWeb) {
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          timers.push(setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 150));
        } catch { /* haptics unavailable */ }
      }

      // Phase 1: Ink spot appears and spreads outward
      inkSpreadOpacity.value = withTiming(0.12, { duration: 200 });
      inkSpreadScale.value = withSequence(
        withTiming(0.3, { duration: 150, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) })
      );

      // Phase 2: Narrative text reveals with ink-stain clip effect
      narrativeClipHeight.value = withDelay(250,
        withTiming(1, {
          duration: 600,
          easing: Easing.out(Easing.cubic),
        })
      );
      narrativeReveal.value = withDelay(300,
        withTiming(1, {
          duration: 500,
          easing: Easing.out(Easing.ease),
        })
      );

      // Phase 3: Assessment fades in after narrative
      assessmentOpacity.value = withDelay(700,
        withTiming(1, { duration: 400 })
      );

      // Phase 4: Fade out ink spread overlay
      timers.push(setTimeout(() => {
        inkSpreadOpacity.value = withTiming(0, { duration: 600 });
      }, 900));

      return () => timers.forEach(t => clearTimeout(t));
    }
  }, [debrief, isGenerating]); // eslint-disable-line react-hooks/exhaustive-deps

  // Staggered entry animations
  useEffect(() => {
    if (isVisible) {
      panelOpacity.value = withTiming(1, { duration: 400 });
      panelScale.value = withSpring(1, { damping: 16, stiffness: 100 });
      headerSlide.value = withSpring(0, { damping: 14, stiffness: 90 });
      contentOpacity.value = withDelay(300, withTiming(1, { duration: 500 }));
      statsOpacity.value = withDelay(600, withTiming(1, { duration: 400 }));
      // Button appears immediately (never disabled)
      buttonOpacity.value = withDelay(500, withTiming(1, { duration: 300 }));
    } else {
      panelOpacity.value = withTiming(0, { duration: 200 });
      panelScale.value = withTiming(0.92, { duration: 200 });
    }
  }, [isVisible, panelOpacity, panelScale, headerSlide, contentOpacity, statsOpacity, buttonOpacity]);

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.value,
    transform: [{ scale: panelScale.value }],
  }));

  const headerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: headerSlide.value }],
    opacity: panelOpacity.value,
  }));

  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
  }));

  const statsStyle = useAnimatedStyle(() => ({
    opacity: statsOpacity.value,
  }));

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: buttonOpacity.value,
  }));

  // Ink spread overlay style
  const inkOverlayStyle = useAnimatedStyle(() => ({
    opacity: inkSpreadOpacity.value,
    transform: [{ scale: inkSpreadScale.value }],
  }));

  // Narrative reveal clip style
  const narrativeRevealStyle = useAnimatedStyle(() => ({
    opacity: interpolate(narrativeReveal.value, [0, 0.3, 1], [0, 0.5, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(narrativeReveal.value, [0, 1], [8, 0], Extrapolation.CLAMP) },
    ],
  }));

  // Assessment reveal style
  const assessmentRevealStyle = useAnimatedStyle(() => ({
    opacity: assessmentOpacity.value,
    transform: [
      { translateY: interpolate(assessmentOpacity.value, [0, 1], [4, 0], Extrapolation.CLAMP) },
    ],
  }));

  if (!isVisible) return null;

  return (
    <View style={styles.overlay}>
      {/* "Stamping the Ledger" animation -- plays while mission data is being secured */}
      <LedgerStampAnimation
        isVisible={showStamp && !stampComplete}
        onComplete={() => {
          setStampComplete(true);
          setShowStamp(false);
        }}
        statusText="Mission secured to vault"
      />
      <Animated.View
        style={[
          styles.panel,
          { paddingBottom: insets.bottom + Spacing.lg },
          panelStyle,
        ]}
      >
        {/* CLASSIFIED HEADER */}
        <Animated.View style={[styles.headerSection, headerStyle]}>
          <View style={styles.classifiedBadge}>
            <Text style={styles.classifiedText}>MISSION DEBRIEF</Text>
          </View>
          <View style={[styles.vibeStripe, { backgroundColor: vibeConfig.color }]} />
          <Text style={styles.missionTitle}>{mission.title}</Text>
          {debrief && !isGenerating && (
            <Text style={styles.operationName}>{debrief.operationName}</Text>
          )}
        </Animated.View>

        {/* DEBRIEF NARRATIVE with Ink Spread Effect */}
        <Animated.View style={[styles.narrativeSection, contentStyle]}>
          {isGenerating ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={Colors.gold} />
              <Text style={styles.loadingText}>Compiling field report...</Text>
            </View>
          ) : debrief ? (
            <View style={styles.narrativeWrapper}>
              {/* Ink spread overlay -- expands outward from center when report appears */}
              <Animated.View style={[styles.inkSpreadOverlay, inkOverlayStyle]} />

              {/* Narrative with reveal animation */}
              <Animated.View style={narrativeRevealStyle}>
                <View style={styles.narrativeBox}>
                  <View style={styles.narrativeDecor}>
                    <View style={styles.narrativeBar} />
                  </View>
                  <Text style={styles.narrativeText}>{debrief.narrative}</Text>
                </View>
              </Animated.View>

              {/* Assessment with delayed reveal */}
              <Animated.View style={[styles.assessmentRow, assessmentRevealStyle]}>
                <Ionicons name="shield-checkmark" size={14} color={Colors.gold} />
                <Text style={styles.assessmentText}>{debrief.assessment}</Text>
              </Animated.View>
            </View>
          ) : null}
        </Animated.View>

        {/* MISSION STATS */}
        <Animated.View style={[styles.statsSection, statsStyle]}>
          <View style={styles.statsGrid}>
            <StatChip
              icon="footsteps"
              value={stepsCompleted.toLocaleString()}
              label="Paces"
              color={vibeConfig.color}
            />
            <StatChip
              icon="time-outline"
              value={`${durationMinutes}m`}
              label="Duration"
              color={Colors.gold}
            />
            <StatChip
              icon="map-outline"
              value={`${distanceKm.toFixed(1)}km`}
              label="Distance"
              color={Colors.primary}
            />
          </View>
        </Animated.View>

        {/* DISMISS BUTTON -- AI RESILIENCE: Never disabled. Mission is already saved. */}
        <Animated.View style={[styles.buttonSection, buttonStyle]}>
          <TouchableOpacity
            style={[styles.dismissButton, { borderColor: vibeConfig.color }]}
            onPress={onDismiss}
            activeOpacity={0.8}
          >
            <Text style={[styles.dismissText, { color: vibeConfig.color }]}>
              File & Continue
            </Text>
            <Ionicons name="arrow-forward" size={18} color={vibeConfig.color} />
          </TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </View>
  );
};

// ============================================================================
// STAT CHIP
// ============================================================================

function StatChip({
  icon,
  value,
  label,
  color,
}: {
  icon: string;
  value: string;
  label: string;
  color: string;
}) {
  return (
    <View style={statStyles.chip}>
      <Ionicons name={icon as any} size={16} color={color} />
      <Text style={[statStyles.value, { color }]}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
    </View>
  );
}

const statStyles = StyleSheet.create({
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    gap: 2,
  },
  value: {
    fontSize: FontSizes.lg,
    fontWeight: '800',
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    color: Colors.charcoalLight,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(30, 28, 24, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  panel: {
    width: '90%',
    maxWidth: 380,
    backgroundColor: Colors.parchment,
    borderRadius: 20,
    paddingTop: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderWidth: 1.5,
    borderColor: Colors.goldBorder,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 20,
      },
      android: {
        elevation: 12,
      },
    }),
  },

  // -- Header --
  headerSection: {
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  classifiedBadge: {
    backgroundColor: Colors.charcoal,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 4,
    marginBottom: Spacing.sm,
  },
  classifiedText: {
    fontSize: 10,
    fontWeight: '900',
    color: Colors.goldLight,
    letterSpacing: 2,
  },
  vibeStripe: {
    width: 40,
    height: 3,
    borderRadius: 1.5,
    marginBottom: Spacing.sm,
  },
  missionTitle: {
    fontSize: FontSizes.xl,
    fontWeight: '800',
    color: Colors.charcoal,
    textAlign: 'center',
    marginBottom: 4,
  },
  operationName: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.goldDark,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },

  // -- Narrative --
  narrativeSection: {
    marginBottom: Spacing.md,
  },
  narrativeWrapper: {
    position: 'relative',
    overflow: 'hidden',
  },
  inkSpreadOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 300,
    height: 300,
    marginTop: -150,
    marginLeft: -150,
    borderRadius: 150,
    backgroundColor: Colors.gold,
    zIndex: 1,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    gap: Spacing.sm,
  },
  loadingText: {
    fontSize: FontSizes.sm,
    color: Colors.charcoalLight,
    fontStyle: 'italic',
  },
  narrativeBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    borderRadius: 12,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  narrativeDecor: {
    width: 3,
    marginRight: Spacing.sm,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  narrativeBar: {
    flex: 1,
    backgroundColor: Colors.gold,
    borderRadius: 1.5,
  },
  narrativeText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: Colors.charcoal,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  assessmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  assessmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.charcoalLight,
    flex: 1,
  },

  // -- Stats --
  statsSection: {
    marginBottom: Spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.15)',
  },

  // -- Button --
  buttonSection: {
    alignItems: 'center',
  },
  dismissButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    width: '100%',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
  },
  dismissText: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
