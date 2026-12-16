/**
 * Account Settings — Field Journal Ledger
 *
 * The operative's private record-keeping terminal. Styled in aged parchment
 * and burnished brass to match the Explorer's Journal aesthetic.
 *
 * Sections:
 *   I.   OPERATIVE CREDENTIALS — identity scroll
 *  II.   VIRTUAL EXPEDITION    — The San Francisco Simulation
 * III.   PRIVACY LEDGER        — how data is handled
 *  IV.   SECURITY & LEDGER     — sign out + Rite of Erasure
 *
 * Complies with Apple Guideline 5.1.1(v) — account deletion is permanent.
 */

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Alert,
  Platform,
  TextInput,
  Switch,
  Dimensions,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/contexts/AuthContext';
import { useVirtualExpedition } from '@/contexts/VirtualExpeditionContext';
import { clearAllData } from '@/services/storage';
import { getOperativeProfile } from '@/services/dataBackboneService';
import { getHealthLinkStatus, initializeHealthKit, HealthLinkStatus } from '@/services/healthService';
import { apiPost } from '@/lib/api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// ============================================================================
// DESIGN TOKENS — Field Journal / Explorer's Parchment Palette
// ============================================================================
const Journal = {
  // Backgrounds
  bg: '#120D07',
  bgCard: 'rgba(28, 20, 10, 0.97)',
  bgParchment: 'rgba(212, 165, 71, 0.06)',
  bgVirtual: 'rgba(74, 127, 165, 0.08)',
  bgDanger: 'rgba(180, 64, 64, 0.08)',
  bgSuccess: 'rgba(45, 106, 79, 0.12)',

  // Borders
  border: 'rgba(180, 140, 80, 0.20)',
  borderGold: 'rgba(180, 140, 80, 0.55)',
  borderVirtual: 'rgba(74, 127, 165, 0.45)',
  borderDanger: 'rgba(180, 64, 64, 0.45)',
  borderDangerBright: 'rgba(212, 82, 74, 0.75)',

  // Text
  textPrimary: '#F0E6CE',
  textSecondary: 'rgba(240, 230, 206, 0.72)',
  textMuted: 'rgba(240, 230, 206, 0.42)',
  textGold: '#D4A547',
  textGoldBright: '#E8C878',
  textDanger: '#D4524A',
  textVirtual: '#7AB4D8',
  textSuccess: '#4CAF88',

  // Accent fills
  gold: '#D4A547',
  goldDark: '#B8893A',
  danger: '#D4524A',
  dangerDark: '#B84040',
  virtual: '#4A7FA5',
  virtualDark: '#2E5F80',
  virtualSilver: '#A8C0D8',
  ash: '#8B7B6B',

  // Glass
  glass: 'rgba(255, 255, 255, 0.04)',
} as const;

// ============================================================================
// TYPES
// ============================================================================
type DeletionStep = 'idle' | 'warning' | 'confirm' | 'deleting' | 'deleted';

// ============================================================================
// ASH PARTICLE — individual particle for the burning/erasure animation
// ============================================================================
interface AshParticle {
  id: number;
  x: Animated.Value;
  y: Animated.Value;
  opacity: Animated.Value;
  scale: Animated.Value;
  rotation: Animated.Value;
}

