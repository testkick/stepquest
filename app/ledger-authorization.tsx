/**
 * Ledger Authorization Screen
 *
 * 3-step onboarding sequence (HealthKit handled exclusively in healthkit-onboarding.tsx):
 *  1. Surveyor's Warrant  — ATT permission (triggered by tap)
 *  2. Operative Identity  — Name entry
 *  3. Final Seal          — Wax-seal animation + save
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
  Easing,
  Alert,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { saveOperativeProfile } from '@/services/dataBackboneService';
import { setNeedsProfileSetup } from '@/services/silentLedger';
import { useAuth } from '@/contexts/AuthContext';
import { usePermissionStatus, forcePermissionRecheck } from '@/hooks/usePermissionStatus';

// ─── Responsive layout ──────────────────────────────────────────────────────
const { width: SCREEN_WIDTH } = Dimensions.get('window');
// Cap card width so content never truncates on iPad Air (M3) or wide tablets
const MAX_CARD_WIDTH = Math.min(SCREEN_WIDTH - 48, 560);

// ─── ATT — iOS only ─────────────────────────────────────────────────────────
let requestTrackingPermissionsAsync: (() => Promise<{ status: string }>) | null = null;
if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ATT = require('expo-tracking-transparency');
    requestTrackingPermissionsAsync = ATT.requestTrackingPermissionsAsync;
  } catch { /* not available in simulator */ }
}

// ============================================================================
// DESIGN TOKENS — Leather-bound Ledger Aesthetic
// ============================================================================
const Ledger = {
  bgDark: '#1A1208',
  bgLeather: '#2C1B0E',
  bgParchment: '#3D2B1A',
  cardBg: 'rgba(61, 43, 26, 0.9)',
  cardBorder: 'rgba(200, 168, 78, 0.25)',

  gold: '#C8A84E',
  goldLight: '#E8D48B',
  goldDark: '#A68A3E',
  goldSubtle: 'rgba(200, 168, 78, 0.15)',
  goldGlow: 'rgba(200, 168, 78, 0.4)',

  textPrimary: '#E8DCC8',
  textSecondary: '#A69882',
  textMuted: '#7A6B58',

  waxRed: '#8B2500',
  waxRedLight: '#B03A20',
  waxRedDark: '#5C1800',
  sealGold: '#D4A547',

  success: '#6B8E23',
  divider: 'rgba(200, 168, 78, 0.12)',

  // Apple Health brand red
  appleHealthRed: '#FF2D55',
} as const;

// ─── Step type ───────────────────────────────────────────────────────────────
type Step = 'warrant' | 'identity' | 'seal' | 'sealLoading' | 'complete';


