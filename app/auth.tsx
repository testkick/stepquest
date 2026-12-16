/**
 * Authentication Screen — Mechanical Field Journal
 * Sign in with Apple, or an emailed one-time code (new and returning users).
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Animated,
  Easing,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, BorderRadius, FontSizes } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { setNeedsProfileSetup } from '@/services/silentLedger';
import { pushLocalOperativeProfile } from '@/services/dataBackboneService';
import * as AppleAuthentication from 'expo-apple-authentication';

type AuthStep = 'email' | 'code';

interface FieldError {
  message: string;
  suggestion?: string;
}

// ── Haptic patterns ─────────────────────────────────────────────────────────
const playClick = () =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

const playGearShift = async () => {
  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 80);
};

const playErrorChime = () =>
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});

const playSuccessChime = () =>
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

const playTick = () =>
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

// ── Common TLD typos ─────────────────────────────────────────────────────────
const COMMON_TLD_TYPOS: Record<string, string> = {
  '.con': '.com',
  '.cmo': '.com',
  '.ocm': '.com',
  '.vom': '.com',
  '.xom': '.com',
  '.nte': '.net',
  '.nett': '.net',
  '.ogr': '.org',
  '.orgg': '.org',
  '.gmai.com': '.gmail.com',
  '.gmial.com': '.gmail.com',
  '.gamil.com': '.gmail.com',
  '.yaho.com': '.yahoo.com',
  '.yahooo.com': '.yahoo.com',
};

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const { sendEmailCode, verifyEmailCode, signInWithApple } = useAuth();

  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [isNewUser, setIsNewUser] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [resendIn, setResendIn] = useState(0);

  const isCodeStep = step === 'code';

  useEffect(() => {
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => setAppleAvailable(false));
    }
  }, []);

  // Resend cooldown
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // Gear rotation animation
  const gearRotation = useRef(new Animated.Value(0)).current;
  // Error shake animation
  const errorShake = useRef(new Animated.Value(0)).current;
  // Mode-switch fade
  const fadeAnim = useRef(new Animated.Value(1)).current;
  // Button press scale
  const buttonScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Continuous slow gear spin
    Animated.loop(
      Animated.timing(gearRotation, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();
  }, [gearRotation]);

  const gearSpin = gearRotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const shakeError = () => {
    errorShake.setValue(0);
    Animated.sequence([
      Animated.timing(errorShake, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(errorShake, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(errorShake, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(errorShake, { toValue: -6, duration: 60, useNativeDriver: true }),
      Animated.timing(errorShake, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const pressButton = (onPress: () => void) => {
    Animated.sequence([
      Animated.timing(buttonScale, { toValue: 0.95, duration: 80, useNativeDriver: true }),
      Animated.timing(buttonScale, { toValue: 1, duration: 120, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  const showError = (message: string, suggestion?: string) => {
    setFieldError({ message, suggestion });
    playErrorChime();
    shakeError();
  };

  const clearError = () => setFieldError(null);

  // ── Validation ────────────────────────────────────────────────────────────
  const validateEmail = (
    val: string
  ): { isValid: boolean; message?: string; suggestion?: string } => {
    const trimmed = val.trim().toLowerCase();
    if (!trimmed)
      return { isValid: false, message: 'A dispatch address is required to proceed.' };

    const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!regex.test(trimmed)) {
      for (const [typo, fix] of Object.entries(COMMON_TLD_TYPOS)) {
        if (trimmed.endsWith(typo) || trimmed.includes(typo)) {
          const suggested = trimmed.replace(typo, fix);
          return {
            isValid: false,
            message: `"${val.trim()}" does not appear to be a valid dispatch address.`,
            suggestion: `Did the courier mean "${suggested}"?`,
          };
        }
      }
      return { isValid: false, message: 'The dispatch address format is unrecognised.' };
    }
    return { isValid: true };
  };

  // ── Clerk error mapping ───────────────────────────────────────────────────
  const getReadableError = (error: { message?: string; code?: string }): string => {
    const raw = error?.message || error?.code || 'Unknown error';
    const msg = raw.toLowerCase();
    const code = (error?.code || '').toLowerCase();

    if (code === 'auth_not_configured')
      return 'Field Station Offline — sign-in is not configured in this build.';
    if (code === 'form_code_incorrect' || msg.includes('incorrect'))
      return 'That cipher does not match. Check the code in your dispatch and try again.';
    if (code === 'verification_expired' || msg.includes('expired'))
      return 'That cipher has expired. Request a fresh dispatch below.';
    if (code === 'too_many_requests' || msg.includes('too many') || msg.includes('rate limit'))
      return 'Too many attempts — the telegraph lines are congested. Wait a moment before retrying.';
    if (code === 'form_identifier_exists' || msg.includes('already'))
      return 'An operative record already exists for this address.';
    if (code === 'form_param_format_invalid' || msg.includes('invalid email') || msg.includes('is invalid'))
      return 'The dispatch address format is unrecognised.';
    if (msg.includes('network') || msg.includes('fetch') || msg.includes('timeout'))
      return 'Dispatch connection lost. Check your field signal and try again.';

    return raw.charAt(0).toUpperCase() + raw.slice(1);
  };

  // After any successful sign-in
  const finishAuth = async (newUser: boolean) => {
    playSuccessChime();
    // A guest who already went through onboarding on this phone keeps it:
    // copy name/goals into the new account and go straight back.
    const onboardedHere = await pushLocalOperativeProfile();
    if (newUser && !onboardedHere) {
      await setNeedsProfileSetup(true);
      setTimeout(() => router.replace('/'), 100); // home screen starts onboarding
    } else {
      setTimeout(() => router.back(), 100);
    }
  };

  const fadeSwap = () => {
    Animated.sequence([
      Animated.timing(fadeAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  // ── Step 1: send the code ─────────────────────────────────────────────────
  const handleSendCode = async () => {
    clearError();
    const emailResult = validateEmail(email);
    if (!emailResult.isValid) {
      showError(emailResult.message!, emailResult.suggestion);
      return;
    }
    playClick();
    setIsLoading(true);
    try {
      const result = await sendEmailCode(email.trim());
      if (result.error) {
        showError(getReadableError(result.error));
        return;
      }
      setIsNewUser(!!result.isNewUser);
      setCode('');
      setResendIn(30);
      playGearShift();
      fadeSwap();
      setStep('code');
    } catch {
      showError('An unexpected field incident occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // ── Step 2: verify the code ───────────────────────────────────────────────
  const handleVerifyCode = async () => {
    clearError();
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      showError('Enter the 6-digit cipher from your dispatch.');
      return;
    }
    playClick();
    setIsLoading(true);
    try {
      const result = await verifyEmailCode(trimmed);
      if (result.error) {
        showError(getReadableError(result.error));
        return;
      }
      await finishAuth(result.isNewUser ?? isNewUser);
    } catch {
      showError('An unexpected field incident occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || isLoading) return;
    playTick();
    clearError();
    setIsLoading(true);
    try {
      const result = await sendEmailCode(email.trim());
      if (result.error) showError(getReadableError(result.error));
      else setResendIn(30);
    } finally {
      setIsLoading(false);
    }
  };

  const handleChangeEmail = () => {
    playGearShift();
    clearError();
    fadeSwap();
    setCode('');
    setStep('email');
  };

  // ── Sign in with Apple ────────────────────────────────────────────────────
  const handleApple = async () => {
    clearError();
    setIsLoading(true);
    try {
      const result = await signInWithApple();
      if (result.cancelled) return;
      if (result.error) {
        showError(getReadableError(result.error));
        return;
      }
      await finishAuth(!!result.isNewUser);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = isCodeStep ? handleVerifyCode : handleSendCode;

  const handleBackPress = () => {
    playClick();
    router.back();
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Deep parchment background */}
      <LinearGradient
        colors={['#0E0C07', '#1C1409', '#0E0C07']}
        style={StyleSheet.absoluteFill}
      />
      {/* Subtle warm vignette overlay */}
      <LinearGradient
        colors={['rgba(200,168,78,0.06)', 'transparent', 'rgba(200,168,78,0.06)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* ── Header ── */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBackPress}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={['#2A2010', '#3A2E18']}
            style={styles.backButtonGradient}
          >
            <Ionicons name="arrow-back" size={20} color={Colors.gold} />
          </LinearGradient>
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Animated.View style={{ transform: [{ rotate: gearSpin }] }}>
            <Ionicons name="settings" size={18} color={Colors.goldDark} />
          </Animated.View>
          <Text style={styles.headerTitle}>Field Journal Archives</Text>
          <Animated.View style={{ transform: [{ rotate: gearSpin }] }}>
            <Ionicons name="settings" size={18} color={Colors.goldDark} />
          </Animated.View>
        </View>

        <View style={styles.headerSpacer} />
      </View>

      {/* ── Scrollable form ── */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + Spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Hero seal ── */}
          <View style={styles.heroSection}>
            <LinearGradient
              colors={['#2A1E10', '#3D2C18', '#2A1E10']}
              style={styles.sealRing}
            >
              <View style={styles.sealInner}>
                <Ionicons
                  name={isCodeStep ? 'mail-open' : 'compass'}
                  size={44}
                  color={Colors.gold}
                />
              </View>
            </LinearGradient>

            <Animated.View style={{ opacity: fadeAnim }}>
              <Text style={styles.heroTitle}>
                {isCodeStep ? 'Check Your Dispatch' : 'Access the Archives'}
              </Text>
              <Text style={styles.heroSubtitle}>
                {isCodeStep
                  ? `A 6-digit cipher was telegraphed to ${email.trim()}`
                  : 'New or returning, enter your dispatch address and we will telegraph a one-time cipher'}
              </Text>
            </Animated.View>
          </View>

          {/* ── Ornamental divider ── */}
          <View style={styles.ornamentRow}>
            <View style={styles.ornamentLine} />
            <Text style={styles.ornamentGlyph}>⚙</Text>
            <View style={styles.ornamentLine} />
          </View>

          {/* ── Error dispatch ── */}
          {fieldError && (
            <Animated.View
              style={[
                styles.errorDispatch,
                { transform: [{ translateX: errorShake }] },
              ]}
            >
              <LinearGradient
                colors={['#3A0A0A', '#2A0808', '#3A0A0A']}
                style={styles.errorGradient}
              ><View style={styles.errorHeader}><Ionicons name="warning" size={16} color="#E87070" /><Text style={styles.errorTitle}>FIELD DISPATCH — TRANSMISSION FAILED</Text></View><Text style={styles.errorText}>{fieldError.message}</Text>{fieldError.suggestion ? (
                  <Text style={styles.errorSuggestion}>{fieldError.suggestion}</Text>
                ) : null}</LinearGradient>
            </Animated.View>
          )}

          {/* ── Form parchment ── */}
          <View style={styles.formOuter}>
            {/* Corner ornaments */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />

            <LinearGradient
              colors={['#F5EDDA', '#EDE0C4', '#E5D5AE']}
              style={styles.formGradient}
            >{/* ── Email field ── */}
              {!isCodeStep ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>⚙ DISPATCH ADDRESS</Text>
                  <View style={styles.fieldWrapper}>
                    <Ionicons name="mail" size={18} color={Colors.goldDark} style={styles.fieldIcon} />
                    <TextInput
                      style={styles.fieldInput}
                      placeholder="operative@expedition.co"
                      placeholderTextColor="rgba(90,60,20,0.35)"
                      keyboardType="email-address"
                      textContentType="emailAddress"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={email}
                      onChangeText={(v) => { clearError(); setEmail(v); }}
                      onFocus={playTick}
                      onSubmitEditing={handleSendCode}
                      returnKeyType="send"
                      editable={!isLoading}
                    />
                  </View>
                </View>
              ) : (
                <Animated.View style={[styles.fieldGroup, { opacity: fadeAnim }]}>
                  <Text style={styles.fieldLabel}>⚙ ONE-TIME CIPHER</Text>
                  <View style={styles.fieldWrapper}>
                    <Ionicons name="keypad" size={18} color={Colors.goldDark} style={styles.fieldIcon} />
                    <TextInput
                      style={[styles.fieldInput, { letterSpacing: 6 }]}
                      placeholder="000000"
                      placeholderTextColor="rgba(90,60,20,0.35)"
                      keyboardType="number-pad"
                      textContentType="oneTimeCode"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChangeText={(v) => { clearError(); setCode(v.replace(/\D/g, '')); }}
                      onFocus={playTick}
                      editable={!isLoading}
                      autoFocus
                    />
                  </View>
                </Animated.View>
              )}

              {/* ── Submit button ── */}
              <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
                <TouchableOpacity
                  onPress={() => pressButton(handleSubmit)}
                  activeOpacity={0.85}
                  disabled={isLoading}
                >
                  <LinearGradient
                    colors={
                      isLoading
                        ? ['#7A6030', '#9A7E48', '#7A6030']
                        : ['#A68A3E', '#C8A84E', '#A68A3E']
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.submitButton}
                  ><View style={styles.buttonHighlight} />{isLoading ? (
                      <ActivityIndicator color="#1C1409" />
                    ) : (
                      <View style={styles.buttonInner}><Ionicons
                          name={isCodeStep ? 'key' : 'send'}
                          size={20}
                          color="#1C1409"
                        /><Text style={styles.submitText}>{isCodeStep ? 'Unlock the Archives' : 'Send One-Time Cipher'}</Text><Ionicons name="chevron-forward" size={16} color="rgba(28,20,9,0.5)" /></View>
                    )}</LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            </LinearGradient>
          </View>

          {/* ── Code step: resend / change address ── */}
          {isCodeStep ? (
            <View style={styles.toggleRow}>
              <TouchableOpacity onPress={handleResend} disabled={resendIn > 0 || isLoading} activeOpacity={0.7}>
                <Text style={styles.togglePrompt}>
                  {resendIn > 0 ? `Resend cipher in ${resendIn}s` : 'Resend cipher'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.toggleLinkWrapper} onPress={handleChangeEmail} disabled={isLoading} activeOpacity={0.7}>
                <Text style={styles.toggleLink}>Use a different address</Text>
                <Ionicons name="chevron-forward" size={14} color={Colors.gold} />
              </TouchableOpacity>
            </View>
          ) : null}

          {/* ── Sign in with Apple ── */}
          {!isCodeStep && appleAvailable ? (
            <View style={{ marginTop: Spacing.lg }}>
              <View style={styles.ornamentRow}>
                <View style={styles.ornamentLine} />
                <Text style={styles.ornamentGlyph}>or</Text>
                <View style={styles.ornamentLine} />
              </View>
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
                cornerRadius={BorderRadius.md}
                style={{ width: '100%', height: 50, opacity: isLoading ? 0.6 : 1 }}
                onPress={() => { if (!isLoading) handleApple(); }}
              />
            </View>
          ) : null}

          {/* ── Field features ── */}
          <View style={styles.featuresSection}>
            <View style={styles.featureItem}>
              <View style={styles.featureBullet}>
                <Ionicons name="sync" size={14} color={Colors.gold} />
              </View>
              <Text style={styles.featureText}>Synchronise field records across all devices</Text>
            </View>
            <View style={styles.featureItem}>
              <View style={styles.featureBullet}>
                <Ionicons name="shield-checkmark" size={14} color={Colors.gold} />
              </View>
              <Text style={styles.featureText}>Encrypted field-grade dispatch security</Text>
            </View>
            <View style={styles.featureItem}>
              <View style={styles.featureBullet}>
                <Ionicons name="analytics" size={14} color={Colors.gold} />
              </View>
              <Text style={styles.featureText}>Lifetime expedition statistics &amp; achievements</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0E0C07',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
  },
  backButton: {
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.4)',
  },
  backButtonGradient: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.goldDark,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  headerSpacer: {
    width: 40,
  },

  // Scroll
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },

  // Hero
  heroSection: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  sealRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
    borderWidth: 2,
    borderColor: 'rgba(200,168,78,0.5)',
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  sealInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(200,168,78,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.25)',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.gold,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
    textShadowColor: 'rgba(200,168,78,0.4)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  heroSubtitle: {
    fontSize: FontSizes.sm,
    color: 'rgba(245,237,218,0.6)',
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
    lineHeight: 20,
  },

  // Ornament
  ornamentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  ornamentLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(200,168,78,0.25)',
  },
  ornamentGlyph: {
    fontSize: 14,
    color: Colors.goldDark,
  },

  // Error dispatch
  errorDispatch: {
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(200,80,80,0.5)',
  },
  errorGradient: {
    padding: Spacing.md,
    gap: 6,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#E87070',
    letterSpacing: 1.2,
  },
  errorText: {
    fontSize: FontSizes.sm,
    color: '#F5B0B0',
    lineHeight: 18,
  },
  errorSuggestion: {
    fontSize: FontSizes.sm,
    color: 'rgba(245,200,180,0.7)',
    fontStyle: 'italic',
    lineHeight: 18,
  },

  // Form parchment card
  formOuter: {
    borderRadius: 12,
    marginBottom: Spacing.lg,
    shadowColor: 'rgba(80,50,20,0.6)',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 8,
    position: 'relative',
  },
  formGradient: {
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(160,120,60,0.5)',
    padding: Spacing.lg,
    gap: Spacing.md,
    overflow: 'hidden',
  },
  // Corner ornaments
  corner: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderColor: 'rgba(160,120,60,0.6)',
    zIndex: 10,
  },
  cornerTL: { top: 5, left: 5, borderTopWidth: 2, borderLeftWidth: 2, borderRadius: 2 },
  cornerTR: { top: 5, right: 5, borderTopWidth: 2, borderRightWidth: 2, borderRadius: 2 },
  cornerBL: { bottom: 5, left: 5, borderBottomWidth: 2, borderLeftWidth: 2, borderRadius: 2 },
  cornerBR: { bottom: 5, right: 5, borderBottomWidth: 2, borderRightWidth: 2, borderRadius: 2 },

  // Fields
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.goldDark,
    letterSpacing: 1.5,
  },
  fieldWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,248,230,0.7)',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(160,120,60,0.4)',
    paddingHorizontal: Spacing.sm,
    minHeight: 48,
  },
  fieldIcon: {
    marginRight: Spacing.sm,
    opacity: 0.8,
  },
  fieldInput: {
    flex: 1,
    height: 48,
    fontSize: FontSizes.md,
    color: '#3A2010',
    fontWeight: '500',
  },
  eyeToggle: {
    padding: 6,
  },

  // Submit button
  submitButton: {
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(200,168,78,0.8)',
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 6,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  submitText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: '#1C1409',
    letterSpacing: 0.5,
    textAlign: 'center',
  },

  // Mode toggle
  toggleRow: {
    alignItems: 'center',
    gap: 6,
    marginBottom: Spacing.xl,
  },
  togglePrompt: {
    fontSize: FontSizes.sm,
    color: 'rgba(245,237,218,0.5)',
  },
  toggleLinkWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  toggleLink: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.gold,
    letterSpacing: 0.3,
  },

  // Features
  featuresSection: {
    gap: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200,168,78,0.15)',
    paddingTop: Spacing.lg,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  featureBullet: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(200,168,78,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  featureText: {
    flex: 1,
    fontSize: FontSizes.sm,
    color: 'rgba(245,237,218,0.55)',
    lineHeight: 18,
  },
});