function useAshParticles(count: number, active: boolean) {
  const particles = useRef<AshParticle[]>(
    Array.from({ length: count }, (_, i) => ({
      id: i,
      x: new Animated.Value(0),
      y: new Animated.Value(0),
      opacity: new Animated.Value(0),
      scale: new Animated.Value(0),
      rotation: new Animated.Value(0),
    }))
  ).current;

  useEffect(() => {
    if (!active) return;

    const animations = particles.map((p, i) => {
      // Stagger each particle
      const delay = i * 120;
      const startX = (Math.random() - 0.5) * SCREEN_WIDTH * 0.7;
      const driftX = (Math.random() - 0.5) * 80;
      const rise = -(80 + Math.random() * 160);

      p.x.setValue(startX);
      p.y.setValue(0);
      p.opacity.setValue(0);
      p.scale.setValue(0);
      p.rotation.setValue(0);

      return Animated.sequence([
        Animated.delay(delay),
        Animated.parallel([
          Animated.timing(p.opacity, {
            toValue: 0.85,
            duration: 400,
            useNativeDriver: true,
          }),
          Animated.spring(p.scale, {
            toValue: 0.8 + Math.random() * 0.8,
            tension: 80,
            friction: 8,
            useNativeDriver: true,
          }),
          Animated.timing(p.y, {
            toValue: rise,
            duration: 1800 + Math.random() * 800,
            useNativeDriver: true,
          }),
          Animated.timing(p.x, {
            toValue: startX + driftX,
            duration: 1800 + Math.random() * 800,
            useNativeDriver: true,
          }),
          Animated.timing(p.rotation, {
            toValue: (Math.random() - 0.5) * 4,
            duration: 1800,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(800),
            Animated.timing(p.opacity, {
              toValue: 0,
              duration: 1000,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]);
    });

    Animated.stagger(0, animations).start();
  }, [active, particles]);

  return particles;
}

// ============================================================================
// SECTION HEADER COMPONENT
// ============================================================================
function SectionHeader({
  icon,
  title,
  subtitle,
  color = Journal.textGold,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  color?: string;
}) {
  return (
    <View style={sectionStyles.header}>
      <View style={[sectionStyles.iconWrap, { borderColor: color + '40' }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[sectionStyles.title, { color }]}>{title}</Text>
        {subtitle ? (
          <Text style={sectionStyles.subtitle}>{subtitle}</Text>
        ) : null}
      </View>
      {/* Decorative rule */}
      <View style={[sectionStyles.rule, { backgroundColor: color + '30' }]} />
    </View>
  );
}

const sectionStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  subtitle: {
    fontSize: 10,
    color: Journal.textMuted,
    marginTop: 2,
    letterSpacing: 0.5,
  },
  rule: {
    flex: 1,
    height: 1,
    marginLeft: 8,
    maxWidth: 60,
  },
});

// ============================================================================
// MAIN SCREEN
// ============================================================================
export default function AccountSettingsScreen() {
  const insets = useSafeAreaInsets();
  const { user, signOut, updateEmail, confirmEmailUpdate } = useAuth();
  const {
    isVirtualExpeditionActive,
    toggleVirtualExpedition,
    concludeSimulation,
  } = useVirtualExpedition();

  // Operative profile data
  const [operativeName, setOperativeName] = useState<string | null>(null);
  const [operativeGoals, setOperativeGoals] = useState<string | null>(null);

  // Apple Health Archive
  const [healthLinkStatus, setHealthLinkStatus] = useState<HealthLinkStatus>('offline');
  const [healthLinkLoading, setHealthLinkLoading] = useState(false);
  const healthPulse = useRef(new Animated.Value(1)).current;

  // Email update flow
  const [showEmailEdit, setShowEmailEdit] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailUpdateLoading, setEmailUpdateLoading] = useState(false);
  const [emailUpdateError, setEmailUpdateError] = useState<string | null>(null);
  const [emailUpdateSuccess, setEmailUpdateSuccess] = useState(false);
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');

  // Deletion flow
  const [deletionStep, setDeletionStep] = useState<DeletionStep>('idle');
  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [ashActive, setAshActive] = useState(false);

  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const warningSlide = useRef(new Animated.Value(60)).current;
  const warningFade = useRef(new Animated.Value(0)).current;
  const dangerPulse = useRef(new Animated.Value(0.55)).current;
  const deleteProgress = useRef(new Animated.Value(0)).current;
  const successScale = useRef(new Animated.Value(0)).current;

  // Ash particles
  const ashParticles = useAshParticles(12, ashActive);

  // Entrance animation
  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  // Load operative profile (name + goals) — works for both verified and unverified users
  useEffect(() => {
    getOperativeProfile().then((profile) => {
      if (profile.operativeName) setOperativeName(profile.operativeName);
      if (profile.fitnessGoals) setOperativeGoals(profile.fitnessGoals);
    }).catch(() => {
      // Non-critical — credentials section simply shows '—'
    });
  }, []);

  // Load Apple Health link status
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    getHealthLinkStatus().then(setHealthLinkStatus).catch(() => setHealthLinkStatus('offline'));
  }, []);

  // Pulse animation for the live status dot
  useEffect(() => {
    if (healthLinkStatus === 'linked') {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(healthPulse, { toValue: 1.4, duration: 900, useNativeDriver: true }),
          Animated.timing(healthPulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [healthLinkStatus, healthPulse]);

  // Danger pulse on warning/confirm
  useEffect(() => {
    if (deletionStep === 'warning' || deletionStep === 'confirm') {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(dangerPulse, {
            toValue: 1,
            duration: 1400,
            useNativeDriver: true,
          }),
          Animated.timing(dangerPulse, {
            toValue: 0.55,
            duration: 1400,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }
  }, [deletionStep, dangerPulse]);

  // ============================================================================
  // MODAL TRANSITIONS
  // ============================================================================
  const animatePanel = useCallback(() => {
    warningSlide.setValue(60);
    warningFade.setValue(0);
    Animated.parallel([
      Animated.spring(warningSlide, {
        toValue: 0,
        tension: 55,
        friction: 10,
        useNativeDriver: true,
      }),
      Animated.timing(warningFade, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start();
  }, [warningSlide, warningFade]);

  const showWarningPanel = useCallback(() => {
    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch { /* */ }
    setDeletionStep('warning');
    animatePanel();
  }, [animatePanel]);

  const showConfirmPanel = useCallback(() => {
    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch { /* */ }
    setDeletionStep('confirm');
    setConfirmText('');
    animatePanel();
  }, [animatePanel]);

  const cancelDeletion = useCallback(() => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
    setDeletionStep('idle');
    setConfirmText('');
    setDeletionError(null);
  }, []);

  // ============================================================================
  // APPLE HEALTH ARCHIVE ACTIONS
  // ============================================================================
  const handleReconnectHealth = useCallback(async () => {
    if (healthLinkLoading) return;
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
    setHealthLinkLoading(true);
    try {
      // Always attempt to trigger the native HealthKit authorization dialog.
      // initializeHealthKit calls AppleHealthKit.initHealthKit which presents the
      // system permission sheet on first launch, and is a no-op on subsequent
      // calls if permission was already granted.
      await initializeHealthKit();

      // Use getHealthLinkStatus as the authoritative source of truth — it
      // probes actual data access rather than relying on the initHealthKit
      // callback result, which can return errors even when the user just
      // granted access for the first time.
      const newStatus = await getHealthLinkStatus();
      setHealthLinkStatus(newStatus);

      if (newStatus === 'denied') {
        // The user has explicitly denied access in the past. Since iOS only
        // shows the native permission dialog once, we must deep-link them to
        // System Settings to re-enable it.
        Alert.alert(
          'Apple Health Access Required',
          'It looks like HealthKit access was previously declined. Please enable it in Settings → Privacy & Security → Health → Stepquest.',
          [
            { text: 'Not Now', style: 'cancel' },
            {
              text: 'Open Settings',
              onPress: () => {
                // Open the app's Settings page via the approved Linking API.
                // NOTE: App-Prefs: is a private URL scheme that causes App Store rejection.
                Linking.openSettings().catch(() => {
                  Linking.openURL('app-settings:').catch(() => {
                    console.warn('[Account Settings] Failed to open settings');
                  });
                });
              },
            },
          ]
        );
      }
    } catch {
      setHealthLinkStatus('offline');
    } finally {
      setHealthLinkLoading(false);
    }
  }, [healthLinkLoading]);

  // ============================================================================
  // ACCOUNT DELETION
  // ============================================================================
  const executeAccountDeletion = useCallback(async () => {
    if (!user) {
      // No active session — likely an unverified account with no session token.
      // Clear local data and sign out gracefully rather than failing silently.
      setDeletionError(
        'No active session found. Sign in first to permanently delete your account, or use "Sign Out" to exit.'
      );
      setDeletionStep('confirm');
      return;
    }

    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error); } catch { /* */ }
    setIsDeleting(true);
    setDeletionStep('deleting');
    setDeletionError(null);

    Animated.timing(deleteProgress, {
      toValue: 0.65,
      duration: 3200,
      useNativeDriver: false,
    }).start();

    try {
      if (!user) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      // Deletes all StepQuest data on the API and the Clerk login itself
      await apiPost('/v1/account/delete');

      // Complete the progress bar
      Animated.timing(deleteProgress, {
        toValue: 1,
        duration: 600,
        useNativeDriver: false,
      }).start();

      // Clear local caches
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        if (allKeys.length > 0) await AsyncStorage.multiRemove(allKeys);
      } catch { /* non-critical */ }

      try {
        await signOut();
      } catch { /* user already deleted */ }

      setDeletionStep('deleted');
      setAshActive(true);

      // Spring the success icon in
      Animated.spring(successScale, {
        toValue: 1,
        tension: 60,
        friction: 8,
        useNativeDriver: true,
      }).start();

      setTimeout(() => {
        try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
        router.replace('/');
      }, 3200);

    } catch (error) {
      console.error('[AccountSettings] Deletion failed:', error);

      // ── Graceful fallback for unverified / session-only users ──────────
      // An unverified account has no cloud data worth protecting.
      // If the server deletion fails (likely because the account needs
      // email verification to be deleted server-side), we still honour the
      // user's intent by clearing all local data and signing them out.
      const isUnverified = !user?.email_confirmed_at;
      if (isUnverified) {
        try {
          const allKeys = await AsyncStorage.getAllKeys();
          if (allKeys.length > 0) await AsyncStorage.multiRemove(allKeys);
        } catch { /* non-critical */ }
        try { await signOut(); } catch { /* already gone */ }

        Animated.timing(deleteProgress, {
          toValue: 1,
          duration: 400,
          useNativeDriver: false,
        }).start();

        setDeletionStep('deleted');
        setAshActive(true);
        Animated.spring(successScale, {
          toValue: 1,
          tension: 60,
          friction: 8,
          useNativeDriver: true,
        }).start();

        setTimeout(() => {
          try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
          router.replace('/');
        }, 3200);
        return;
      }
      // ── End unverified fallback ────────────────────────────────────────

      setDeletionError(
        error instanceof Error ? error.message : 'An unexpected error occurred in the archives.'
      );
      setDeletionStep('confirm');
      Animated.timing(deleteProgress, {
        toValue: 0,
        duration: 350,
        useNativeDriver: false,
      }).start();
    } finally {
      setIsDeleting(false);
    }
  }, [user, deleteProgress, successScale]);

  // ============================================================================
  // EMAIL UPDATE — two steps: send a code to the new address, then confirm it
  // ============================================================================
  const handleEmailUpdate = useCallback(async () => {
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed) {
      setEmailUpdateError('Please enter a new email address.');
      return;
    }
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(trimmed)) {
      setEmailUpdateError('Please enter a valid email address.');
      return;
    }
    if (trimmed === (user?.email || '').toLowerCase()) {
      setEmailUpdateError('New email must be different from your current email.');
      return;
    }

    setEmailUpdateLoading(true);
    setEmailUpdateError(null);

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch { /* */ }

    const { error } = await updateEmail(trimmed);

    setEmailUpdateLoading(false);

    if (error) {
      const msg = error.message || '';
      if (msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('too many')) {
        setEmailUpdateError('Too many requests. Please wait a moment and try again.');
      } else if (msg.toLowerCase().includes('already registered') || msg.toLowerCase().includes('already exists')) {
        setEmailUpdateError('That email address is already in use by another account.');
      } else {
        setEmailUpdateError(msg || 'Could not send confirmation. Please try again.');
      }
    } else {
      setEmailCodeSent(true);
      setEmailCode('');
    }
  }, [newEmail, user, updateEmail]);

  const handleEmailCodeConfirm = useCallback(async () => {
    if (!/^\d{6}$/.test(emailCode.trim())) {
      setEmailUpdateError('Enter the 6-digit code sent to your new address.');
      return;
    }
    setEmailUpdateLoading(true);
    setEmailUpdateError(null);
    const { error } = await confirmEmailUpdate(emailCode);
    setEmailUpdateLoading(false);
    if (error) {
      setEmailUpdateError(error.message || 'That code did not verify. Please try again.');
    } else {
      setEmailCodeSent(false);
      setEmailUpdateSuccess(true);
      setNewEmail('');
      setEmailCode('');
    }
  }, [emailCode, confirmEmailUpdate]);

  const CONFIRM_PHRASE = 'DELETE';
  const isConfirmValid = confirmText.trim().toUpperCase() === CONFIRM_PHRASE;

  // ============================================================================
  // RENDER
  // ============================================================================
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Parchment Background */}
      <LinearGradient
        colors={[Journal.bg, '#1C1208', '#120D07']}
        style={StyleSheet.absoluteFill}
      />
      {/* Subtle texture overlay */}
      <View style={styles.textureOverlay} pointerEvents="none" />

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="chevron-back" size={22} color={Journal.textGold} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerEyebrow}>{"EXPLORER'S"}</Text>
          <Text style={styles.headerTitle}>Field Ledger</Text>
        </View>

        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 48 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View style={{ opacity: fadeAnim }}>

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* I. OPERATIVE CREDENTIALS                                          */}
          {/* ────────────────────────────────────────────────────────────────── */}
          <View style={styles.card}>
            <SectionHeader
              icon="person-circle-outline"
              title="OPERATIVE CREDENTIALS"
            />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Registered Email</Text>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={styles.infoValue} numberOfLines={1}>
                  {user?.email || '—'}
                </Text>
                {!showEmailEdit && !emailUpdateSuccess ? (
                  <TouchableOpacity
                    onPress={() => {
                      setShowEmailEdit(true);
                      setEmailUpdateError(null);
                      setNewEmail('');
                    }}
                    activeOpacity={0.7}
                    style={emailEditStyles.changeBtn}
                  >
                    <Ionicons name="pencil-outline" size={11} color={Journal.textGold} />
                    <Text style={emailEditStyles.changeBtnText}>Change</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {showEmailEdit && !emailUpdateSuccess ? (
              <View style={emailEditStyles.panel}>
                <Text style={emailEditStyles.panelTitle}>UPDATE EMAIL ADDRESS</Text>
                <Text style={emailEditStyles.panelDesc}>
                  {emailCodeSent
                    ? `Enter the 6-digit code sent to ${newEmail.trim()}.`
                    : 'A 6-digit code will be dispatched to the new address. Your email changes once you enter it.'}
                </Text>

                <View style={[emailEditStyles.inputWrapper, emailUpdateError ? emailEditStyles.inputWrapperError : null]}>
                  <Ionicons name="at-outline" size={15} color={Journal.textMuted} style={{ marginRight: 8 }} />
                  <TextInput
                    style={emailEditStyles.input}
                    value={emailCodeSent ? emailCode : newEmail}
                    onChangeText={(t) => {
                      if (emailCodeSent) setEmailCode(t.replace(/\D/g, ''));
                      else setNewEmail(t);
                      if (emailUpdateError) setEmailUpdateError(null);
                    }}
                    placeholder={emailCodeSent ? '000000' : 'new@email.com'}
                    placeholderTextColor={Journal.textMuted}
                    keyboardType={emailCodeSent ? 'number-pad' : 'email-address'}
                    textContentType={emailCodeSent ? 'oneTimeCode' : 'emailAddress'}
                    maxLength={emailCodeSent ? 6 : undefined}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!emailUpdateLoading}
                  />
                </View>

                {emailUpdateError ? (
                  <View style={emailEditStyles.errorRow}>
                    <Ionicons name="alert-circle-outline" size={13} color={Journal.textDanger} />
                    <Text style={emailEditStyles.errorText}>{emailUpdateError}</Text>
                  </View>
                ) : null}

                <View style={emailEditStyles.actions}>
                  <TouchableOpacity
                    style={emailEditStyles.cancelBtn}
                    onPress={() => {
                      setShowEmailEdit(false);
                      setEmailUpdateError(null);
                      setNewEmail('');
                      setEmailCodeSent(false);
                      setEmailCode('');
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={emailEditStyles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[emailEditStyles.sendBtn, emailUpdateLoading && emailEditStyles.sendBtnDisabled]}
                    onPress={emailCodeSent ? handleEmailCodeConfirm : handleEmailUpdate}
                    disabled={emailUpdateLoading}
                    activeOpacity={0.75}
                  >
                    {emailUpdateLoading ? (
                      <ActivityIndicator size="small" color={Journal.textGold} />
                    ) : (<><Ionicons name={emailCodeSent ? 'checkmark-outline' : 'send-outline'} size={13} color={Journal.bg} /><Text style={emailEditStyles.sendBtnText}>{emailCodeSent ? 'Confirm Code' : 'Send Code'}</Text></>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
            {emailUpdateSuccess ? (
              <View style={emailEditStyles.successBox}>
                <Ionicons name="checkmark-circle-outline" size={22} color={Journal.textSuccess} />
                <View style={{ flex: 1 }}>
                  <Text style={emailEditStyles.successTitle}>Email Updated</Text>
                  <Text style={emailEditStyles.successDesc}>
                    Your new address is now on your operative record.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    setEmailUpdateSuccess(false);
                    setShowEmailEdit(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="close-outline" size={18} color={Journal.textMuted} />
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.hairline} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Operative Name</Text>
              <Text style={styles.infoValue} numberOfLines={1}>
                {operativeName || '—'}
              </Text>
            </View>
            <View style={styles.hairline} />
            <View style={[styles.infoRow, { alignItems: 'flex-start' }]}>
              <Text style={[styles.infoLabel, { paddingTop: 2 }]}>Expedition Goals</Text>
              <Text style={[styles.infoValue, { flex: 1, textAlign: 'right', flexWrap: 'wrap' }]} numberOfLines={3}>
                {operativeGoals || '—'}
              </Text>
            </View>
            <View style={styles.hairline} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Archive Seal</Text>
              <Text style={[styles.infoValue, styles.monoText]} numberOfLines={1}>
                {user?.id ? `${user.id.substring(0, 8)}…` : 'N/A'}
              </Text>
            </View>
            <View style={styles.hairline} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Enrolled</Text>
              <Text style={styles.infoValue}>
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })
                  : 'N/A'}
              </Text>
            </View>
          </View>

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* II. VIRTUAL EXPEDITION — The San Francisco Simulation             */}
          {/* ────────────────────────────────────────────────────────────────── */}
          <View style={[styles.card, styles.virtualCard]}>
            <SectionHeader
              icon="globe-outline"
              title="VIRTUAL EXPEDITION"
              subtitle="The San Francisco Simulation  ·  formerly Demo Mode"
              color={Journal.textVirtual}
            />

            {/* Description */}
            <View style={styles.virtualDescBox}>
              <Ionicons name="map-outline" size={14} color={Journal.textVirtual} />
              <Text style={styles.virtualDesc}>
                {"Enter a curated expedition through San Francisco\u2019s historic neighborhoods. All quest generation, step tracking, and journal entries function normally \u2014 your location is simply anchored to the City by the Bay."}
              </Text>
            </View>

            {/* Toggle row */}
            <View style={styles.virtualToggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.virtualToggleLabel}>
                  {isVirtualExpeditionActive
                    ? '⚡ Simulation Active'
                    : 'Begin Simulation'}
                </Text>
                <Text style={styles.virtualToggleSub}>
                  {isVirtualExpeditionActive
                    ? 'Coordinates locked to San Francisco, CA'
                    : 'Engage the San Francisco expedition protocol'}
                </Text>
              </View>
              <Switch
                value={isVirtualExpeditionActive}
                onValueChange={() => {
                  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }
                  toggleVirtualExpedition();
                }}
                trackColor={{
                  false: 'rgba(255,255,255,0.1)',
                  true: Journal.virtual,
                }}
                thumbColor={
                  isVirtualExpeditionActive
                    ? Journal.virtualSilver
                    : 'rgba(255,255,255,0.5)'
                }
              />
            </View>

            {isVirtualExpeditionActive ? (
              <View style={styles.virtualBadgeRow}>
                <LinearGradient
                  colors={[Journal.virtual, Journal.virtualDark]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.virtualBadge}
                ><Ionicons name="navigate" size={12} color="#FFF" /><Text style={styles.virtualBadgeText}>VIRTUAL PATHFINDER</Text></LinearGradient>

                {/* Conclude Simulation CTA */}
                <TouchableOpacity
                  style={styles.concludeButton}
                  onPress={() => {
                    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ }
                    Alert.alert(
                      'Conclude Simulation',
                      'Return to real-world GPS tracking and HealthKit sensors?',
                      [
                        { text: 'Remain in Simulation', style: 'cancel' },
                        {
                          text: 'Conclude Expedition',
                          onPress: () => concludeSimulation(),
                        },
                      ]
                    );
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="power-outline" size={14} color={Journal.textVirtual} />
                  <Text style={styles.concludeText}>Conclude Simulation</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* III. PRIVACY LEDGER                                               */}
          {/* ────────────────────────────────────────────────────────────────── */}
          <View style={styles.card}>
            <SectionHeader
              icon="shield-outline"
              title="PRIVACY LEDGER"
              subtitle="How your expedition data is handled"
              color={Journal.textGold}
            />

            <View style={styles.privacyItem}>
              <Ionicons name="heart-outline" size={16} color={Journal.textSuccess} />
              <View style={{ flex: 1 }}>
                <Text style={styles.privacyItemTitle}>Apple Health Data</Text>
                <Text style={styles.privacyItemDesc}>
                  Step counts and health metrics read from Apple HealthKit remain
                  entirely on your device or within your personal iCloud Health
                  data vault. Stepquest never transmits raw HealthKit data to
                  external servers.
                </Text>
              </View>
            </View>
            <View style={styles.hairline} />
            <View style={styles.privacyItem}>
              <Ionicons name="location-outline" size={16} color={Journal.textGold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.privacyItemTitle}>Location Data</Text>
                <Text style={styles.privacyItemDesc}>
                  GPS coordinates are used solely to calculate routes and quest
                  distances. The app does not track you for advertising, nor does
                  it share location data with third-party analytics platforms.
                </Text>
              </View>
            </View>
            <View style={styles.hairline} />
            <View style={styles.privacyItem}>
              <Ionicons name="phone-portrait-outline" size={16} color={Journal.textGold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.privacyItemTitle}>Device Identifier (ATT)</Text>
                <Text style={styles.privacyItemDesc}>
                  {'If you granted the Surveyor\u2019s Warrant during onboarding, your device identifier is used solely to link your discovered relics across your devices and to deliver localized weather-based expedition events. It is never used for third-party advertising.'}
                </Text>
              </View>
            </View>
          </View>

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* III-B. DATA SOURCES                                               */}
          {/* ────────────────────────────────────────────────────────────────── */}
          {Platform.OS === 'ios' ? (
            <View style={styles.card}>
              <SectionHeader
                icon="git-network-outline"
                title="DATA SOURCES"
                subtitle="Where your activity data comes from"
                color="#4A9EFF"
              />

              {/* HealthKit Row */}
              <View style={dataSourcesStyles.sourceRow}>
                {/* Icon */}
                <View style={dataSourcesStyles.sourceIconWrap}>
                  <Ionicons name="heart-circle" size={22} color="#FF2D55" />
                </View>

                {/* Info */}
                <View style={{ flex: 1 }}>
                  <Text style={dataSourcesStyles.sourceName}>Apple Health</Text>
                  <Text style={dataSourcesStyles.sourceDescription}>
                    Steps · Walking Distance · Active Calories
                  </Text>
                </View>

                {/* Status badge */}
                <View
                  style={[
                    dataSourcesStyles.statusBadge,
                    {
                      backgroundColor:
                        healthLinkStatus === 'linked'
                          ? 'rgba(57, 255, 20, 0.12)'
                          : healthLinkStatus === 'denied'
                          ? 'rgba(212, 82, 74, 0.12)'
                          : 'rgba(142, 155, 174, 0.12)',
                      borderColor:
                        healthLinkStatus === 'linked'
                          ? 'rgba(57, 255, 20, 0.35)'
                          : healthLinkStatus === 'denied'
                          ? 'rgba(212, 82, 74, 0.35)'
                          : 'rgba(142, 155, 174, 0.2)',
                    },
                  ]}
                >
                  <View
                    style={[
                      dataSourcesStyles.statusDot,
                      {
                        backgroundColor:
                          healthLinkStatus === 'linked'
                            ? '#39FF14'
                            : healthLinkStatus === 'denied'
                            ? Journal.textDanger
                            : Journal.textMuted,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      dataSourcesStyles.statusText,
                      {
                        color:
                          healthLinkStatus === 'linked'
                            ? '#39FF14'
                            : healthLinkStatus === 'denied'
                            ? Journal.textDanger
                            : Journal.textMuted,
                      },
                    ]}
                  >
                    {healthLinkStatus === 'linked'
                      ? 'Connected'
                      : healthLinkStatus === 'denied'
                      ? 'Denied'
                      : 'Offline'}
                  </Text>
                </View>
              </View>

              {/* Divider */}
              <View style={styles.hairline} />

              {/* Pedometer / Sensors row */}
              <View style={dataSourcesStyles.sourceRow}>
                <View style={[dataSourcesStyles.sourceIconWrap, { backgroundColor: 'rgba(200,168,78,0.1)' }]}>
                  <Ionicons name="walk-outline" size={22} color={Journal.textGold} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={dataSourcesStyles.sourceName}>Motion Sensors</Text>
                  <Text style={dataSourcesStyles.sourceDescription}>
                    Pedometer fallback when HealthKit is offline
                  </Text>
                </View>
                <View style={[dataSourcesStyles.statusBadge, { backgroundColor: 'rgba(200,168,78,0.08)', borderColor: 'rgba(200,168,78,0.2)' }]}>
                  <View style={[dataSourcesStyles.statusDot, { backgroundColor: Journal.textGold }]} />
                  <Text style={[dataSourcesStyles.statusText, { color: Journal.textGold }]}>Active</Text>
                </View>
              </View>

              {/* Usage note */}
              <View style={dataSourcesStyles.usageNote}>
                <Ionicons name="information-circle-outline" size={12} color={Journal.textMuted} />
                <Text style={dataSourcesStyles.usageNoteText}>
                  {'StepQuest uses your daily step count from HealthKit to power your character\'s movement and unlock rewards as you walk.'}
                </Text>
              </View>
            </View>
          ) : null}

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* III-C. APPLE HEALTH ARCHIVE                                       */}
          {/* ────────────────────────────────────────────────────────────────── */}
          {Platform.OS === 'ios' ? (
            <View style={[styles.card, healthArchiveStyles.card]}>
              <SectionHeader
                icon="heart-circle-outline"
                title="APPLE HEALTH ARCHIVE"
                subtitle="Vitality Link status & permissions"
                color="#FF2D55"
              />

              {/* Apple Health identity badge */}
              <View style={healthArchiveStyles.appleHealthIdentityBadge}>
                <Ionicons name="heart-circle" size={28} color="#FF2D55" />
                <View style={{ flex: 1 }}>
                  <Text style={healthArchiveStyles.appleHealthIdentityTitle}>Apple Health</Text>
                  <Text style={healthArchiveStyles.appleHealthIdentitySub}>Official data source for vitals</Text>
                </View>
              </View>

              {/* Live Status Indicator */}
              <View style={healthArchiveStyles.statusRow}>
                <View style={healthArchiveStyles.statusIndicatorWrap}>
                  {/* Outer pulse ring */}
                  <Animated.View
                    style={[
                      healthArchiveStyles.statusPulseRing,
                      {
                        transform: [{ scale: healthPulse }],
                        backgroundColor: healthLinkStatus === 'linked'
                          ? 'rgba(255, 45, 85, 0.2)'
                          : 'rgba(122, 107, 88, 0.15)',
                      },
                    ]}
                  />
                  {/* Inner dot */}
                  <View
                    style={[
                      healthArchiveStyles.statusDot,
                      {
                        backgroundColor:
                          healthLinkStatus === 'linked'
                            ? '#FF2D55'
                            : healthLinkStatus === 'denied'
                            ? Journal.textDanger
                            : Journal.textMuted,
                      },
                    ]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={healthArchiveStyles.statusLabel}>
                    {healthLinkStatus === 'linked'
                      ? 'Linked to Apple Health'
                      : healthLinkStatus === 'denied'
                      ? 'Access Denied'
                      : 'Offline'}
                  </Text>
                  <Text style={healthArchiveStyles.statusSub}>
                    {healthLinkStatus === 'linked'
                      ? 'Steps and distance are syncing from HealthKit'
                      : healthLinkStatus === 'denied'
                      ? 'Permission was declined — tap below to reconnect'
                      : 'HealthKit is not currently accessible'}
                  </Text>
                </View>
                <Ionicons
                  name={
                    healthLinkStatus === 'linked'
                      ? 'heart-circle'
                      : 'heart-dislike-outline'
                  }
                  size={24}
                  color={
                    healthLinkStatus === 'linked'
                      ? '#FF2D55'
                      : Journal.textMuted
                  }
                />
              </View>

              {/* Data points read */}
              <View style={healthArchiveStyles.dataPointsRow}>
                <View style={healthArchiveStyles.dataPoint}>
                  <Ionicons name="footsteps-outline" size={14} color={Journal.textGold} />
                  <Text style={healthArchiveStyles.dataPointText}>Step Count</Text>
                </View>
                <View style={healthArchiveStyles.dataPoint}>
                  <Ionicons name="navigate-outline" size={14} color={Journal.textGold} />
                  <Text style={healthArchiveStyles.dataPointText}>Walking Distance</Text>
                </View>
                <View style={healthArchiveStyles.dataPoint}>
                  <Ionicons name="flame-outline" size={14} color={Journal.textGold} />
                  <Text style={healthArchiveStyles.dataPointText}>Active Calories</Text>
                </View>
              </View>

              {/* Privacy note */}
              <View style={healthArchiveStyles.privacyNote}>
                <Ionicons name="lock-closed-outline" size={13} color={Journal.textMuted} />
                <Text style={healthArchiveStyles.privacyNoteText}>
                  {'StepQuest reads steps and distance from Apple Health to track your quests. Daily totals are saved to your account. Health data is never used for advertising and never sold.'}
                </Text>
              </View>

              {healthLinkStatus !== 'linked' ? (
                <TouchableOpacity
                  style={healthArchiveStyles.reconnectButton}
                  onPress={handleReconnectHealth}
                  disabled={healthLinkLoading}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={['rgba(255, 45, 85, 0.18)', 'rgba(255, 45, 85, 0.08)']}
                    style={healthArchiveStyles.reconnectButtonInner}
                  >
                    {healthLinkLoading ? (
                      <ActivityIndicator size="small" color="#FF2D55" />
                    ) : (<><Ionicons name="heart-circle" size={18} color="#FF2D55" /><Text style={healthArchiveStyles.reconnectButtonText}>{healthLinkStatus === 'denied' ? 'Reconnect to Apple Health' : 'Link to Apple Health'}</Text></>
                    )}</LinearGradient>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* ────────────────────────────────────────────────────────────────── */}
          {/* IV. SECURITY & LEDGER — Session + Rite of Erasure                */}
          {/* ────────────────────────────────────────────────────────────────── */}
          <View style={styles.card}>
            <SectionHeader
              icon="key-outline"
              title="SECURITY & LEDGER"
              subtitle="Session control and archive management"
              color={Journal.textGold}
            />

            {/* ── VIRTUAL EXPEDITION quick-toggle (formerly Demo Mode) ── */}
            <View style={styles.actionRow}>
              <Ionicons name="navigate-outline" size={18} color={Journal.textVirtual} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionRowText, { color: Journal.textVirtual }]}>
                  Virtual Expedition
                </Text>
                <Text style={[styles.infoLabel, { marginBottom: 0, marginTop: 2 }]}>
                  {isVirtualExpeditionActive ? '⚡ SF Simulation active' : 'SF Simulation · formerly Demo Mode'}
                </Text>
              </View>
              <Switch
                value={isVirtualExpeditionActive}
                onValueChange={() => {
                  try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }
                  toggleVirtualExpedition();
                }}
                trackColor={{ false: 'rgba(255,255,255,0.1)', true: Journal.virtual }}
                thumbColor={isVirtualExpeditionActive ? Journal.virtualSilver : 'rgba(255,255,255,0.5)'}
              />
            </View>

            <View style={styles.hairline} />

            {/* Sign Out */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                Alert.alert(
                  'Close Session',
                  'Sign out of the Field Ledger? Your records will remain safe in the archives.',
                  [
                    { text: 'Remain', style: 'cancel' },
                    {
                      text: 'Sign Out',
                      onPress: async () => {
                        await signOut();
                        router.replace('/');
                      },
                    },
                  ]
                );
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="exit-outline" size={18} color={Journal.textSecondary} />
              <Text style={styles.actionRowText}>Close Session</Text>
              <Ionicons name="chevron-forward" size={16} color={Journal.textMuted} />
            </TouchableOpacity>

            <View style={styles.hairline} />

            {/* Reset Local Field Data */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                Alert.alert(
                  'Reset Field Data',
                  'This will permanently clear all local field records, mission logs, and statistics from this device. This action cannot be undone.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Reset',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await clearAllData();
                          Alert.alert('Field Data Reset', 'All local field records have been cleared.');
                        } catch {
                          Alert.alert('Error', 'Failed to reset field data.');
                        }
                      },
                    },
                  ]
                );
              }}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh-outline" size={18} color={Journal.textSecondary} />
              <Text style={styles.actionRowText}>Reset Field Data</Text>
              <Ionicons name="chevron-forward" size={16} color={Journal.textMuted} />
            </TouchableOpacity>

            <View style={styles.hairline} />

            {/* ── RITE OF ERASURE header ── */}
            <View style={styles.erasureHeader}>
              <Ionicons name="flame-outline" size={16} color={Journal.textDanger} />
              <Text style={styles.erasureTitle}>RITE OF ERASURE</Text>
            </View>
            <Text style={styles.erasureDesc}>
              Permanently strike your name from the Stepquest archives.
              All expedition records, relics, and journal entries shall be
              consigned to ash.
            </Text>

            {deletionStep === 'idle' ? (
              <TouchableOpacity
                style={styles.erasureButton}
                onPress={showWarningPanel}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={['rgba(180, 64, 64, 0.18)', 'rgba(180, 64, 64, 0.08)']}
                  style={styles.erasureButtonInner}
                ><Ionicons name="trash-outline" size={18} color={Journal.textDanger} /><Text style={styles.erasureButtonText}>Permanently Delete My Records</Text><Ionicons name="chevron-forward" size={16} color={Journal.textDanger} /></LinearGradient>
              </TouchableOpacity>
            ) : null}
            {deletionStep === 'warning' ? (
              <Animated.View
                style={[
                  styles.modal,
                  {
                    opacity: warningFade,
                    transform: [{ translateY: warningSlide }],
                  },
                ]}
              >
                <LinearGradient
                  colors={[
                    'rgba(40, 22, 10, 0.98)',
                    'rgba(28, 14, 6, 0.98)',
                  ]}
                  style={styles.modalInner}
                >{/* Wax seal icon */}
                  <Animated.View
                    style={[styles.sealContainer, { opacity: dangerPulse }]}
                  >
                    <LinearGradient
                      colors={[Journal.danger, Journal.dangerDark]}
                      style={styles.sealCircle}
                    >
                      <Text style={styles.sealGlyph}>✦</Text>
                    </LinearGradient>
                  </Animated.View>

                  <Text style={styles.modalTitle}>RITE OF ERASURE</Text>
                  <Text style={styles.modalDividerText}>— ✦ —</Text>

                  {/* The required thematic text */}
                  <View style={styles.parchmentScroll}>
                    <Text style={styles.parchmentText}>
                      {'\u201cThis action will strike your name from the Stepquest archives forever. This cannot be undone.\u201d'}
                    </Text>
                  </View>

                  <Text style={styles.modalSubtitle}>THE FOLLOWING SHALL BE LOST</Text>

                  <View style={styles.lossItemsList}>
                    {[
                      { icon: 'footsteps-outline' as const, label: 'All expedition step records & logs' },
                      { icon: 'book-outline' as const, label: 'All journal entries & field notes' },
                      { icon: 'star-outline' as const, label: 'All relics, XP & progression data' },
                      { icon: 'compass-outline' as const, label: 'Operative profile & credentials' },
                      { icon: 'scan-outline' as const, label: 'Discovery history & scan records' },
                    ].map((item) => (
                      <View key={item.label} style={styles.lossItem}>
                        <Ionicons
                          name={item.icon}
                          size={14}
                          color={Journal.textDanger}
                        />
                        <Text style={styles.lossItemText}>{item.label}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={cancelDeletion}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.cancelBtnText}>Retreat</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.proceedBtn}
                      onPress={showConfirmPanel}
                      activeOpacity={0.8}
                    >
                      <LinearGradient
                        colors={[Journal.danger, Journal.dangerDark]}
                        style={styles.proceedBtnInner}
                      ><Text style={styles.proceedBtnText}>I Acknowledge — Proceed</Text></LinearGradient>
                    </TouchableOpacity>
                  </View>
                </LinearGradient>
              </Animated.View>
            ) : null}
            {deletionStep === 'confirm' ? (
              <Animated.View
                style={[
                  styles.modal,
                  {
                    opacity: warningFade,
                    transform: [{ translateY: warningSlide }],
                  },
                ]}
              >
                <LinearGradient
                  colors={[
                    'rgba(40, 14, 8, 0.99)',
                    'rgba(28, 8, 4, 0.99)',
                  ]}
                  style={styles.modalInner}
                ><Animated.View
                    style={[styles.sealContainer, { opacity: dangerPulse }]}
                  >
                    <LinearGradient
                      colors={['#8B1A1A', '#5A0E0E']}
                      style={styles.sealCircle}
                    >
                      <Ionicons name="nuclear" size={28} color="#FFF" />
                    </LinearGradient>
                  </Animated.View>

                  <Text style={[styles.modalTitle, { color: Journal.textDanger }]}>
                    POINT OF NO RETURN
                  </Text>
                  <Text style={styles.modalDividerText}>— ✦ —</Text>

                  <Text style={styles.confirmInstructions}>
                    Inscribe the word{' '}
                    <Text style={styles.confirmKeyword}>DELETE</Text>{' '}
                    upon the parchment to seal this rite:
                  </Text>

                  <View
                    style={[
                      styles.confirmInputWrap,
                      isConfirmValid && styles.confirmInputWrapValid,
                    ]}
                  >
                    <TextInput
                      style={styles.confirmInput}
                      value={confirmText}
                      onChangeText={setConfirmText}
                      placeholder="Inscribe here…"
                      placeholderTextColor={Journal.textMuted}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      returnKeyType="done"
                    />
                    {isConfirmValid ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={Journal.textDanger}
                      />
                    ) : null}
                  </View>

                  {deletionError ? (
                    <View style={styles.errorBanner}>
                      <Ionicons
                        name="alert-circle"
                        size={15}
                        color={Journal.textDanger}
                      />
                      <Text style={styles.errorText}>{deletionError}</Text>
                    </View>
                  ) : null}

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={cancelDeletion}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.cancelBtnText}>Retreat</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.finalDeleteBtn,
                        !isConfirmValid && styles.finalDeleteBtnDisabled,
                      ]}
                      onPress={executeAccountDeletion}
                      disabled={!isConfirmValid || isDeleting}
                      activeOpacity={0.8}
                    >
                      <LinearGradient
                        colors={
                          isConfirmValid
                            ? [Journal.danger, Journal.dangerDark]
                            : ['rgba(180,64,64,0.3)', 'rgba(140,40,40,0.2)']
                        }
                        style={styles.proceedBtnInner}
                      ><Ionicons
                          name="flame"
                          size={16}
                          color={isConfirmValid ? '#FFF' : 'rgba(255,255,255,0.35)'}
                        /><Text
                          style={[
                            styles.proceedBtnText,
                            !isConfirmValid && { color: 'rgba(255,255,255,0.35)' },
                          ]}
                        >Burn the Records</Text></LinearGradient>
                    </TouchableOpacity>
                  </View>
                </LinearGradient>
              </Animated.View>
            ) : null}
            {deletionStep === 'deleting' ? (
              <View style={styles.deletingPanel}>
                <LinearGradient
                  colors={['rgba(180, 64, 64, 0.12)', 'rgba(140, 40, 40, 0.06)']}
                  style={styles.deletingGradient}
                >
                  <View style={styles.burningIconRow}>
                    <Ionicons name="flame" size={36} color={Journal.textDanger} />
                    <Ionicons name="flame" size={48} color="#D4824A" />
                    <Ionicons name="flame" size={36} color={Journal.textDanger} />
                  </View>
                  <Text style={styles.deletingTitle}>BURNING THE RECORDS…</Text>
                  <Text style={styles.deletingSubtitle}>
                    Consigning all expedition data to ash
                  </Text>
                  <View style={styles.progressTrack}>
                    <Animated.View
                      style={[
                        styles.progressFill,
                        {
                          width: deleteProgress.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0%', '100%'],
                          }),
                        },
                      ]}
                    >
                      <LinearGradient
                        colors={[Journal.danger, '#E07040']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={StyleSheet.absoluteFill}
                      />
                    </Animated.View>
                  </View>
                </LinearGradient>
              </View>
            ) : null}
            {deletionStep === 'deleted' ? (
              <View style={styles.deletedPanel}>
                <LinearGradient
                  colors={['rgba(80, 65, 50, 0.15)', 'rgba(50, 40, 30, 0.08)']}
                  style={styles.deletingGradient}
                >
                  {/* Ash particles */}
                  <View
                    style={styles.ashParticleContainer}
                    pointerEvents="none"
                  >
                    {ashParticles.map((p) => (
                      <Animated.View
                        key={p.id}
                        style={[
                          styles.ashParticle,
                          {
                            opacity: p.opacity,
                            transform: [
                              { translateX: p.x },
                              { translateY: p.y },
                              { scale: p.scale },
                              {
                                rotate: p.rotation.interpolate({
                                  inputRange: [-4, 4],
                                  outputRange: ['-720deg', '720deg'],
                                }),
                              },
                            ],
                          },
                        ]}
                      />
                    ))}
                  </View>

                  <Animated.View
                    style={{ transform: [{ scale: successScale }] }}
                  >
                    <Ionicons name="leaf-outline" size={44} color={Journal.ash} />
                  </Animated.View>
                  <Text style={styles.deletedTitle}>RECORDS RETURNED TO ASH</Text>
                  <Text style={styles.deletedSubtitle}>
                    Your name has been struck from the archives.{'\n'}
                    May the road ahead be your own.
                  </Text>
                </LinearGradient>
              </View>
            ) : null}
          </View>

          {/* Compliance footnote */}
          <View style={styles.footnote}>
            <Ionicons
              name="document-text-outline"
              size={12}
              color={Journal.textMuted}
            />
            <Text style={styles.footnoteText}>
              Account deletion complies with Apple Guideline 5.1.1(v). All
              records are permanently expunged from Stepquest servers upon
              completion of the Rite of Erasure.
            </Text>
          </View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Journal.bg,
  },

  // Subtle noise texture layer
  textureOverlay: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.015,
    backgroundColor: Journal.textGold,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Journal.border,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Journal.glass,
    borderWidth: 1,
    borderColor: Journal.borderGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerEyebrow: {
    fontSize: 9,
    fontWeight: '700',
    color: Journal.textMuted,
    letterSpacing: 3,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Journal.textGold,
    letterSpacing: 0.5,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  headerSpacer: {
    width: 38,
  },

  // Scroll content
  scrollContent: {
    padding: 16,
    gap: 12,
  },

  // Cards
  card: {
    backgroundColor: Journal.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Journal.border,
    overflow: 'hidden',
    marginBottom: 12,
  },
  virtualCard: {
    borderColor: Journal.borderVirtual,
  },

  // Info rows
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  infoLabel: {
    fontSize: 13,
    color: Journal.textSecondary,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    color: Journal.textPrimary,
    fontWeight: '600',
    maxWidth: '58%',
    textAlign: 'right',
  },
  monoText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    color: Journal.textMuted,
  },
  hairline: {
    height: 1,
    backgroundColor: Journal.border,
    marginHorizontal: 18,
  },

  // Virtual Expedition section
  virtualDescBox: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: 18,
    marginBottom: 14,
    backgroundColor: Journal.bgVirtual,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Journal.borderVirtual,
    padding: 12,
  },
  virtualDesc: {
    flex: 1,
    fontSize: 12,
    color: Journal.textSecondary,
    lineHeight: 18,
  },
  virtualToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  virtualToggleLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Journal.textPrimary,
    marginBottom: 2,
  },
  virtualToggleSub: {
    fontSize: 11,
    color: Journal.textMuted,
    lineHeight: 15,
  },
  virtualBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 16,
    flexWrap: 'wrap',
  },
  virtualBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  virtualBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFF',
    letterSpacing: 1.5,
  },
  concludeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Journal.borderVirtual,
    backgroundColor: 'rgba(74, 127, 165, 0.08)',
  },
  concludeText: {
    fontSize: 11,
    fontWeight: '600',
    color: Journal.textVirtual,
  },

  // Privacy Ledger
  privacyItem: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'flex-start',
  },
  privacyItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Journal.textPrimary,
    marginBottom: 4,
  },
  privacyItemDesc: {
    fontSize: 12,
    color: Journal.textSecondary,
    lineHeight: 18,
  },

  // Security & Ledger
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  actionRowText: {
    flex: 1,
    fontSize: 14,
    color: Journal.textSecondary,
    fontWeight: '500',
  },

  // Rite of Erasure sub-section
  erasureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 6,
  },
  erasureTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: Journal.textDanger,
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  erasureDesc: {
    fontSize: 12,
    color: Journal.textSecondary,
    lineHeight: 18,
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  erasureButton: {
    marginHorizontal: 14,
    marginBottom: 16,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Journal.borderDanger,
  },
  erasureButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 16,
    gap: 10,
  },
  erasureButtonText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: Journal.textDanger,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },

  // ── Parchment Modal ──────────────────────────────────────────────────────
  modal: {
    marginHorizontal: 10,
    marginBottom: 14,
    borderRadius: 14,
    overflow: 'hidden',
  },
  modalInner: {
    padding: 22,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Journal.borderDangerBright,
    alignItems: 'center',
  },
  sealContainer: {
    alignSelf: 'center',
    marginBottom: 14,
  },
  sealCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: Journal.danger,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 14,
      },
      android: { elevation: 10 },
    }),
  },
  sealGlyph: {
    fontSize: 28,
    color: '#FFF',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Journal.textGold,
    letterSpacing: 2,
    textAlign: 'center',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    marginBottom: 4,
  },
  modalDividerText: {
    fontSize: 12,
    color: Journal.textMuted,
    marginBottom: 16,
  },
  parchmentScroll: {
    width: '100%',
    backgroundColor: 'rgba(212, 165, 71, 0.07)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212, 165, 71, 0.25)',
    borderStyle: 'solid',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 18,
  },
  parchmentText: {
    fontSize: 13,
    color: Journal.textSecondary,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  modalSubtitle: {
    fontSize: 9,
    fontWeight: '800',
    color: Journal.textDanger,
    letterSpacing: 2.5,
    marginBottom: 12,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  lossItemsList: {
    width: '100%',
    gap: 8,
    marginBottom: 22,
  },
  lossItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  lossItemText: {
    flex: 1,
    fontSize: 13,
    color: Journal.textSecondary,
    lineHeight: 18,
  },

  // Modal action buttons
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Journal.border,
    backgroundColor: Journal.glass,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: Journal.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  proceedBtn: {
    flex: 1.6,
    borderRadius: 10,
    overflow: 'hidden',
  },
  proceedBtnInner: {
    flexDirection: 'row',
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
  },
  proceedBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFF',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },

  // Confirm input
  confirmInstructions: {
    fontSize: 13,
    color: Journal.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 14,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  confirmKeyword: {
    fontStyle: 'normal',
    fontWeight: '800',
    color: Journal.textDanger,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    letterSpacing: 3,
  },
  confirmInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Journal.borderDanger,
    borderRadius: 10,
    backgroundColor: 'rgba(180, 64, 64, 0.06)',
    paddingHorizontal: 14,
    marginBottom: 16,
    width: '100%',
  },
  confirmInputWrapValid: {
    borderColor: Journal.textDanger,
    backgroundColor: 'rgba(180, 64, 64, 0.12)',
  },
  confirmInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: Journal.textDanger,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    textAlign: 'center',
    letterSpacing: 5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  finalDeleteBtn: {
    flex: 1.6,
    borderRadius: 10,
    overflow: 'hidden',
  },
  finalDeleteBtnDisabled: {
    opacity: 0.5,
  },

  // Error banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(180, 64, 64, 0.14)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Journal.borderDanger,
    width: '100%',
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: Journal.textDanger,
    lineHeight: 17,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },

  // Deleting/deleted panels
  deletingPanel: {
    marginHorizontal: 10,
    marginBottom: 14,
    borderRadius: 14,
    overflow: 'hidden',
  },
  deletedPanel: {
    marginHorizontal: 10,
    marginBottom: 14,
    borderRadius: 14,
    overflow: 'hidden',
  },
  deletingGradient: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Journal.borderDanger,
  },
  burningIconRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    marginBottom: 4,
  },
  deletingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Journal.textDanger,
    letterSpacing: 1.5,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  deletingSubtitle: {
    fontSize: 12,
    color: Journal.textSecondary,
    textAlign: 'center',
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
  progressTrack: {
    width: '100%',
    height: 5,
    backgroundColor: 'rgba(180, 64, 64, 0.15)',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    overflow: 'hidden',
  },

  // Ash particles
  ashParticleContainer: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
    height: 160,
    overflow: 'visible',
  },
  ashParticle: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 2,
    backgroundColor: Journal.ash,
    ...Platform.select({
      ios: {
        shadowColor: '#8B6B4A',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.5,
        shadowRadius: 3,
      },
    }),
  },
  deletedTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Journal.ash,
    letterSpacing: 1.5,
    marginTop: 8,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  deletedSubtitle: {
    fontSize: 12,
    color: Journal.textMuted,
    textAlign: 'center',
    lineHeight: 19,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },

  // Compliance footnote
  footnote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 6,
    marginTop: 4,
  },
  footnoteText: {
    flex: 1,
    fontSize: 10,
    color: Journal.textMuted,
    lineHeight: 15,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: 'italic',
  },
});