// ============================================================================
// Component
// ============================================================================
export default function LedgerAuthorizationScreen() {
  const insets = useSafeAreaInsets();
  const { signOut, user } = useAuth();

  const permStatus = usePermissionStatus();

  // Force a fresh permission check as soon as this screen mounts so that
  // permStatus.health reflects what happened on the healthkit-onboarding screen
  // rather than waiting for the next 8-second polling cycle.
  useEffect(() => {
    forcePermissionRecheck();
  }, []);

  const [step, setStep] = useState<Step>('warrant');
  const [operativeName, setOperativeName] = useState('');
  const [, setIsSaving] = useState(false);

  // ATT status (tracked for potential future display; currently advances immediately)

  // Loading guards for permission buttons
  const [attLoading, setAttLoading] = useState(false);

  // Typewriter
  const [typewriterText, setTypewriterText] = useState('');
  const [typewriterComplete, setTypewriterComplete] = useState(false);
  const typewriterIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Shared entrance animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;

  // Per-card animations (one set per step, reused via cardFade/cardSlide)
  const cardFade = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(20)).current;

  // Wax seal animations
  const sealScale = useRef(new Animated.Value(0)).current;
  const sealRotate = useRef(new Animated.Value(0)).current;
  const sealOpacity = useRef(new Animated.Value(0)).current;
  const stampImpact = useRef(new Animated.Value(0)).current;
  const sealGlow = useRef(new Animated.Value(0)).current;

  // Completion
  const completeFade = useRef(new Animated.Value(0)).current;
  const completeSlide = useRef(new Animated.Value(30)).current;

  // Flicker
  const flickerAnim = useRef(new Animated.Value(0.8)).current;

  // ─── Initial entrance ──────────────────────────────────────────────────────
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 10, useNativeDriver: true }),
    ]).start();

    setTimeout(() => animateCardIn(), 400);

    const flickerLoop = () => {
      Animated.sequence([
        Animated.timing(flickerAnim, {
          toValue: 0.7 + Math.random() * 0.3,
          duration: 300 + Math.random() * 400,
          useNativeDriver: true,
        }),
        Animated.timing(flickerAnim, {
          toValue: 0.85 + Math.random() * 0.15,
          duration: 200 + Math.random() * 300,
          useNativeDriver: true,
        }),
      ]).start(() => flickerLoop());
    };
    flickerLoop();

    return () => {
      if (typewriterIntervalRef.current) clearInterval(typewriterIntervalRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animateCardIn = useCallback(() => {
    cardFade.setValue(0);
    cardSlide.setValue(20);
    Animated.parallel([
      Animated.timing(cardFade, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.spring(cardSlide, { toValue: 0, tension: 50, friction: 10, useNativeDriver: true }),
    ]).start();
  }, [cardFade, cardSlide]);

  const runTypewriter = useCallback((text: string, onComplete?: () => void) => {
    setTypewriterText('');
    setTypewriterComplete(false);
    if (typewriterIntervalRef.current) clearInterval(typewriterIntervalRef.current);
    let i = 0;
    typewriterIntervalRef.current = setInterval(() => {
      if (i < text.length) {
        setTypewriterText(text.substring(0, i + 1));
        i++;
      } else {
        if (typewriterIntervalRef.current) {
          clearInterval(typewriterIntervalRef.current);
          typewriterIntervalRef.current = null;
        }
        setTypewriterComplete(true);
        onComplete?.();
      }
    }, 30);
  }, []);

  const triggerHaptic = useCallback((style = Haptics.ImpactFeedbackStyle.Light) => {
    try { Haptics.impactAsync(style); } catch { /* */ }
  }, []);

  const advanceStep = useCallback(async (next: Step) => {
    triggerHaptic();
    // When transitioning to the Final Seal step, force an awaited permission
    // recheck BEFORE rendering the seal UI so permStatus.health is current.
    // Using a sealLoading transitional state prevents the seal card from
    // appearing with stale health=false while the async check is in flight.
    if (next === 'seal') {
      setStep('sealLoading');
      await forcePermissionRecheck();
    }
    setStep(next);
    setTimeout(() => animateCardIn(), 50);
  }, [triggerHaptic, animateCardIn]);

  // ─── Handle sign out ────────────────────────────────────────────────────────
  const handleSignOut = useCallback(() => {
    triggerHaptic(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Exit & Sign Out',
      'Leave the onboarding process and sign out? Your account will remain in the archives.',
      [
        { text: 'Stay', style: 'cancel' },
        {
          text: 'Sign Out',
          onPress: async () => {
            await signOut();
            router.replace('/');
          },
        },
      ]
    );
  }, [signOut, triggerHaptic]);

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 1 — Surveyor's Warrant (ATT)
  // ══════════════════════════════════════════════════════════════════════════
  const handleGrantWarrant = useCallback(async () => {
    if (attLoading) return;
    triggerHaptic();
    setAttLoading(true);
    try {
      if (Platform.OS === 'ios' && requestTrackingPermissionsAsync) {
        await requestTrackingPermissionsAsync();
      }
      // Android / web — no ATT needed
    } catch { /* proceed regardless */ } finally {
      setAttLoading(false);
    }
    // Regardless of outcome, advance to identity
    advanceStep('identity');
  }, [attLoading, triggerHaptic, advanceStep]);

  // Skip warrant removed per App Store compliance — user must proceed through system prompt



  // ══════════════════════════════════════════════════════════════════════════
  // STEP 2 — Operative Identity (Name entry)
  // ══════════════════════════════════════════════════════════════════════════
  const isNameValid = operativeName.trim().length >= 2;

  const handleNameConfirm = useCallback(() => {
    if (!isNameValid) return;
    triggerHaptic();
    advanceStep('seal');
  }, [isNameValid, triggerHaptic, advanceStep]);

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 3 — Final Seal
  // ══════════════════════════════════════════════════════════════════════════
  const handleSealLedger = useCallback(async () => {
    triggerHaptic(Haptics.ImpactFeedbackStyle.Heavy);
    setIsSaving(true);

    // Persist immediately before animation
    try {
      await saveOperativeProfile(operativeName.trim(), 'General Fitness');
      await setNeedsProfileSetup(false);
    } catch (err) {
      console.error('Failed to save operative profile:', err);
    }

    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy); } catch { /* */ }

    Animated.sequence([
      Animated.parallel([
        Animated.timing(sealOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(sealScale, { toValue: 1.3, tension: 80, friction: 6, useNativeDriver: true }),
        Animated.timing(sealRotate, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(sealScale, { toValue: 1, tension: 120, friction: 8, useNativeDriver: true }),
        Animated.timing(stampImpact, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]),
      Animated.delay(300),
      Animated.timing(sealGlow, { toValue: 1, duration: 600, useNativeDriver: true }),
    ]).start(() => {
      try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
      setIsSaving(false);

      const confirmText = `LEDGER AUTHORIZED. Agent "${operativeName.trim()}" — all field warrants sealed. Welcome, Operative.`;
      runTypewriter(confirmText, () => {
        setStep('complete');
        Animated.parallel([
          Animated.timing(completeFade, { toValue: 1, duration: 600, useNativeDriver: true }),
          Animated.spring(completeSlide, { toValue: 0, tension: 50, friction: 10, useNativeDriver: true }),
        ]).start();
      });
    });
  }, [
    triggerHaptic, operativeName,
    sealOpacity, sealScale, sealRotate, stampImpact, sealGlow,
    runTypewriter, completeFade, completeSlide,
  ]);

  const handleComplete = useCallback(() => {
    triggerHaptic(Haptics.ImpactFeedbackStyle.Medium);
    router.replace('/');
  }, [triggerHaptic]);

  const sealRotation = sealRotate.interpolate({ inputRange: [0, 1], outputRange: ['-30deg', '0deg'] });

  // ══════════════════════════════════════════════════════════════════════════
  // Step progress label
  // ══════════════════════════════════════════════════════════════════════════
  // In the full 5-step onboarding: data-transparency(1) → healthkit(2) → location(3) → ledger(4,5)
  // Map ledger internal steps to overall onboarding progress (step 4 onwards)
  // warrant=dot4, identity=dot5, seal=dot5 (final), complete=dot5
  const STEP_TO_DOT: Record<Step, number> = {
    warrant: 4, identity: 5, sealLoading: 5, seal: 5, complete: 5,
  };
  const currentDot = STEP_TO_DOT[step];

  // ══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Background */}
      <View style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={[Ledger.bgDark, Ledger.bgLeather, Ledger.bgParchment]}
          locations={[0, 0.4, 1]}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.6)', 'transparent', 'rgba(0,0,0,0.4)']}
          locations={[0, 0.5, 1]}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View style={[styles.ambientGlow, { opacity: flickerAnim }]}>
          <LinearGradient
            colors={['rgba(200, 168, 78, 0.08)', 'transparent']}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.closeButton} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="close" size={22} color={Ledger.textSecondary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>LEDGER AUTHORIZATION</Text>
        {user ? (
          <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut} activeOpacity={0.7}>
            <Ionicons name="exit-outline" size={18} color={Ledger.textSecondary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {step !== 'complete' ? (
        <View style={styles.stepIndicator}>
          {[1, 2, 3, 4, 5].map((n) => {
            const isDone = n < currentDot;
            const isActive = n === currentDot;
            return (
              <View
                key={n}
                style={[
                  styles.stepDot,
                  isActive && styles.stepDotActive,
                  isDone && styles.stepDotDone,
                ]}
              />
            );
          })}
        </View>
      ) : null}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Embossed title */}
          <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
            <View style={styles.emblem}>
              <View style={styles.emblemCircle}>
                <Ionicons name="shield-checkmark" size={36} color={Ledger.gold} />
              </View>
              <View style={styles.emblemGlowRing} />
            </View>
            <Text style={styles.title}>Authorize Your Ledger</Text>
            <Text style={styles.subtitle}>Inscribe your identity to formalize all field operations</Text>
            <View style={styles.goldDivider}>
              <View style={styles.goldDividerLine} />
              <Ionicons name="diamond" size={10} color={Ledger.gold} />
              <View style={styles.goldDividerLine} />
            </View>
          </Animated.View>

          {step === 'warrant' ? (
            <Animated.View style={[styles.ledgerCard, styles.cardWidth, { opacity: cardFade, transform: [{ translateY: cardSlide }] }]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLine} />
                <Text style={styles.cardLabel}>THE SURVEYOR&apos;S WARRANT</Text>
                <View style={styles.cardHeaderLine} />
              </View>

              {/* Data Purpose card */}
              <View style={styles.dataPurposeCard}>
                <View style={styles.dataPurposeTitleRow}>
                  <Ionicons name="shield-checkmark" size={12} color={Ledger.gold} />
                  <Text style={styles.dataPurposeCardTitle}>DATA PURPOSE</Text>
                </View>
                <View style={[styles.dataPurposeAccessBadge, { borderColor: 'rgba(255,149,0,0.45)', backgroundColor: 'rgba(255,149,0,0.1)' }]}>
                  <Text style={[styles.dataPurposeAccessText, { color: '#FF9500' }]}>SYSTEM ACCESS: DEVICE IDENTIFIER (ATT)</Text>
                </View>
                <Text style={styles.dataPurposeExplain}>
                  Your device identifier links your discovered relics across all your devices and calibrates localized weather-based expedition events to your precise region.
                </Text>
              </View>

              <View style={styles.stepIconRow}>
                <View style={styles.stepIconCircle}>
                  <Ionicons name="eye-outline" size={30} color={Ledger.gold} />
                </View>
              </View>

              {/* Tracking purpose explanation */}
              <View style={styles.warrantExplanationRow}>
                <Ionicons name="compass" size={16} color={Ledger.gold} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stepDescription, { textAlign: 'left', marginBottom: 4 }]}>
                    The Guild requests a Device Survey Warrant.
                  </Text>
                  <Text style={[styles.stepSubtext, { textAlign: 'left', marginBottom: 0 }]}>
                    The Aetheric Ledger requires this seal to track the course of your journey and preserve your expedition records across all field devices. Without it, relics discovered on one instrument may not appear on another. Your data is never sold to third parties.
                  </Text>
                </View>
              </View>

              {/* Single 'Continue' CTA — triggers native ATT system prompt */}
              <TouchableOpacity
                style={[styles.primaryButton, attLoading && styles.buttonLoading, { marginTop: 8 }]}
                onPress={handleGrantWarrant}
                disabled={attLoading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={[Ledger.gold, Ledger.goldDark]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.primaryButtonGradient}
                ><Text style={styles.continueButtonText}>{attLoading ? 'Awaiting Response…' : 'Continue'}</Text></LinearGradient>
              </TouchableOpacity>

              <Text style={styles.warrantFootnote}>
                {'You may revoke this warrant at any time in Settings → Privacy & Security → Tracking.'}
              </Text>
            </Animated.View>
          ) : null}
          {step === 'identity' ? (
            <Animated.View style={[styles.ledgerCard, styles.cardWidth, { opacity: cardFade, transform: [{ translateY: cardSlide }] }]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLine} />
                <Text style={styles.cardLabel}>THE OPERATIVE IDENTITY</Text>
                <View style={styles.cardHeaderLine} />
              </View>

              <View style={styles.stepIconRow}>
                <View style={styles.stepIconCircle}>
                  <Ionicons name="finger-print" size={30} color={Ledger.gold} />
                </View>
              </View>

              <Text style={styles.stepDescription}>Inscribe your field codename into the ledger.</Text>
              <Text style={styles.stepSubtext}>
                {'Your operative name identifies you across all expedition dispatches and guild rankings.'}
              </Text>

              <View style={styles.inputContainer}>
                <Ionicons name="finger-print" size={20} color={Ledger.gold} style={{ marginRight: 12 }} />
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter your codename…"
                  placeholderTextColor={Ledger.textMuted}
                  value={operativeName}
                  onChangeText={setOperativeName}
                  maxLength={30}
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={handleNameConfirm}
                />
              </View>

              <TouchableOpacity
                style={[styles.primaryButton, !isNameValid && styles.proceedButtonDisabled]}
                onPress={handleNameConfirm}
                disabled={!isNameValid}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={!isNameValid ? [Ledger.textMuted, Ledger.textMuted] : [Ledger.gold, Ledger.goldDark]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.primaryButtonGradient}
                ><Text style={styles.primaryButtonText}>Confirm Identity</Text><Ionicons name="arrow-forward" size={18} color="#fff" /></LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          ) : null}
          {step === 'sealLoading' ? (
            <Animated.View style={[styles.ledgerCard, styles.cardWidth, { opacity: cardFade, transform: [{ translateY: cardSlide }] }]}>
              <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                <Ionicons name="shield-checkmark" size={36} color={Ledger.gold} />
                <Text style={[styles.stepDescription, { marginTop: 16 }]}>Verifying field authorizations…</Text>
              </View>
            </Animated.View>
          ) : null}
          {step === 'seal' ? (
            <Animated.View style={[styles.ledgerCard, styles.cardWidth, { opacity: cardFade, transform: [{ translateY: cardSlide }] }]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLine} />
                <Text style={styles.cardLabel}>THE FINAL SEAL</Text>
                <View style={styles.cardHeaderLine} />
              </View>

              <View style={styles.stepIconRow}>
                <View style={[styles.stepIconCircle, styles.sealIconCircle]}>
                  <Ionicons name="lock-closed" size={30} color="#E8DCC8" />
                </View>
              </View>

              <Text style={styles.stepDescription}>
                {`Operative "${operativeName.trim()}" — stamp your identity into the expedition map.`}
              </Text>

              {/* ── Guild Marks ───────────────────────────────────────────── */}
              <View style={styles.invoiceContainer}>
                <View style={styles.invoiceHeaderRow}>
                  <View style={styles.invoiceDividerLine} />
                  <Text style={styles.invoiceHeaderLabel}>ACTIVE GUILD MARKS</Text>
                  <View style={styles.invoiceDividerLine} />
                </View>
                <Text style={styles.invoiceSubtitle}>Seals confirmed across all field authorizations</Text>

                {/* Guild Mark 1: Health Synced */}
                <GuildMarkRow
                  icon="heart-circle"
                  iconColor={Ledger.appleHealthRed}
                  label="Health Synced"
                  description="Vitality data linked to expedition engine"
                  accentColor={Ledger.appleHealthRed}
                  granted={permStatus.health}
                />
                {/* Guild Mark 2: Location Calibrated */}
                <GuildMarkRow
                  icon="location"
                  iconColor="#5AC8FA"
                  label="Location Calibrated"
                  description="World map access and relic discovery active"
                  accentColor="#5AC8FA"
                  granted={permStatus.location}
                />
                {/* Guild Mark 3: Identity Confirmed */}
                <GuildMarkRow
                  icon="finger-print"
                  iconColor={Ledger.gold}
                  label={`Identity Confirmed — ${operativeName.trim()}`}
                  description="Operative codename inscribed in the ledger"
                  accentColor={Ledger.gold}
                  granted={true}
                />

                {/* Footer */}
                <View style={styles.invoiceFooter}>
                  <Ionicons name="shield-checkmark" size={12} color={Ledger.success} />
                  <Text style={styles.invoiceFooterText}>All guild marks active — ready for operations</Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.sealButton}
                onPress={handleSealLedger}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={[Ledger.waxRedLight, Ledger.waxRed, Ledger.waxRedDark]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.primaryButtonGradient}
                ><Ionicons name="lock-closed" size={20} color="#E8DCC8" /><Text style={styles.sealButtonText}>Seal the Ledger</Text></LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          ) : null}
          {(step === 'seal' || step === 'sealLoading' || step === 'complete') ? (
            <View style={styles.sealContainer}>
              <Animated.View style={[styles.sealGlowCircle, {
                opacity: sealGlow,
                transform: [{ scale: sealGlow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.5] }) }],
              }]} />
              <Animated.View style={[styles.waxSeal, {
                opacity: sealOpacity,
                transform: [{ scale: sealScale }, { rotate: sealRotation }],
              }]}>
                <LinearGradient
                  colors={[Ledger.waxRedLight, Ledger.waxRed, Ledger.waxRedDark]}
                  style={styles.waxSealInner}
                ><View style={styles.waxSealEmboss}><Ionicons name="shield-checkmark" size={32} color="rgba(232, 220, 200, 0.9)" /></View><Text style={styles.waxSealText}>AUTHORIZED</Text></LinearGradient>
              </Animated.View>
              <Animated.View style={[styles.stampFlash, {
                opacity: stampImpact.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.6, 0] }),
              }]} />
            </View>
          ) : null}
          {step === 'complete' ? (
            <Animated.View style={[styles.completionCard, styles.cardWidth, {
              opacity: completeFade,
              transform: [{ translateY: completeSlide }],
            }]}>
              <View style={styles.typewriterContainer}>
                <Text style={styles.typewriterText}>
                  {typewriterText}
                  {!typewriterComplete ? <Text style={styles.cursor}>▋</Text> : null}
                </Text>
              </View>

              <View style={styles.completionFooter}>
                <Ionicons name="checkmark-circle" size={16} color={Ledger.success} />
                <Text style={styles.completionFooterText}>All field warrants sealed • Ledger authorized</Text>
              </View>

              <TouchableOpacity style={styles.enterButton} onPress={handleComplete} activeOpacity={0.8}>
                <LinearGradient
                  colors={[Ledger.gold, Ledger.goldDark]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.primaryButtonGradient}
                ><Text style={styles.enterButtonText}>Begin Operations</Text><Ionicons name="arrow-forward" size={18} color="#fff" /></LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─── Guild Mark Row component ────────────────────────────────────────────────
function GuildMarkRow({
  icon,
  iconColor,
  label,
  description,
  accentColor,
  granted = true,
}: {
  icon: string;
  iconColor: string;
  label: string;
  description: string;
  accentColor: string;
  /** Whether this permission was actually granted. Defaults to true. */
  granted?: boolean;
}) {
  const badgeColor = granted ? Ledger.success : Ledger.textMuted;
  const badgeText = granted ? 'ACTIVE ✓' : 'PENDING';
  return (
    <View style={guildMarkStyles.row}>
      <View style={[guildMarkStyles.iconCircle, { borderColor: `${accentColor}50`, backgroundColor: `${accentColor}12` }]}>
        <Ionicons name={icon as any} size={16} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={guildMarkStyles.titleRow}>
          <Text style={guildMarkStyles.label} numberOfLines={1}>{label}</Text>
          <View style={[guildMarkStyles.activeBadge, { borderColor: `${badgeColor}45`, backgroundColor: `${badgeColor}18` }]}>
            <Text style={[guildMarkStyles.activeBadgeText, { color: badgeColor }]}>{badgeText}</Text>
          </View>
        </View>
        <Text style={guildMarkStyles.description}>{description}</Text>
      </View>
    </View>
  );
}

const guildMarkStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200, 168, 78, 0.08)',
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Ledger.textPrimary,
    flex: 1,
  },
  activeBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexShrink: 0,
  },
  activeBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  description: {
    fontSize: 10,
    color: Ledger.textMuted,
    lineHeight: 14,
  },
});

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Ledger.bgDark,
  },
  ambientGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  closeButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
    borderWidth: 1, borderColor: Ledger.cardBorder,
    justifyContent: 'center', alignItems: 'center',
  },
  signOutButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    borderWidth: 1, borderColor: Ledger.cardBorder,
    justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: {
    fontSize: 12, fontWeight: '800', color: Ledger.gold, letterSpacing: 3,
  },

  // Step dots
  stepIndicator: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginBottom: 10,
  },
  stepDot: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: 'rgba(200, 168, 78, 0.2)',
  },
  stepDotActive: {
    backgroundColor: Ledger.gold, width: 18,
  },
  stepDotDone: {
    backgroundColor: Ledger.goldDark,
  },

  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    alignItems: 'center',
  },

  // Emblem
  emblem: {
    alignItems: 'center',
    marginBottom: 20,
  },
  emblemCircle: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
    borderWidth: 2, borderColor: Ledger.cardBorder,
    justifyContent: 'center', alignItems: 'center', zIndex: 2,
  },
  emblemGlowRing: {
    position: 'absolute', width: 100, height: 100, borderRadius: 50,
    borderWidth: 1, borderColor: 'rgba(200, 168, 78, 0.08)',
  },

  // Title
  title: {
    fontSize: 26, fontWeight: '700', color: Ledger.textPrimary,
    textAlign: 'center', letterSpacing: 0.5, marginBottom: 8, flexShrink: 1,
  },
  subtitle: {
    fontSize: 14, color: Ledger.textSecondary, textAlign: 'center',
    lineHeight: 20, marginBottom: 16, paddingHorizontal: 20, flexShrink: 1,
  },

  // Gold divider
  goldDivider: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginBottom: 24, gap: 8,
  },
  goldDividerLine: {
    width: 50, height: 1, backgroundColor: Ledger.cardBorder,
  },

  // Card — constrains width for iPad Air (M3)
  cardWidth: {
    width: MAX_CARD_WIDTH,
  },

  // Data Purpose Card (high-contrast, bolt-on top of each calibration step)
  dataPurposeCard: {
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(200, 168, 78, 0.3)',
    backgroundColor: 'rgba(26, 18, 8, 0.7)',
    padding: 12,
    marginBottom: 14,
  },
  dataPurposeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  dataPurposeCardTitle: {
    fontSize: 9,
    fontWeight: '900',
    color: Ledger.gold,
    letterSpacing: 2,
  },
  dataPurposeAccessBadge: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  dataPurposeAccessText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  dataPurposeExplain: {
    fontSize: 11,
    color: Ledger.textSecondary,
    lineHeight: 16,
  },

  // Ledger card
  ledgerCard: {
    backgroundColor: Ledger.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Ledger.cardBorder,
    padding: 20,
    marginBottom: 20,
    alignSelf: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16 },
      android: { elevation: 8 },
    }),
  },
  cardHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginBottom: 16, gap: 10,
  },
  cardHeaderLine: {
    flex: 1, height: 1, backgroundColor: Ledger.divider,
  },
  cardLabel: {
    fontSize: 10, fontWeight: '800', color: Ledger.gold, letterSpacing: 2, flexShrink: 1,
  },

  // Step icon
  stepIconRow: {
    alignItems: 'center', marginBottom: 16,
  },
  stepIconCircle: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    borderWidth: 2, borderColor: Ledger.cardBorder,
    justifyContent: 'center', alignItems: 'center',
  },
  healthIconCircle: {
    backgroundColor: 'rgba(255, 45, 85, 0.15)',
    borderColor: 'rgba(255, 45, 85, 0.3)',
  },
  sealIconCircle: {
    backgroundColor: 'rgba(139, 37, 0, 0.25)',
    borderColor: 'rgba(176, 58, 32, 0.4)',
  },

  // Apple Health badge
  appleHealthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 45, 85, 0.12)',
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 45, 85, 0.25)',
    marginBottom: 14,
    gap: 6,
  },
  appleHealthBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: Ledger.appleHealthRed,
    letterSpacing: 0.3,
  },

  // Step text
  stepDescription: {
    fontSize: 15, fontWeight: '600', color: Ledger.textPrimary,
    textAlign: 'center', lineHeight: 22, marginBottom: 8, flexShrink: 1,
  },
  stepSubtext: {
    fontSize: 13, color: Ledger.textSecondary, textAlign: 'center',
    lineHeight: 20, marginBottom: 20, flexShrink: 1,
  },

  // Permission bullet list
  permissionRow: {
    gap: 8, marginBottom: 20,
  },
  permBullet: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(26, 18, 8, 0.4)',
    borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14,
    borderWidth: 1, borderColor: Ledger.cardBorder, gap: 10,
  },
  permBulletText: {
    fontSize: 13, color: Ledger.textPrimary, fontWeight: '500', flexShrink: 1,
  },

  // Primary action button
  primaryButton: {
    borderRadius: 12, overflow: 'hidden', marginBottom: 12,
    ...Platform.select({
      ios: { shadowColor: Ledger.gold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 10 },
      android: { elevation: 6 },
    }),
  },
  primaryButtonGradient: {
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    paddingVertical: 15, paddingHorizontal: 24, gap: 8,
  },
  primaryButtonText: {
    fontSize: 16, fontWeight: '700', color: '#fff', letterSpacing: 0.4, flexShrink: 1,
  },
  // 'Continue' button uses modern sans-serif per Apple HIG for system-action clarity
  continueButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
    letterSpacing: 0.5,
    flexShrink: 1,
    fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
  },
  buttonLoading: { opacity: 0.6 },
  proceedButtonDisabled: { opacity: 0.5 },

  // Skip button (kept for other steps)
  skipButton: {
    paddingVertical: 10, alignItems: 'center',
  },
  skipButtonText: {
    fontSize: 13, color: Ledger.textMuted, fontWeight: '600', flexShrink: 1,
  },

  // Warrant step — explanation row with map pin
  warrantExplanationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 4,
  },

  // Warrant step — two explicit paths container
  warrantPathsContainer: {
    gap: 10,
    marginBottom: 12,
  },

  // Defunct — retained for structural reference only (no longer rendered)
  proceedWithoutButton: {
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Ledger.cardBorder,
    overflow: 'hidden',
  },
  proceedWithoutButtonInner: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 20,
    gap: 8,
    backgroundColor: 'rgba(26, 18, 8, 0.4)',
  },
  proceedWithoutButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: Ledger.textSecondary,
    flexShrink: 1,
  },

  // Warrant footnote
  warrantFootnote: {
    fontSize: 11,
    color: Ledger.textMuted,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 8,
    marginBottom: 4,
    flexShrink: 1,
  },

  // Status badge
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, gap: 6, marginBottom: 10, alignSelf: 'center',
  },
  statusGranted: {
    backgroundColor: 'rgba(107, 142, 35, 0.12)',
    borderColor: 'rgba(107, 142, 35, 0.3)',
  },
  statusDenied: {
    backgroundColor: 'rgba(122, 107, 88, 0.12)',
    borderColor: 'rgba(122, 107, 88, 0.2)',
  },
  statusBadgeText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  statusGrantedText: { color: Ledger.success },
  statusDeniedText: { color: Ledger.textMuted },

  // Warrant summary
  warrantSummary: {
    backgroundColor: 'rgba(26, 18, 8, 0.4)',
    borderRadius: 10, padding: 12, marginBottom: 20,
    borderWidth: 1, borderColor: Ledger.divider, gap: 8,
  },
  warrantRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  warrantRowText: {
    flex: 1, fontSize: 13, fontWeight: '500', flexShrink: 1,
  },
  warrantRowStatus: {
    fontSize: 12, fontWeight: '700',
  },

  // Permission Invoice
  invoiceContainer: {
    backgroundColor: 'rgba(26, 18, 8, 0.6)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.2)',
    padding: 14,
    marginBottom: 20,
  },
  invoiceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  invoiceDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
  },
  invoiceHeaderLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: Ledger.gold,
    letterSpacing: 2,
  },
  invoiceSubtitle: {
    fontSize: 10,
    color: Ledger.textMuted,
    textAlign: 'center',
    marginBottom: 10,
  },
  invoiceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 10,
    marginTop: 2,
  },
  invoiceFooterText: {
    fontSize: 11,
    fontWeight: '700',
    color: Ledger.success,
    flex: 1,
  },

  // Seal button
  sealButton: {
    borderRadius: 14, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: Ledger.waxRed, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 14 },
      android: { elevation: 8 },
    }),
  },
  sealButtonText: {
    fontSize: 17, fontWeight: '700', color: '#E8DCC8', letterSpacing: 0.5, flexShrink: 1,
  },

  // Input
  inputContainer: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1.5, borderColor: Ledger.cardBorder, borderRadius: 12,
    backgroundColor: 'rgba(26, 18, 8, 0.6)', paddingHorizontal: 14, marginBottom: 16,
  },
  textInput: {
    flex: 1, fontSize: 16, color: Ledger.textPrimary,
    paddingVertical: Platform.OS === 'ios' ? 16 : 12, fontWeight: '500',
  },

  // Typewriter
  typewriterContainer: {
    backgroundColor: 'rgba(26, 18, 8, 0.5)', borderRadius: 10, padding: 14,
    marginBottom: 16, borderLeftWidth: 3, borderLeftColor: Ledger.gold,
  },
  typewriterText: {
    fontSize: 14, color: Ledger.textPrimary, lineHeight: 22,
    fontStyle: 'italic', flexShrink: 1,
  },
  cursor: { color: Ledger.gold, fontWeight: '700', fontSize: 14 },

  // Wax Seal
  sealContainer: {
    alignItems: 'center', justifyContent: 'center', minHeight: 180, marginVertical: 10,
  },
  sealGlowCircle: {
    position: 'absolute', width: 160, height: 160, borderRadius: 80,
    backgroundColor: 'rgba(139, 37, 0, 0.2)',
  },
  waxSeal: {
    width: 120, height: 120, borderRadius: 60, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: Ledger.waxRed, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.5, shadowRadius: 20 },
      android: { elevation: 12 },
    }),
  },
  waxSealInner: {
    width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center',
    borderRadius: 60, borderWidth: 3, borderColor: 'rgba(232, 220, 200, 0.2)',
  },
  waxSealEmboss: { marginBottom: 4 },
  waxSealText: {
    fontSize: 10, fontWeight: '900', color: 'rgba(232, 220, 200, 0.9)', letterSpacing: 3,
  },
  stampFlash: {
    position: 'absolute', width: 200, height: 200, borderRadius: 100,
    backgroundColor: 'rgba(200, 168, 78, 0.3)',
  },

  // Vitality + Apple Health dual brand row
  vitalityBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },

  // Privacy Ledger footnote
  privacyLedgerNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 4,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Ledger.divider,
  },
  privacyLedgerNoteText: {
    flex: 1,
    fontSize: 10,
    color: Ledger.textMuted,
    lineHeight: 15,
    flexShrink: 1,
  },

  // Completion card
  completionCard: {
    backgroundColor: Ledger.cardBg, borderRadius: 16, borderWidth: 1,
    borderColor: Ledger.cardBorder, padding: 20, marginBottom: 20, alignSelf: 'center',
  },
  completionFooter: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20,
    paddingTop: 12, borderTopWidth: 1, borderTopColor: Ledger.divider,
  },
  completionFooterText: {
    fontSize: 13, fontWeight: '600', color: Ledger.success, flexShrink: 1,
  },
  enterButton: {
    borderRadius: 12, overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: Ledger.gold, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 },
      android: { elevation: 6 },
    }),
  },
  enterButtonText: {
    fontSize: 17, fontWeight: '700', color: '#fff', letterSpacing: 0.3, flexShrink: 1,
  },
});
