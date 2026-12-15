/**
 * Operative Profile Setup - "Journal Entry" Onboarding Screen
 *
 * A refined Journal-aesthetic screen where users set their Operative Name
 * and Fitness Goals. Features a "Typewriter" text reveal effect as settings
 * are confirmed, syncing data to the cloud in real-time.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { saveOperativeProfile } from '@/services/dataBackboneService';
import { SyncPulseDot } from '@/components/SyncPulseDot';

// ============================================================================
// DESIGN TOKENS
// ============================================================================

const Journal = {
  bg: '#F9F6F1',
  bgSubtle: '#F3EFE8',
  cardBg: 'rgba(255, 255, 255, 0.82)',
  cardBorder: 'rgba(212, 165, 71, 0.18)',
  charcoal: '#2C2C2E',
  slate: '#8E8E93',
  slateLight: '#AEAEB2',
  gold: '#D4A547',
  goldLight: '#E8C878',
  goldDark: '#B8893A',
  goldSubtle: 'rgba(212, 165, 71, 0.10)',
  goldBorder: 'rgba(212, 165, 71, 0.25)',
  success: '#34C759',
  shadow: 'rgba(45, 35, 20, 0.08)',
  divider: 'rgba(212, 165, 71, 0.12)',
} as const;

const FITNESS_GOALS = [
  { id: 'steps', label: 'Daily Steps', icon: 'footsteps-outline' as const, desc: 'Build a consistent walking habit' },
  { id: 'distance', label: 'Distance Goals', icon: 'navigate-outline' as const, desc: 'Cover more ground each week' },
  { id: 'explore', label: 'Explore New Areas', icon: 'compass-outline' as const, desc: 'Discover hidden gems nearby' },
  { id: 'wellness', label: 'Overall Wellness', icon: 'heart-outline' as const, desc: 'Stay active and energized' },
];

interface OperativeProfileSetupProps {
  onComplete: () => void;
}

export const OperativeProfileSetup: React.FC<OperativeProfileSetupProps> = ({
  onComplete,
}) => {
  const insets = useSafeAreaInsets();
  const [operativeName, setOperativeName] = useState('');
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Typewriter state
  const [typewriterText, setTypewriterText] = useState('');
  const [typewriterComplete, setTypewriterComplete] = useState(false);

  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const cardFade = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(30)).current;
  const confirmFade = useRef(new Animated.Value(0)).current;
  const confirmScale = useRef(new Animated.Value(0.8)).current;
  const iconFloat = useRef(new Animated.Value(0)).current;
  const buttonPulse = useRef(new Animated.Value(1)).current;

  // Background circles
  const bgCircle1 = useRef(new Animated.Value(0)).current;
  const bgCircle2 = useRef(new Animated.Value(0)).current;

  // Entrance animations
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 45,
        friction: 9,
        useNativeDriver: true,
      }),
    ]).start();

    setTimeout(() => {
      Animated.parallel([
        Animated.timing(cardFade, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.spring(cardSlide, {
          toValue: 0,
          tension: 50,
          friction: 10,
          useNativeDriver: true,
        }),
      ]).start();
    }, 200);

    // Floating icon
    Animated.loop(
      Animated.sequence([
        Animated.timing(iconFloat, { toValue: 1, duration: 2500, useNativeDriver: true }),
        Animated.timing(iconFloat, { toValue: 0, duration: 2500, useNativeDriver: true }),
      ]),
    ).start();

    // Button pulse
    Animated.loop(
      Animated.sequence([
        Animated.timing(buttonPulse, { toValue: 1.015, duration: 1800, useNativeDriver: true }),
        Animated.timing(buttonPulse, { toValue: 1, duration: 1800, useNativeDriver: true }),
      ]),
    ).start();

    // Background circles
    Animated.loop(
      Animated.sequence([
        Animated.timing(bgCircle1, { toValue: 1, duration: 6000, useNativeDriver: true }),
        Animated.timing(bgCircle1, { toValue: 0, duration: 6000, useNativeDriver: true }),
      ]),
    ).start();
    Animated.loop(
      Animated.sequence([
        Animated.timing(bgCircle2, { toValue: 1, duration: 8000, useNativeDriver: true }),
        Animated.timing(bgCircle2, { toValue: 0, duration: 8000, useNativeDriver: true }),
      ]),
    ).start();
  }, [fadeAnim, slideAnim, cardFade, cardSlide, iconFloat, buttonPulse, bgCircle1, bgCircle2]);

  const triggerHaptic = useCallback(() => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
  }, []);

  const toggleGoal = useCallback((goalId: string) => {
    triggerHaptic();
    setSelectedGoals(prev =>
      prev.includes(goalId)
        ? prev.filter(g => g !== goalId)
        : [...prev, goalId]
    );
  }, [triggerHaptic]);

  // Typewriter effect
  const runTypewriter = useCallback((text: string) => {
    setTypewriterText('');
    setTypewriterComplete(false);
    let i = 0;
    const interval = setInterval(() => {
      if (i < text.length) {
        setTypewriterText(text.substring(0, i + 1));
        i++;
      } else {
        clearInterval(interval);
        setTypewriterComplete(true);
      }
    }, 35);
    return () => clearInterval(interval);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!operativeName.trim()) return;

    triggerHaptic();
    setIsSaving(true);
    setIsSyncing(true);

    const goalsText = selectedGoals.join(', ');

    // Start typewriter
    const confirmText = `Agent "${operativeName.trim()}" registered. Goals: ${goalsText || 'General Fitness'}. Your journal is now active.`;
    const cleanupTypewriter = runTypewriter(confirmText);

    // Show confirmation card
    setShowConfirmation(true);
    Animated.parallel([
      Animated.timing(confirmFade, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.spring(confirmScale, { toValue: 1, tension: 50, friction: 8, useNativeDriver: true }),
    ]).start();

    // Save to database
    try {
      await saveOperativeProfile(operativeName.trim(), goalsText || 'General Fitness');
      setIsSyncing(false);

      // Wait for typewriter to finish then proceed
      setTimeout(() => {
        try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }

        setTimeout(() => {
          cleanupTypewriter();
          onComplete();
        }, 1200);
      }, confirmText.length * 35 + 500);
    } catch {
      setIsSyncing(false);
      setIsSaving(false);
      setShowConfirmation(false);
      cleanupTypewriter();
    }
  }, [operativeName, selectedGoals, triggerHaptic, runTypewriter, confirmFade, confirmScale, onComplete]);

  const isValid = operativeName.trim().length >= 2;

  return (
    <View style={styles.container}>
      {/* Background */}
      <View style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Journal.bg }]} />
        <Animated.View
          style={[styles.bgCircle, styles.bgCircle1, {
            opacity: bgCircle1.interpolate({ inputRange: [0, 1], outputRange: [0.04, 0.08] }),
            transform: [{ translateY: bgCircle1.interpolate({ inputRange: [0, 1], outputRange: [0, -15] }) }],
          }]}
        />
        <Animated.View
          style={[styles.bgCircle, styles.bgCircle2, {
            opacity: bgCircle2.interpolate({ inputRange: [0, 1], outputRange: [0.03, 0.07] }),
            transform: [{ translateX: bgCircle2.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) }],
          }]}
        />
        <LinearGradient
          colors={['rgba(212, 165, 71, 0.06)', 'transparent']}
          style={styles.topGradient}
        />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Floating icon */}
          <Animated.View
            style={[styles.iconContainer, {
              opacity: fadeAnim,
              transform: [{
                translateY: iconFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }),
              }],
            }]}
          >
            <LinearGradient
              colors={[Journal.gold, Journal.goldDark]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.iconGradient}
            >
              <Ionicons name="person-circle" size={56} color="#fff" />
            </LinearGradient>
            <View style={[styles.iconGlow, { backgroundColor: Journal.gold }]} />
          </Animated.View>

          {/* Title */}
          <Animated.View style={{
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          }}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>Operative Profile</Text>
              <SyncPulseDot active={isSyncing} size={8} />
            </View>
            <Text style={styles.subtitle}>
              Inscribe your identity into the journal
            </Text>
          </Animated.View>

          {/* Main Card */}
          <Animated.View
            style={[styles.card, {
              opacity: cardFade,
              transform: [{ translateY: cardSlide }],
            }]}
          >
            <BlurView intensity={40} tint="light" style={styles.cardBlur}>
              <View style={styles.cardInner}>
                {/* Operative Name Input */}
                <Text style={styles.fieldLabel}>OPERATIVE NAME</Text>
                <View style={styles.inputContainer}>
                  <Ionicons name="finger-print-outline" size={20} color={Journal.gold} style={styles.inputIcon} />
                  <TextInput
                    style={styles.textInput}
                    placeholder="Enter your codename..."
                    placeholderTextColor={Journal.slateLight}
                    value={operativeName}
                    onChangeText={setOperativeName}
                    maxLength={30}
                    autoCapitalize="words"
                    returnKeyType="done"
                    editable={!isSaving}
                  />
                </View>

                <View style={styles.divider} />

                {/* Fitness Goals */}
                <Text style={styles.fieldLabel}>MISSION OBJECTIVES</Text>
                <Text style={styles.fieldHint}>Select your primary fitness goals</Text>

                <View style={styles.goalsGrid}>
                  {FITNESS_GOALS.map((goal) => {
                    const isSelected = selectedGoals.includes(goal.id);
                    return (
                      <TouchableOpacity
                        key={goal.id}
                        style={[styles.goalChip, isSelected && styles.goalChipSelected]}
                        onPress={() => toggleGoal(goal.id)}
                        disabled={isSaving}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={goal.icon}
                          size={18}
                          color={isSelected ? '#fff' : Journal.gold}
                        />
                        <View style={styles.goalTextContainer}>
                          <Text style={[styles.goalLabel, isSelected && styles.goalLabelSelected]}>
                            {goal.label}
                          </Text>
                          <Text style={[styles.goalDesc, isSelected && styles.goalDescSelected]}>
                            {goal.desc}
                          </Text>
                        </View>
                        {isSelected && (
                          <Ionicons name="checkmark-circle" size={18} color="#fff" />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </BlurView>
          </Animated.View>

          {/* Confirmation typewriter card */}
          {showConfirmation && (
            <Animated.View
              style={[styles.confirmCard, {
                opacity: confirmFade,
                transform: [{ scale: confirmScale }],
              }]}
            >
              <View style={styles.confirmInner}>
                <View style={styles.confirmHeader}>
                  <Ionicons name="document-text-outline" size={18} color={Journal.gold} />
                  <Text style={styles.confirmTitle}>JOURNAL ENTRY CONFIRMED</Text>
                  <SyncPulseDot active={isSyncing} size={6} />
                </View>
                <View style={styles.typewriterContainer}>
                  <Text style={styles.typewriterText}>
                    {typewriterText}
                    {!typewriterComplete && <Text style={styles.cursor}>|</Text>}
                  </Text>
                </View>
                {typewriterComplete && (
                  <View style={styles.confirmFooter}>
                    <Ionicons name="checkmark-circle" size={16} color={Journal.success} />
                    <Text style={styles.confirmFooterText}>Synced to Cloud</Text>
                  </View>
                )}
              </View>
            </Animated.View>
          )}

          {/* Confirm Button */}
          {!showConfirmation && (
            <Animated.View style={[styles.buttonArea, { transform: [{ scale: isValid ? buttonPulse : 1 }] }]}>
              <TouchableOpacity
                style={[styles.goldButton, !isValid && styles.goldButtonDisabled]}
                onPress={handleConfirm}
                disabled={!isValid || isSaving}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={!isValid ? ['#C4B07A', '#A89460'] : [Journal.gold, Journal.goldDark]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.goldButtonGradient}
                >
                  <Text style={styles.goldButtonText}>
                    {isSaving ? 'Inscribing…' : 'Confirm Identity'}
                  </Text>
                  {!isSaving && (
                    <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                  )}
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.skipLink}
                onPress={onComplete}
                activeOpacity={0.7}
              >
                <Text style={styles.skipLinkText}>Set up later</Text>
              </TouchableOpacity>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Journal.bg,
  },
  bgCircle: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: Journal.gold,
  },
  bgCircle1: {
    width: 280,
    height: 280,
    top: -80,
    right: -60,
  },
  bgCircle2: {
    width: 200,
    height: 200,
    bottom: 120,
    left: -70,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 200,
  },
  scrollContent: {
    paddingHorizontal: 28,
  },

  // Icon
  iconContainer: {
    marginBottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  iconGradient: {
    width: 100,
    height: 100,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  iconGlow: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 30,
    opacity: 0.25,
    zIndex: 1,
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.6,
        shadowRadius: 24,
      },
      android: { elevation: 12 },
    }),
  },

  // Title
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: Journal.charcoal,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 15,
    color: Journal.slate,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },

  // Card
  card: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Journal.cardBorder,
    ...Platform.select({
      ios: {
        shadowColor: Journal.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 1,
        shadowRadius: 24,
      },
      android: { elevation: 6 },
    }),
  },
  cardBlur: {
    overflow: 'hidden',
    borderRadius: 20,
  },
  cardInner: {
    padding: 24,
    backgroundColor: Journal.cardBg,
  },

  // Fields
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Journal.gold,
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  fieldHint: {
    fontSize: 13,
    color: Journal.slate,
    marginBottom: 14,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Journal.goldBorder,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    color: Journal.charcoal,
    paddingVertical: Platform.OS === 'ios' ? 16 : 12,
    fontWeight: '500',
  },
  divider: {
    height: 1,
    backgroundColor: Journal.divider,
    marginVertical: 20,
  },

  // Goals
  goalsGrid: {
    gap: 10,
  },
  goalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Journal.goldBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    gap: 12,
  },
  goalChipSelected: {
    backgroundColor: Journal.gold,
    borderColor: Journal.goldDark,
  },
  goalTextContainer: {
    flex: 1,
  },
  goalLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: Journal.charcoal,
  },
  goalLabelSelected: {
    color: '#fff',
  },
  goalDesc: {
    fontSize: 12,
    color: Journal.slate,
    marginTop: 2,
  },
  goalDescSelected: {
    color: 'rgba(255, 255, 255, 0.8)',
  },

  // Confirmation typewriter card
  confirmCard: {
    marginTop: 20,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Journal.goldBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
      },
      android: { elevation: 4 },
    }),
  },
  confirmInner: {
    padding: 20,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  confirmTitle: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: Journal.gold,
    letterSpacing: 1.5,
  },
  typewriterContainer: {
    minHeight: 60,
  },
  typewriterText: {
    fontSize: 15,
    color: Journal.charcoal,
    lineHeight: 24,
    fontStyle: 'italic',
  },
  cursor: {
    color: Journal.gold,
    fontWeight: '700',
  },
  confirmFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Journal.divider,
  },
  confirmFooterText: {
    fontSize: 13,
    fontWeight: '600',
    color: Journal.success,
  },

  // Button
  buttonArea: {
    width: '100%',
    marginTop: 28,
    alignItems: 'center',
  },
  goldButton: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3,
        shadowRadius: 14,
      },
      android: { elevation: 8 },
    }),
  },
  goldButtonDisabled: {
    opacity: 0.65,
  },
  goldButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 28,
    gap: 10,
  },
  goldButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: 0.3,
  },
  skipLink: {
    marginTop: 16,
    paddingVertical: 10,
  },
  skipLinkText: {
    fontSize: 14,
    color: Journal.slate,
    fontWeight: '500',
  },
});

export default OperativeProfileSetup;