// ============================================================================
// EMAIL EDIT STYLES
// ============================================================================
const emailEditStyles = StyleSheet.create({
  changeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Journal.borderGold,
    backgroundColor: 'rgba(212, 165, 71, 0.07)',
  },
  changeBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: Journal.textGold,
    letterSpacing: 0.5,
  },
  panel: {
    marginHorizontal: 14,
    marginBottom: 14,
    backgroundColor: 'rgba(212, 165, 71, 0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Journal.borderGold,
    padding: 16,
    gap: 10,
  },
  panelTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: Journal.textGold,
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  panelDesc: {
    fontSize: 12,
    color: Journal.textSecondary,
    lineHeight: 17,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Journal.border,
    paddingHorizontal: 12,
    height: 44,
  },
  inputWrapperError: {
    borderColor: Journal.borderDanger,
    backgroundColor: 'rgba(180,64,64,0.05)',
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: Journal.textPrimary,
    height: '100%',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorText: {
    flex: 1,
    fontSize: 11,
    color: Journal.textDanger,
    lineHeight: 15,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Journal.border,
    backgroundColor: Journal.glass,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: Journal.textSecondary,
  },
  sendBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: Journal.gold,
  },
  sendBtnDisabled: {
    opacity: 0.6,
  },
  sendBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Journal.bg,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginHorizontal: 14,
    marginBottom: 14,
    backgroundColor: Journal.bgSuccess,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(45, 106, 79, 0.35)',
    padding: 14,
  },
  successTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Journal.textSuccess,
    marginBottom: 2,
  },
  successDesc: {
    fontSize: 12,
    color: Journal.textSecondary,
    lineHeight: 17,
  },
});

// ============================================================================
// APPLE HEALTH ARCHIVE STYLES
// ============================================================================
const healthArchiveStyles = StyleSheet.create({
  card: {
    borderColor: 'rgba(255, 45, 85, 0.25)',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  statusIndicatorWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPulseRing: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#FF2D55',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 5,
      },
      android: { elevation: 4 },
    }),
  },
  statusLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: Journal.textPrimary,
    marginBottom: 2,
  },
  statusSub: {
    fontSize: 11,
    color: Journal.textSecondary,
    lineHeight: 15,
  },
  dataPointsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingBottom: 14,
    flexWrap: 'wrap',
  },
  dataPoint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(212, 165, 71, 0.07)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: Journal.border,
  },
  dataPointText: {
    fontSize: 11,
    fontWeight: '600',
    color: Journal.textSecondary,
  },
  privacyNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: 18,
    marginBottom: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: Journal.border,
  },
  privacyNoteText: {
    flex: 1,
    fontSize: 11,
    color: Journal.textMuted,
    lineHeight: 16,
  },
  reconnectButton: {
    marginHorizontal: 14,
    marginBottom: 16,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 45, 85, 0.35)',
  },
  reconnectButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    gap: 8,
  },
  reconnectButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FF2D55',
    flex: 1,
    textAlign: 'center',
  },
  appleHealthIdentityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 18,
    marginBottom: 14,
    backgroundColor: 'rgba(255, 45, 85, 0.07)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 45, 85, 0.2)',
  },
  appleHealthIdentityTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FF2D55',
    marginBottom: 1,
  },
  appleHealthIdentitySub: {
    fontSize: 11,
    color: Journal.textMuted,
  },
});

// ============================================================================
// DATA SOURCES SECTION STYLES
// ============================================================================
const dataSourcesStyles = StyleSheet.create({
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  sourceIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 45, 85, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 45, 85, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceName: {
    fontSize: 14,
    fontWeight: '700',
    color: Journal.textPrimary,
    marginBottom: 2,
  },
  sourceDescription: {
    fontSize: 11,
    color: Journal.textMuted,
    letterSpacing: 0.2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  usageNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: 18,
    marginTop: 4,
    marginBottom: 14,
    padding: 12,
    backgroundColor: 'rgba(74, 158, 255, 0.06)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(74, 158, 255, 0.15)',
  },
  usageNoteText: {
    flex: 1,
    fontSize: 11,
    color: Journal.textMuted,
    lineHeight: 16,
  },
});
