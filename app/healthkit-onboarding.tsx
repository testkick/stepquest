/**
 * Aetheric Calibration — Permission Ritual
 *
 * High-intent permission handshake screen. Replaces "Sync Your Journey".
 *
 * Key design principles:
 *  - NO automatic permission triggers. All system prompts are fired inside
 *    the Contact Plate onPress handler ONLY.
 *  - Clean Slate: on mount, queries the OS permission store directly.
 *    AsyncStorage "linked/requested" flags are deliberately ignored here.
 *  - Rings spin up before the system handshake to build conscious intent.
 *  - Each resolved permission locks its ring with a haptic "thud".
 *  - If any permission is hard-denied (can't re-prompt), the button becomes
 *    a "Repair Link" that opens iOS Settings.
 */

import React, { useEffect, useRef, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  Platform,
  Dimensions,
  Linking,
  ScrollView,
  NativeModules,
  AppState,
  AppStateStatus,
} from 'react-native';
import * as Application from 'expo-application';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import {
  initializeHealthKitDetailed,
  markHealthPermissionRequested,
  getHealthKitAuthorizationStatus,
  getRequestStatusForAuthorization,
  isNativeHealthModuleAvailable,
  writeCalibrationPing,
  checkDeviceHealthAvailability,
  getHealthKitImportDiagnostics,
} from '@/services/healthService';
import type { HealthKitInitResult, DeviceAvailabilityStatus } from '@/services/healthService';
import { forcePermissionRecheck } from '@/hooks/usePermissionStatus';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
// Cap effective width for ring geometry on iPads to avoid oversized rings
const SW = Math.min(SCREEN_WIDTH, 430);

// ─── Lazy native modules ─────────────────────────────────────────────────────
let Pedometer: {
  getPermissionsAsync: () => Promise<{ granted: boolean; status: string }>;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
} | null = null;

if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Pedometer = require('expo-sensors').Pedometer;
  } catch { /* not available */ }
}

// ─── Design Tokens ────────────────────────────────────────────────────────────
const C = {
  void: '#070707',
  voidGlow: 'rgba(12,10,5,0.98)',

  brass: '#C8A84E',
  brassLight: '#E0C06A',
  brassDark: '#9A7A38',
  brassBorder: 'rgba(200,168,78,0.55)',

  mercury: '#B8B8C0',
  mercuryDim: 'rgba(184,184,192,0.35)',
  mercuryBright: '#D8D8E0',

  aethericGreen: '#00FF88',
  aethericGreenGlow: 'rgba(0,255,136,0.35)',
  aethericGreenDim: 'rgba(0,255,136,0.12)',

  denied: '#FF3B30',
  deniedDim: 'rgba(255,59,48,0.15)',

  textPrimary: '#EDE8D8',
  textSecondary: 'rgba(237,232,216,0.6)',
  textDim: 'rgba(237,232,216,0.25)',
  textGold: '#C8A84E',

  plateDark: '#111115',
  plateLight: '#1A1A22',
  plateHighlight: '#222230',
  plateBorder: 'rgba(200,168,78,0.4)',
} as const;

// ─── Ring geometry ────────────────────────────────────────────────────────────
const RING_OUTER = Math.round(SW * 0.40); // Health
const RING_MID   = Math.round(SW * 0.29); // Location
const RING_INNER = Math.round(SW * 0.19); // Motion

// ─── Types ────────────────────────────────────────────────────────────────────
type PermState = 'idle' | 'requesting' | 'sealed' | 'denied';
type CalibPhase = 'idle' | 'spinup' | 'calibrating' | 'sealing' | 'complete' | 'broken';

// ─── Helpers ──────────────────────────────────────────────────────────────────
async function haptic(style: Haptics.ImpactFeedbackStyle) {
  try { await Haptics.impactAsync(style); } catch { /* unavailable */ }
}

async function hapticThud() {
  // Heavy thud + medium follow-through = "metallic lock"
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setTimeout(() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); }, 60);
    setTimeout(() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); }, 130);
  } catch { /* unavailable */ }
}

async function hapticWhirr(durationMs = 1200) {
  // Rapid light impacts to simulate vibration / whirring
  const count = Math.round(durationMs / 80);
  for (let i = 0; i < count; i++) {
    setTimeout(
      () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); },
      i * 80,
    );
  }
}

// ─── Ring Component ───────────────────────────────────────────────────────────
interface RingProps {
  radius: number;
  ringWidth: number;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  spinAnim: Animated.Value;
  state: PermState;
  tickCount?: number;
}

function BrassRing({ radius, ringWidth, label, icon, spinAnim, state, tickCount = 20 }: RingProps) {
  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const isSealed  = state === 'sealed';
  const isDenied  = state === 'denied';
  const isActive  = state === 'requesting';

  const borderColor = isSealed ? C.aethericGreen : isDenied ? C.denied : isActive ? C.brassLight : C.mercury;
  const glowColor   = isSealed ? C.aethericGreenGlow : isDenied ? 'rgba(255,59,48,0.25)' : 'transparent';
  const iconColor   = isSealed ? C.aethericGreen : isDenied ? C.denied : C.mercury;

  const size = radius * 2;

  // Pre-compute tick marks placed on the ring circumference
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const angle    = (i / tickCount) * 2 * Math.PI;
    const isMajor  = i % (tickCount / 4) === 0;
    const tickLen  = isMajor ? 11 : 6;
    const tickW    = isMajor ? 2.5 : 1.5;
    // place tick centred at the ring border's midpoint
    const r = radius - ringWidth / 2;
    const cx = radius + Math.cos(angle) * r;
    const cy = radius + Math.sin(angle) * r;
    const deg = (i / tickCount) * 360;
    return { i, cx, cy, deg, tickLen, tickW, isMajor };
  });

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Glow halo (non-rotating) */}
      {(isSealed || isDenied || isActive) ? (
        <View style={{
          position: 'absolute',
          width: size + 16,
          height: size + 16,
          borderRadius: (size + 16) / 2,
          backgroundColor: glowColor,
        }} />
      ) : null}

      {/* Outer ghost ring (non-rotating static reference) */}
      <View style={{
        position: 'absolute',
        width: size + 2,
        height: size + 2,
        borderRadius: (size + 2) / 2,
        borderWidth: 0.5,
        borderColor: C.mercuryDim,
      }} />

      {/* Rotating ring body */}
      <Animated.View style={{
        position: 'absolute',
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ rotate: spin }],
      }}>
        {/* The ring border */}
        <View style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: radius,
          borderWidth: ringWidth,
          borderColor: borderColor,
          // One heavier "head" on the right edge for gyroscopic feel
          borderRightWidth: ringWidth + 3,
          borderRightColor: isSealed ? C.aethericGreen : isDenied ? C.denied : C.brassLight,
          opacity: 0.92,
        }} />

        {/* Tick marks */}
        {ticks.map(({ i, cx, cy, deg, tickLen, tickW }) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: tickW,
              height: tickLen,
              backgroundColor: isSealed ? C.aethericGreen : isDenied ? C.denied : C.brassDark,
              left: cx - tickW / 2,
              top:  cy - tickLen / 2,
              transform: [{ rotate: `${deg + 90}deg` }],
              opacity: 0.7,
            }}
          />
        ))}
      </Animated.View>

      {/* Static label + icon below ring (rendered in absolute, outside ring animation) */}
      <View style={{
        position: 'absolute',
        bottom: -32,
        alignItems: 'center',
        gap: 2,
      }}>
        <Ionicons name={isSealed ? 'checkmark-circle' : icon} size={12} color={iconColor} />
        <Text style={{
          fontSize: 8,
          fontWeight: '700',
          color: iconColor,
          letterSpacing: 2,
          textTransform: 'uppercase',
        }}>
          {label}
        </Text>
      </View>
    </View>
  );
}

// ─── Progress Dots ────────────────────────────────────────────────────────────
function ProgressDots({ current }: { current: number }) {
  const total = 5;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={{
            width:  i + 1 === current ? 18 : 6,
            height: 6,
            borderRadius: 3,
            backgroundColor:
              i + 1 < current
                ? C.brassDark
                : i + 1 === current
                ? C.brass
                : 'rgba(200,168,78,0.18)',
          }}
        />
      ))}
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function HealthKitOnboardingScreen() {
  const insets = useSafeAreaInsets();

  // ── Permission states (per ring) ─────────────────────────────────────────
  const [healthState,   setHealthState]   = useState<PermState>('idle');
  const [locationState, setLocationState] = useState<PermState>('idle');
  const [motionState,   setMotionState]   = useState<PermState>('idle');

  // ── Overall calibration phase ─────────────────────────────────────────────
  const [phase, setPhase] = useState<CalibPhase>('idle');

  // ── Post-ritual status verification hint ─────────────────────────────────
  // Shown when the HealthKit auth status remains 'NotDetermined' 2 seconds
  // after the ritual completes — indicates something silently blocked the prompt.
  const [showRestrictionHint, setShowRestrictionHint] = useState(false);

  // ── Re-request health permission state (for broken/repair flow) ──────────
  const [isReRequesting, setIsReRequesting] = useState(false);

  // ── Bridge error detail (shown in UI when calibration fails) ────────────
  // Captures the exact native bridge rejection reason so the user knows
  // whether it's an Expo Go limitation, missing entitlement, or OS block.
  const [bridgeErrorDetail, setBridgeErrorDetail] = useState<string | null>(null);

  // ── Native bridge availability check ──────────────────────────────────
  // If the @kingstinct Nitro module is null (Expo Go, unlinked binary, New Arch
  // mismatch), we display a "Native Bridge Missing" message immediately on mount.
  const [nativeBridgeMissing, setNativeBridgeMissing] = useState(false);

  // ── Request status for authorization ──────────────────────────────────
  // Tracks whether the OS has already resolved permissions silently.
  // 'shouldRequest' means the prompt will appear; 'unnecessary' means it won't.
  const [requestStatus, setRequestStatus] = useState<string | null>(null);

  // ── Device HealthKit availability ─────────────────────────────────────
  // Tracks the result of isHealthDataAvailable() — whether this physical
  // device supports HealthKit (unavailable on iPad/Mac/Simulator).
  const [deviceAvailability, setDeviceAvailability] = useState<DeviceAvailabilityStatus | null>(null);

  // ── Live authorization status for display ──────────────────────────────
  // Tracks the last known getHealthKitAuthorizationStatus() result for
  // diagnostic display in the UI (distinguishes not-determined vs denied).
  const [liveAuthStatus, setLiveAuthStatus] = useState<string | null>(null);

  // ── Import diagnostics ────────────────────────────────────────────────
  // Captured at mount time — shows exactly what the module import produced.
  // Critical for diagnosing the "null bridge" issue on New Architecture builds.
  const [importDiag, setImportDiag] = useState<ReturnType<typeof getHealthKitImportDiagnostics> | null>(null);

  // ── Re-scan state ─────────────────────────────────────────────────────
  // Tracks whether the "Re-scan Aetheric Link" diagnostic is running.
  const [isRescanning, setIsRescanning] = useState(false);

  // ── New Architecture detection ────────────────────────────────────────
  // Detects if the app is running with the New Architecture (TurboModules).
  // Legacy react-native-health returns null on New Arch — this confirms the
  // migration to @kingstinct (Nitro) is required.
  const [newArchDetected, setNewArchDetected] = useState<boolean | null>(null);

  // ── App version / build number for binary verification ──────────────────
  // Displayed in diagnostics panel so the build on device can be compared
  // against EAS build metadata. Confirms whether the correct binary is running.
  const appVersion = Application.nativeApplicationVersion ?? 'unknown';
  const buildVersion = Application.nativeBuildVersion ?? 'unknown';

  // ── Seal animation (ring locking) ────────────────────────────────────────
  const sealScale  = useRef(new Animated.Value(1)).current;

  // ── Entrance animations ───────────────────────────────────────────────────
  const entranceFade  = useRef(new Animated.Value(0)).current;
  const entranceSlide = useRef(new Animated.Value(30)).current;
  const buttonPulse   = useRef(new Animated.Value(1)).current;

  // ── Ring spin Animated.Values ─────────────────────────────────────────────
  const healthSpin   = useRef(new Animated.Value(0)).current;
  const locationSpin = useRef(new Animated.Value(0)).current;
  const motionSpin   = useRef(new Animated.Value(0)).current;

  // Keep refs to running loops so we can stop them
  const spinLoops = useRef<{
    health:   Animated.CompositeAnimation | null;
    location: Animated.CompositeAnimation | null;
    motion:   Animated.CompositeAnimation | null;
  }>({ health: null, location: null, motion: null });

  // Track how many permissions have resolved (to know when to proceed).
  // Reset on mount so a remount (e.g. navigation transition) doesn't carry
  // over a stale count from a previous calibration attempt.
  const resolvedCount = useRef(0);
  const sealingDone   = useRef(false);

  useEffect(() => {
    resolvedCount.current = 0;
    sealingDone.current = false;
  }, []);

  // ── Spin helpers ──────────────────────────────────────────────────────────
  const startRingSpin = useCallback(
    (anim: Animated.Value, key: 'health' | 'location' | 'motion', periodMs: number) => {
      spinLoops.current[key]?.stop();
      anim.setValue(0);
      const loop = Animated.loop(
        Animated.timing(anim, {
          toValue: 1,
          duration: periodMs,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      spinLoops.current[key] = loop;
      loop.start();
    },
    [],
  );

  const stopRingSpin = useCallback((key: 'health' | 'location' | 'motion') => {
    spinLoops.current[key]?.stop();
    spinLoops.current[key] = null;
  }, []);

  // ── Clean Slate: direct OS query on mount ────────────────────────────────
  // NOTE: HealthKit health ring is intentionally left in 'idle' on mount.
  // Apple's "Read-Only Illusion" means any status probe (isAvailable /
  // getStepCount / authorizationStatus) will lie to the app — it cannot
  // distinguish "not determined" from "denied" for read-only types.
  // The ONLY reliable way to ensure the OS shows the system prompt is to call
  // initHealthKit unconditionally on the user gesture. We therefore do NOT
  // probe HealthKit here, regardless of any cached flags. The user will always
  // see the health ring as idle until they tap the Contact Plate.
  useEffect(() => {
    let cancelled = false;

    const queryOSPermissions = async () => {
      // ── Location ───────────────────────────────────────────────────────
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (!cancelled) {
          if (status === 'granted') setLocationState('sealed');
          else if (status === 'denied') setLocationState('denied');
        }
      } catch { /* unavailable */ }

      // ── Motion / Pedometer ─────────────────────────────────────────────
      // On iPads without motion hardware, Pedometer may be null or throw.
      // Treat as sealed (not-applicable) so user isn't stuck in broken state.
      if (Pedometer) {
        try {
          const { status } = await Pedometer.getPermissionsAsync();
          if (!cancelled) {
            if (status === 'granted') setMotionState('sealed');
            else if (status === 'denied') setMotionState('denied');
          }
        } catch {
          // Sensor unavailable — treat as sealed on iPad
          if (!cancelled) setMotionState('sealed');
        }
      } else {
        // No Pedometer module — treat motion as not-applicable
        if (!cancelled) setMotionState('sealed');
      }
    };

    queryOSPermissions();

    return () => { cancelled = true; };
  }, []);

  // ── Native bridge availability check on mount ──────────────────────────
  // Verify the @kingstinct/react-native-healthkit Nitro module resolves.
  // If null, the binary is either Expo Go, pre-Nitro, or newArchEnabled mismatch.
  // Runs a full diagnostic including import-level details.
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const runDiagnostics = async () => {
      // ── Step 0: App version / binary confirmation ───────────────────────
      console.log(`[HealthKit onboarding] ════════════════════════════════════════`);
      console.log(`[HealthKit onboarding] 🏁 AETHERIC LINK DIAGNOSTIC — MOUNT`);
      console.log(`[HealthKit onboarding] ════════════════════════════════════════`);
      console.log(`[HealthKit onboarding] 📦 App: v${Application.nativeApplicationVersion} build ${Application.nativeBuildVersion}`);
      console.log(`[HealthKit onboarding] 📱 Platform: ${Platform.OS}`);

      // ── Step 0b: New Architecture detection ────────────────────────────
      // On New Architecture, NativeModules no longer contains legacy modules.
      // react-native-health (old library) uses the legacy bridge → returns null.
      // @kingstinct/react-native-healthkit uses Nitro → works on New Arch.
      const nativeModuleKeys = Object.keys(NativeModules).sort();
      const hasLegacyAppleHealthKit = 'AppleHealthKit' in NativeModules;
      const isNewArch = !hasLegacyAppleHealthKit && nativeModuleKeys.length < 50;

      setNewArchDetected(isNewArch);
      console.log(`[HealthKit onboarding] 🏗️  NativeModules count: ${nativeModuleKeys.length}`);
      console.log(`[HealthKit onboarding] 🏗️  NativeModules.AppleHealthKit (legacy): ${hasLegacyAppleHealthKit ? '✅ PRESENT' : '❌ ABSENT (expected on New Arch)'}`);
      console.log(`[HealthKit onboarding] 🏗️  New Architecture detected: ${isNewArch ? '✅ YES — Nitro modules required' : '⚠️ NO — legacy bridge active'}`);
      console.log(`[HealthKit onboarding] 🏗️  All NativeModules keys: [${nativeModuleKeys.join(', ')}]`);

      if (hasLegacyAppleHealthKit) {
        console.warn(`[HealthKit onboarding] ⚠️  NativeModules.AppleHealthKit FOUND — this is the LEGACY react-native-health module!`);
        console.warn(`[HealthKit onboarding]   The migration to @kingstinct/react-native-healthkit may not be complete.`);
        console.warn(`[HealthKit onboarding]   The legacy module returns null callbacks on New Architecture (newArchEnabled:true).`);
        console.warn(`[HealthKit onboarding]   ACTION: Run npx expo prebuild --clean && eas build --profile development --platform ios`);
      }

      // ── Step 1: Import diagnostic report ───────────────────────────────
      const diag = getHealthKitImportDiagnostics();
      setImportDiag(diag);
      console.log(`[HealthKit onboarding] 📦 @kingstinct import diagnostics:`);
      console.log(`[HealthKit onboarding]   moduleLoaded:          ${diag.moduleLoaded}`);
      console.log(`[HealthKit onboarding]   importError:           ${diag.importError ?? 'none'}`);
      console.log(`[HealthKit onboarding]   importedModuleType:    ${diag.importedModuleType}`);
      console.log(`[HealthKit onboarding]   importedModuleKeys:    [${diag.importedModuleKeys.slice(0, 15).join(', ')}...]`);
      console.log(`[HealthKit onboarding]   isHealthDataAvailable: ${diag.isHealthDataAvailableFn}`);
      console.log(`[HealthKit onboarding]   requestAuthorization:  ${diag.requestAuthorizationFn}`);
      console.log(`[HealthKit onboarding]   authorizationStatusFor:${diag.authorizationStatusForFn}`);
      console.log(`[HealthKit onboarding]   getRequestStatus:      ${diag.getRequestStatusFn}`);
      console.log(`[HealthKit onboarding]   saveQuantitySample:    ${diag.saveQuantitySampleFn}`);

      // ── Step 2: Module resolution check ────────────────────────────────
      const bridgeAvailable = isNativeHealthModuleAvailable();
      console.log(`[HealthKit onboarding] 🔌 Nitro module resolution: ${bridgeAvailable
        ? '✅ @kingstinct HealthKit Nitro bridge ACTIVE'
        : '❌ Nitro bridge NOT available — Expo Go, unlinked binary, or New Arch mismatch'}`);

      if (!bridgeAvailable) {
        setNativeBridgeMissing(true);
        setDeviceAvailability('unknown');

        // Build a precise error message based on what we know
        let errorDetail = '';
        if (diag.importError) {
          errorDetail = `Import-level error: "${diag.importError}". `;
        } else if (!diag.moduleLoaded) {
          errorDetail = '@kingstinct/react-native-healthkit module failed to load entirely (require returned null/undefined). ';
        } else if (!diag.isHealthDataAvailableFn) {
          errorDetail = `Module loaded (type: ${diag.importedModuleType}, keys: ${diag.importedModuleKeys.slice(0,5).join(',')}) ` +
            `but isHealthDataAvailable is not a function. ` +
            'The Nitro JSI bridge was not initialized. ';
        } else {
          errorDetail = 'requestAuthorization function is missing from loaded module. ';
        }

        errorDetail +=
          `Platform: ${Platform.OS}. ` +
          `newArchEnabled: true (Nitro/JSI required). ` +
          `Legacy NativeModules.AppleHealthKit: ${hasLegacyAppleHealthKit ? 'PRESENT (old library still linked!)' : 'absent (correct)'}. ` +
          'To fix: (1) Run "npx expo prebuild --clean". ' +
          '(2) Build: "eas build --profile development --platform ios". ' +
          '(3) Install the new .ipa — Expo Go cannot load Nitro modules.';

        setBridgeErrorDetail(errorDetail);
        return;
      }

      // ── Step 3: Device HealthKit availability check ─────────────────────
      // NOTE: iPadOS 17+ on Apple Silicon iPads (M1, M2, M3, M4) DOES support
      // HealthKit. The sync check can sometimes return false transiently on iPad
      // at cold boot; the async version is more reliable. We do NOT block the
      // flow on 'unavailable' — we only log it and let the user attempt init.
      try {
        const availability = await checkDeviceHealthAvailability();
        setDeviceAvailability(availability);
        console.log(`[HealthKit onboarding] 📱 Device HealthKit availability: ${
          availability === 'available' ? '✅ Supported' :
          availability === 'unavailable' ? '⚠️ Reports unavailable (may be transient on iPadOS)' : '❓ Unknown'
        }`);

        if (availability === 'unavailable') {
          // On iPadOS with M-series chips, isHealthDataAvailable can transiently
          // return false during cold start. Do NOT hard-block here — the user can
          // still attempt calibration and the actual requestAuthorization call will
          // be the definitive check. Log for diagnostics only.
          console.warn(
            '[HealthKit onboarding] ⚠️ Device reports HealthKit unavailable. ' +
            'This may be transient on iPadOS M-series devices. Not blocking calibration.'
          );
          // Don't setBridgeErrorDetail or return — allow the user to proceed
        }
      } catch (e) {
        console.warn('[HealthKit onboarding] Device availability check threw:', e);
        setDeviceAvailability('unknown');
      }

      // ── Step 4: Current authorization status ────────────────────────────
      try {
        const authStatus = await getHealthKitAuthorizationStatus();
        setLiveAuthStatus(authStatus);
        console.log(`[HealthKit onboarding] 🔐 Current authorization status (StepCount): ${authStatus}`);
        console.log(`[HealthKit onboarding]   Interpretation: ${
          authStatus === 'NotDetermined' ? '✅ Fresh — OS has not shown the permission dialog yet'
          : authStatus === 'SharingAuthorized' ? '✅ Already authorized'
          : authStatus === 'SharingDenied' ? '⚠️  Sharing Denied — user denied or revoked'
          : '❓ Unavailable — method not callable on this build'
        }`);
      } catch (e) {
        console.warn('[HealthKit onboarding] Auth status check threw:', e);
        setLiveAuthStatus('Unavailable');
      }

      // ── Step 5: Request status (will OS show a prompt?) ─────────────────
      try {
        const reqStatus = await getRequestStatusForAuthorization();
        setRequestStatus(reqStatus);
        console.log(`[HealthKit onboarding] 📋 getRequestStatusForAuthorization → ${reqStatus}`);
        console.log(`[HealthKit onboarding]   ${
          reqStatus === 'shouldRequest' ? '✅ OS WILL show the permission sheet'
          : reqStatus === 'unnecessary' ? '⚠️  OS will NOT show the sheet — permissions already resolved'
          : reqStatus === 'unknown' ? '❓ OS returned unknown — indeterminate'
          : '❓ Method unavailable on this build'
        }`);
      } catch { /* non-fatal */ }

      console.log(`[HealthKit onboarding] ════════════════════════════════════════`);
      console.log(`[HealthKit onboarding] ✅ DIAGNOSTIC COMPLETE`);
      console.log(`[HealthKit onboarding] ════════════════════════════════════════`);
    };

    runDiagnostics();
  }, []);

  // ── AppState listener: refresh HealthKit status when returning from Health app ──
  // When the user is sent to the Health app (via handleRepairLink or handleReRequestHealth)
  // and then returns, iOS does NOT fire a re-mount. We must listen for the 'active'
  // app state transition and re-query HealthKit authorization so the UI immediately
  // reflects the new status without requiring a manual re-scan.
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const appStateRef = { current: AppState.currentState };

    const handleAppStateChange = async (nextState: AppStateStatus) => {
      const wasBackground = appStateRef.current === 'background' || appStateRef.current === 'inactive';
      const isNowActive = nextState === 'active';

      appStateRef.current = nextState;

      if (!wasBackground || !isNowActive) return;

      console.log('[HealthKit onboarding] 📱 App foregrounded — refreshing authorization status...');

      // Only refresh when we're in a state where the user could have changed settings
      if (phase !== 'spinup' && phase !== 'calibrating') {
        try {
          const freshStatus = await getHealthKitAuthorizationStatus();
          setLiveAuthStatus(freshStatus);
          console.log(`[HealthKit onboarding] 🔄 Refreshed auth status on foreground: ${freshStatus}`);

          // If user just granted permission in Health app, reflect it
          if (freshStatus === 'SharingAuthorized' && healthState === 'denied') {
            console.log('[HealthKit onboarding] ✅ Permission granted in Health app — updating ring state');
            setHealthState('sealed');
            hapticThud();
            // If this was the only denied permission, mark calibration complete
            if (locationState !== 'denied' && motionState !== 'denied') {
              setPhase('complete');
            }
          }

          // Also refresh the request-status for the diagnostics panel
          try {
            const freshReqStatus = await getRequestStatusForAuthorization();
            setRequestStatus(freshReqStatus);
            console.log(`[HealthKit onboarding] 🔄 Refreshed request status on foreground: ${freshReqStatus}`);
          } catch { /* non-fatal */ }
        } catch (e) {
          console.warn('[HealthKit onboarding] AppState refresh: status check failed:', e);
        }

        // Also refresh the global permission singleton so other screens stay in sync
        try {
          await forcePermissionRecheck();
        } catch { /* non-fatal */ }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [phase, healthState, locationState, motionState]);

  // NOTE: We intentionally do NOT set phase='broken' on mount when location/motion
  // are already denied from a prior session. Doing so was the root cause of
  // "Repair Link shows on fresh install" — it blocked the Contact Plate handler
  // from ever firing `initializeHealthKit`, so the HealthKit OS prompt was never
  // shown. Instead, we always let the user tap "Initiate Calibration" first. If
  // any permissions are denied, they come back denied during the calibration flow
  // and `isBroken` becomes true via the `phase === 'complete'` branch below.

  // ── Entrance animation ────────────────────────────────────────────────────
  useEffect(() => {
    Animated.parallel([
      Animated.timing(entranceFade, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(entranceSlide, {
        toValue: 0,
        tension: 40,
        friction: 9,
        useNativeDriver: true,
      }),
    ]).start();
  }, [entranceFade, entranceSlide]);

  // ── Post-Ritual Status Verification ────────────────────────────────────────
  // 2 seconds after the ritual completes (phase transitions to 'sealing' or
  // 'complete'), verify the actual data accessibility via a test query.
  //
  // IMPORTANT: We no longer check authorizationStatusFor(StepCount) for SharingDenied
  // to gate read access. SharingDenied from that API only reflects WRITE authorization
  // (whether the app can write step data), NOT read authorization. On devices where
  // write was previously denied, this was incorrectly triggering the repair UI even
  // though read access was perfectly functional.
  //
  // New strategy: getHealthKitAuthorizationStatus() now performs an actual test query.
  //   - SharingAuthorized: query succeeded → data is accessible, no repair needed
  //   - SharingDenied: query threw → actual read access is blocked → show repair
  //   - NotDetermined: OS hasn't shown the prompt yet → prompt may have been suppressed
  //
  // iPadOS FIX: On iPad Air (M3) and other iPadOS devices, the HealthKit store
  // may take slightly longer to propagate authorization state after the user
  // grants access. A premature verification query can throw transiently, falsely
  // triggering the repair flow and crashing the navigation. We guard against
  // this by: (1) checking a `cancelled` flag on unmount, (2) retrying once
  // after 1s if the first query fails, (3) not forcing `denied` state if
  // healthState was already sealed by the main flow.
  useEffect(() => {
    if (phase !== 'sealing' && phase !== 'complete') return;

    let cancelled = false;

    const runVerification = async () => {
      console.log('[HealthKit Verification] ⏱ Running post-ritual status check (2s after completion)...');
      try {
        const status = await getHealthKitAuthorizationStatus();
        if (cancelled) return; // Component unmounted — abort state updates
        console.log(`[HealthKit Verification] Authorization status (query-based): ${status}`);

        if (status === 'NotDetermined') {
          console.warn(
            '[HealthKit Verification] 🚨 STATUS STILL NotDetermined after ritual — ' +
            'the HealthKit prompt was likely blocked by Screen Time, Privacy & Security ' +
            'restrictions, or a device management profile. Forcing repair state.'
          );
          setShowRestrictionHint(true);
          setHealthState('denied');
          setPhase('complete');
        } else if (status === 'SharingDenied') {
          // On iPadOS, a transient query failure can happen immediately after auth.
          // Retry once after a short delay before concluding access is truly blocked.
          console.warn(
            '[HealthKit Verification] ⚠️ STATUS=SharingDenied — retrying in 1.5s (iPadOS propagation delay)...'
          );
          await new Promise<void>(r => setTimeout(r, 1500));
          if (cancelled) return;

          const retryStatus = await getHealthKitAuthorizationStatus();
          if (cancelled) return;
          console.log(`[HealthKit Verification] Retry status: ${retryStatus}`);

          if (retryStatus === 'SharingAuthorized') {
            console.log('[HealthKit Verification] ✅ Retry succeeded — transient iPadOS propagation delay resolved.');
            setHealthState(prev => prev === 'denied' ? 'sealed' : prev);
          } else if (retryStatus === 'SharingDenied') {
            // Only force denied if the main flow didn't already seal it
            // (healthState === 'sealed' means the authorization callback succeeded)
            setHealthState(prev => {
              if (prev === 'sealed') {
                // Main flow already confirmed success — don't override
                console.log('[HealthKit Verification] Health ring already sealed by main flow — keeping sealed.');
                return prev;
              }
              console.warn('[HealthKit Verification] Confirmed: read access is blocked after retry.');
              return 'denied';
            });
            setPhase('complete');
          }
        } else if (status === 'SharingAuthorized') {
          console.log('[HealthKit Verification] ✅ Test query succeeded — data is accessible. All good.');
          setHealthState(prev => prev === 'denied' ? 'sealed' : prev);
        } else {
          console.log(`[HealthKit Verification] Status is ${status} — skipping correction.`);
        }
      } catch (err) {
        // On iPadOS, the verification query itself can throw during propagation.
        // This is non-fatal — don't crash or force a denied state.
        if (cancelled) return;
        console.warn('[HealthKit Verification] Error during status check (non-fatal):', err);
      }
    };

    const verificationTimer = setTimeout(runVerification, 2000);

    return () => {
      cancelled = true;
      clearTimeout(verificationTimer);
    };
  }, [phase]);

  // ── Button idle pulse ─────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== 'idle' && phase !== 'broken') return;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(buttonPulse, {
          toValue: 1.025,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(buttonPulse, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [phase, buttonPulse]);

  // ─── Seal (lock) a single ring ────────────────────────────────────────────
  const sealRing = useCallback(
    (key: 'health' | 'location' | 'motion', setter: (s: PermState) => void, result: PermState) => {
      stopRingSpin(key);
      setter(result);
      hapticThud();

      // Flash scale bump on seal
      Animated.sequence([
        Animated.timing(sealScale, { toValue: 1.05, duration: 80, useNativeDriver: true }),
        Animated.spring(sealScale, { toValue: 1, useNativeDriver: true, friction: 4 }),
      ]).start();

      resolvedCount.current += 1;
      if (resolvedCount.current >= 3) {
        sealingDone.current = true;
        // Brief delay then transition to complete
        setTimeout(() => setPhase('complete'), 400);
      }
    },
    [stopRingSpin, sealScale],
  );

  // ─── Main handler: Contact Plate pressed ─────────────────────────────────
  //
  // ARCHITECTURE: Immediate bridge dispatch (NO artificial delay)
  //
  // iOS requires that HKHealthStore.requestAuthorization is called within the
  // "user-initiated interaction" window (~300ms). Any setTimeout > ~100ms
  // causes iOS to lose the gesture association and silently suppress the
  // permission sheet. Previous 500ms delay was the ROOT CAUSE of the broken
  // permission flow.
  //
  // New approach:
  // 1. Dispatch the HealthKit bridge call IMMEDIATELY on tap (synchronous,
  //    inside the same event loop tick as the gesture handler).
  // 2. Fire animations in parallel (they don't block the bridge).
  // 3. Use InteractionManager.runAfterInteractions for post-bridge UI work.
  //
  // The button `disabled={isSpinning}` prevents double-invocation.
  const handleInitiate = useCallback(() => {
    const tapTimestamp = Date.now();
    console.log(`[HealthKit onboarding] ⚡ CONTACT PLATE tapped — ${new Date().toISOString()}`);

    // Clear any previous error
    setBridgeErrorDetail(null);

    // ── Diagnostic: Pre-call status (async, does not block bridge dispatch) ──
    // Fires in parallel — does NOT delay the bridge call.
    getHealthKitAuthorizationStatus().then(status => {
      console.log(`[HealthKit onboarding] 📊 PRE-CALL auth status (async): ${status}`);
      console.log(`[HealthKit onboarding]   If status is NotDetermined, the OS SHOULD show the prompt.`);
      console.log(`[HealthKit onboarding]   If status is SharingDenied/Authorized, OS will silently resolve.`);
    }).catch(() => { /* non-fatal diagnostic */ });

    // ── Diagnostic: getRequestStatusForAuthorization (does not block) ──────
    // This tells us definitively whether the OS will show a prompt or not.
    getRequestStatusForAuthorization().then(reqStatus => {
      console.log(`[HealthKit onboarding] 📋 getRequestStatusForAuthorization (pre-call): ${reqStatus}`);
      setRequestStatus(reqStatus);
      if (reqStatus === 'unnecessary') {
        console.log(
          '[HealthKit onboarding] ⚠️ OS says request is "unnecessary" — permissions already resolved. ' +
          'The system sheet will NOT appear. If data access is denied, user must go to Health app settings.'
        );
      }
    }).catch(() => { /* non-fatal */ });

    // ── STEP 1: Dispatch HealthKit bridge call IMMEDIATELY ───────────────────
    // This MUST happen in the same synchronous tick as the user tap to preserve
    // iOS's gesture association context. The native bridge fires
    // HKHealthStore.requestAuthorization on the iOS main thread synchronously.
    console.log('[HealthKit onboarding] 🔐 initializeHealthKitDetailed() dispatched IMMEDIATELY (0ms delay).');
    console.log('[HealthKit onboarding]   Write types: [Steps, Weight] — forces OS dialog via dual share types.');
    const healthKitPromise = initializeHealthKitDetailed();
    console.log(`[HealthKit onboarding]   Bridge dispatched — elapsed since tap: ${Date.now() - tapTimestamp}ms`);

    // ── STEP 2: Fire animations (non-blocking, parallel to bridge call) ──────
    setPhase('spinup');
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    hapticWhirr(1400);

    // Slow-start spin on all three rings
    startRingSpin(healthSpin,   'health',   1800);
    startRingSpin(locationSpin, 'location', 2200);
    startRingSpin(motionSpin,   'motion',   1400);

    // Accelerate rings to high velocity after a brief delay
    setTimeout(() => {
      startRingSpin(healthSpin,   'health',   320);
      startRingSpin(locationSpin, 'location', 380);
      startRingSpin(motionSpin,   'motion',   260);
      hapticWhirr(600);
    }, 800);

    // ── STEP 3: Await bridge result, then handle Location + Motion ────────
    const runPermissionFlow = async () => {
      // Allow rings to reach velocity before transitioning to "calibrating"
      await new Promise<void>(r => setTimeout(r, 1300));
      setPhase('calibrating');
      setHealthState('requesting');

      // Await the HealthKit promise already in-flight (no new bridge call here)
      let healthGranted = false;
      let healthResult: HealthKitInitResult = { granted: false, errorDetail: null };
      try {
        console.log(`[HealthKit onboarding] ⏳ Awaiting HealthKit promise (dispatched ${Date.now() - tapTimestamp}ms ago)...`);
        healthResult = await healthKitPromise;
        healthGranted = healthResult.granted;
        console.log(`[HealthKit onboarding] ✅ HealthKit promise resolved → granted=${healthGranted} (total elapsed: ${Date.now() - tapTimestamp}ms)`);
        if (healthResult.errorDetail) {
          console.warn(`[HealthKit onboarding] ⚠️ Error detail: ${healthResult.errorDetail}`);
        }
      } catch (err) {
        console.error('[HealthKit onboarding] ❌ initializeHealthKitDetailed threw:', err);
        healthResult = {
          granted: false,
          errorDetail: `Unexpected exception: ${err instanceof Error ? err.message : JSON.stringify(err)}`,
        };
      }

      // ── Post-Bridge Authorization Status Verification ────────────────────
      // We verify by attempting an actual data query. This is the correct approach
      // because authorizationStatusFor(StepCount) reflects WRITE status, not READ status.
      // A query success (even 0 results) means read access is working.
      //
      // iPadOS FIX (iPad Air M3): On iPadOS, the HealthKit store can take 1-3 seconds
      // to propagate authorization state after the user grants access. During this window,
      // queryStatisticsForQuantity throws transiently — NOT because read access is denied,
      // but because the store hasn't finished initializing. We MUST NOT interpret a
      // transient failure as "SharingDenied" on iPad, as this was the root cause of the
      // crash immediately after granting access. Instead:
      //  - If requestAuthorization returned true (healthGranted=true), we TRUST it.
      //  - We only override healthGranted=false if the status is clearly NotDetermined
      //    (meaning the OS never showed the prompt at all).
      //  - A SharingDenied result when healthGranted=true is treated as a transient
      //    iPadOS propagation delay and logged but NOT acted upon.
      if (healthGranted) {
        try {
          const actualStatus = await getHealthKitAuthorizationStatus();
          setLiveAuthStatus(actualStatus);
          console.log(`[HealthKit onboarding] 🔍 Post-bridge status verification (query-based): ${actualStatus}`);

          if (actualStatus === 'SharingDenied') {
            // On iPadOS M-series, a transient query failure is expected within the first
            // few seconds after authorization. Since requestAuthorization already returned
            // true, we trust it and do NOT override healthGranted. The deferred post-ritual
            // verification (2s timer) will re-check and has retry logic for iPadOS.
            console.warn(
              '[HealthKit onboarding] ⚠️ Post-bridge query returned SharingDenied but requestAuthorization granted=true. ' +
              'Treating as iPadOS propagation delay — NOT overriding healthGranted. ' +
              'The post-ritual verification timer will re-verify in 2s with retry logic.'
            );
            // Do NOT set healthGranted = false here — trust the auth result
          } else if (actualStatus === 'NotDetermined') {
            console.warn('[HealthKit onboarding] ⚠️ Status remains NotDetermined. Prompt was suppressed.');
            healthGranted = false;
            healthResult = {
              granted: false,
              errorDetail: 'iOS status remains "Not Determined" — the permission prompt was not shown. ' +
                'Possible causes: (1) App is running in Expo Go (native module not linked), ' +
                '(2) Screen Time or Content & Privacy Restrictions are blocking Health access, ' +
                '(3) com.apple.developer.healthkit entitlement is missing from the build profile. ' +
                'Solution: Build a custom dev client with EAS, or check Settings → Screen Time → Content & Privacy Restrictions.',
            };
          } else {
            console.log('[HealthKit onboarding] ✅ Test query succeeded — data is accessible.');
          }
        } catch (statusErr) {
          // On iPadOS, even the verification call itself can throw during propagation.
          // Since requestAuthorization already succeeded, don't fail the flow.
          console.warn('[HealthKit onboarding] Post-bridge status check threw (non-fatal, iPadOS expected):', statusErr);
        }
      }

      // Surface error in UI if calibration failed
      if (!healthGranted && healthResult.errorDetail) {
        setBridgeErrorDetail(healthResult.errorDetail);
      }

      // ── Calibration Ping: Write to HealthKit to finalize OS registration ────
      // After successful authorization, write a minimal sample to the HealthKit
      // store. This forces iOS to register Stepquest in the Health app's "Apps" list.
      // IMPORTANT: This is fire-and-forget on iPadOS. On iPad Air (M3) and similar
      // devices, the write may fail because write authorization for BodyMass resolves
      // asynchronously on iPadOS, or the user may have denied write access while
      // granting read access. We MUST NOT let this block the onboarding or crash.
      if (healthGranted) {
        writeCalibrationPing()
          .then(pingSuccess => {
            console.log(`[HealthKit onboarding] 📡 Calibration ping: ${pingSuccess ? '✅ registered' : '⚠️ skipped (non-blocking)'}`);
          })
          .catch(pingErr => {
            // Completely swallowed — this must never surface to the user
            console.warn('[HealthKit onboarding] ⚠️ Calibration ping threw (non-blocking):', pingErr);
          });
      }

      sealRing('health', setHealthState, healthGranted ? 'sealed' : 'denied');

      // ── Location ─────────────────────────────────────────────────────
      setLocationState('requesting');
      let locationGranted = false;
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        locationGranted = status === 'granted';
      } catch (err) {
        console.warn('Location permission failed:', err);
      }
      sealRing('location', setLocationState, locationGranted ? 'sealed' : 'denied');

      // ── Motion ───────────────────────────────────────────────────────
      // NOTE: On iPads without motion/fitness hardware, Pedometer may be null
      // or requestPermissions may fail. In this case, treat motion as "sealed"
      // (not-applicable) so the user isn't blocked from proceeding. Motion data
      // is optional — the app functions with HealthKit step data alone.
      setMotionState('requesting');
      let motionGranted = false;
      if (Platform.OS !== 'web' && Pedometer) {
        try {
          const res = await Pedometer.requestPermissionsAsync();
          motionGranted = res.granted;
        } catch (err) {
          console.warn('Motion permission failed (treating as granted on iPad):', err);
          // On iPad, motion sensor may not be available — don't block onboarding
          motionGranted = true;
        }
      } else {
        // Pedometer not available (web or hardware missing) — skip gracefully
        motionGranted = true;
      }
      sealRing('motion', setMotionState, motionGranted ? 'sealed' : 'denied');

      // Mark that the flow ran, then recheck the permission singleton.
      // IMPORTANT: These async ops must complete BEFORE we set the sealing phase.
      // Previously, setPhase('sealing') fired here after sealRing had already
      // scheduled setPhase('complete') via setTimeout(400ms). If forcePermissionRecheck
      // resolved in <400ms the phase was regressed back to 'sealing', stalling the UI.
      // Fix: run async work first, then only transition to 'sealing' if the phase
      // hasn't already moved to 'complete' via sealRing's timer.
      //
      // iPadOS FIX: Both of these can throw on iPadOS if the HealthKit store is
      // still initializing after authorization. Wrap in try/catch so a failure
      // here never prevents the phase from advancing.
      try {
        await markHealthPermissionRequested();
      } catch (e) {
        console.warn('[HealthKit onboarding] markHealthPermissionRequested failed (non-fatal):', e);
      }
      try {
        await forcePermissionRecheck();
      } catch (e) {
        console.warn('[HealthKit onboarding] forcePermissionRecheck failed (non-fatal):', e);
      }

      // Only advance to sealing if the phase hasn't already transitioned to complete
      // via the sealRing() timer. Using a functional updater ensures we see the
      // most up-to-date phase value.
      setPhase(currentPhase => {
        if (currentPhase === 'complete' || currentPhase === 'broken') {
          // sealRing already transitioned us — don't regress
          return currentPhase;
        }
        return 'sealing';
      });
    };

    runPermissionFlow().catch(err => {
      console.error('[HealthKit onboarding] Permission flow encountered an unhandled error:', err);
      setBridgeErrorDetail(`Unhandled error in permission flow: ${err instanceof Error ? err.message : JSON.stringify(err)}`);
      // Transition to a safe state so the UI doesn't freeze on spinner
      setPhase(currentPhase => {
        if (currentPhase === 'spinup' || currentPhase === 'calibrating') return 'complete';
        return currentPhase;
      });
    });
  }, [startRingSpin, healthSpin, locationSpin, motionSpin, sealRing]);

  // ── Proceed to next screen ────────────────────────────────────────────────
  // iPadOS FIX: forcePermissionRecheck() can throw on iPadOS if the HealthKit
  // authorization state is still propagating. We must not let this crash block
  // navigation. The permission state will be rechecked on the next screen mount.
  const handleProceed = useCallback(async () => {
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await forcePermissionRecheck();
    } catch (e) {
      // Non-fatal: permission recheck failure should never block navigation.
      // The next screen and the root guard will re-verify permissions.
      console.warn('[HealthKit onboarding] forcePermissionRecheck failed during proceed (non-fatal):', e);
    }
    router.replace('/location-onboarding');
  }, []);

  // ── Repair Link ───────────────────────────────────────────────────────────
  // Multi-scheme fallback sequence for deep-linking to Health / Settings.
  //
  // IMPORTANT: canOpenURL is unreliable on iOS for system URLs — it returns
  // false even when openURL would succeed. We attempt openURL directly and
  // catch failures, cascading to the next scheme.
  //
  // NOTE: App-Prefs: is a PRIVATE Apple URL scheme that causes App Store
  // rejection (Guideline 2.5.1). Only approved schemes are used here:
  //  1. x-apple-health://sources  — opens Health → Data Access & Devices (iOS 14+)
  //  2. x-apple-health://         — opens Health app root (iOS 14+)
  //  3. Linking.openSettings()    — opens the app's own Settings page (approved API)
  //  4. app-settings:             — final fallback (approved scheme)
  const handleRepairLink = useCallback(() => {
    haptic(Haptics.ImpactFeedbackStyle.Light);

    console.log('[HealthKit onboarding] 🔧 REPAIR LINK tapped.');
    console.log('[HealthKit onboarding]   healthState   :', healthState);
    console.log('[HealthKit onboarding]   locationState :', locationState);
    console.log('[HealthKit onboarding]   motionState   :', motionState);
    console.log('[HealthKit onboarding]   phase         :', phase);

    const tryOpenSettings = async () => {
      // ── Scheme 1: x-apple-health://sources ─────────────────────────────
      // Opens Health → Data Access & Devices directly where Stepquest appears.
      // NOTE: We skip canOpenURL — it returns false for system apps even when
      // the scheme works. openURL throws on failure which we catch and cascade.
      try {
        await Linking.openURL('x-apple-health://sources');
        console.log('[HealthKit onboarding]   ✅ Opened via x-apple-health://sources');
        return;
      } catch (e) {
        console.warn('[HealthKit onboarding]   x-apple-health://sources open failed:', e);
      }

      // ── Scheme 2: x-apple-health:// ────────────────────────────────────
      // Opens the Health app root — user can navigate to Data Access & Devices.
      try {
        await Linking.openURL('x-apple-health://');
        console.log('[HealthKit onboarding]   ✅ Opened via x-apple-health://');
        return;
      } catch (e) {
        console.warn('[HealthKit onboarding]   x-apple-health:// open failed:', e);
      }

      // ── Scheme 3: Linking.openSettings() ───────────────────────────────
      // Opens the app's own Settings page. User can navigate to Privacy from there.
      try {
        await Linking.openSettings();
        console.log('[HealthKit onboarding]   ✅ Opened via Linking.openSettings()');
        return;
      } catch (e) {
        console.warn('[HealthKit onboarding]   Linking.openSettings() failed:', e);
      }

      // ── Scheme 4: app-settings: ─────────────────────────────────────────
      try {
        await Linking.openURL('app-settings:');
        console.log('[HealthKit onboarding]   ✅ Opened via app-settings:');
      } catch (e) {
        console.warn('[HealthKit onboarding]   app-settings: open failed — no more fallbacks:', e);
      }
    };

    tryOpenSettings();
  }, [healthState, locationState, motionState, phase]);

  // ── Re-request Health Permission ──────────────────────────────────────────
  // Called from the repair flow when the app doesn't appear in Health's
  // "Data Access & Devices" list. Re-triggers initializeHealthKitDetailed()
  // which invokes HKHealthStore.requestAuthorization again. Displays the
  // exact native bridge error in the UI if it fails.
  const handleReRequestHealth = useCallback(async () => {
    if (isReRequesting) return;
    setIsReRequesting(true);
    setBridgeErrorDetail(null);
    haptic(Haptics.ImpactFeedbackStyle.Medium);

    console.log('[HealthKit onboarding] 🔄 RE-REQUEST triggered from repair flow.');

    // ── Diagnostic: Pre-request status ─────────────────────────────────────
    try {
      const preStatus = await getHealthKitAuthorizationStatus();
      console.log(`[HealthKit onboarding] 🔍 PRE-RE-REQUEST status: ${preStatus}`);
    } catch (e) {
      console.warn('[HealthKit onboarding] Pre-request status check failed:', e);
    }

    const reRequestStart = Date.now();

    try {
      // Use the detailed version to capture error messages
      const result = await initializeHealthKitDetailed();
      const elapsed = Date.now() - reRequestStart;
      console.log(`[HealthKit onboarding] 🔄 Re-request result: granted=${result.granted}, error=${result.errorDetail}, elapsed=${elapsed}ms`);
      console.log(`[HealthKit onboarding] 🔄 Re-request timing: ${elapsed < 300 ? '🚨 SILENT RESOLUTION (<300ms)' : elapsed < 2000 ? '✅ Quick response' : '✅ User interacted with dialog'}`);

      if (result.granted) {
        // Verify via test query (query-based: SharingAuthorized=query OK, SharingDenied=query threw)
        const actualStatus = await getHealthKitAuthorizationStatus();
        console.log(`[HealthKit onboarding] 🔍 Re-request post-check (query-based): ${actualStatus}`);

        if (actualStatus === 'SharingDenied') {
          console.warn('[HealthKit onboarding] ⚠️ Re-request: Test query failed — read access still blocked.');
          setHealthState('denied');
          setBridgeErrorDetail(
            'HealthKit data query failed — read access is still blocked. ' +
            'Re-enable in: Health app → Data Access & Devices → Stepquest, or Settings → Privacy & Security → Health.'
          );
        } else if (actualStatus === 'NotDetermined') {
          console.warn('[HealthKit onboarding] ⚠️ Re-request: Status still NotDetermined after request.');
          setHealthState('denied');
          setBridgeErrorDetail(
            'iOS reports "Not Determined" after request. The permission prompt was not shown. ' +
            'This app may be running in Expo Go (native HealthKit module not linked) or Screen Time restrictions are blocking it.'
          );
        } else {
          // Permission granted successfully!
          setHealthState('sealed');
          hapticThud();
          setBridgeErrorDetail(null);
          try { await markHealthPermissionRequested(); } catch { /* non-fatal */ }
          try { await forcePermissionRecheck(); } catch { /* non-fatal */ }

          // ── Calibration Ping on Re-request Success ──────────────────────────
          // Fire-and-forget: Write a small sample to HealthKit so the app appears
          // in Health → Apps. Must not block UI or throw on iPadOS.
          writeCalibrationPing()
            .then(pingResult => {
              console.log(`[HealthKit onboarding] 📡 Re-request ping: ${pingResult ? '✅ registered' : '⚠️ skipped'}`);
            })
            .catch(pingErr => {
              console.warn('[HealthKit onboarding] ⚠️ Re-request calibration ping threw (non-blocking):', pingErr);
            });
        }
      } else {
        setHealthState('denied');
        setBridgeErrorDetail(result.errorDetail);
      }
    } catch (err) {
      console.error('[HealthKit onboarding] ❌ Re-request failed:', err);
      setHealthState('denied');
      setBridgeErrorDetail(`Unexpected error: ${err instanceof Error ? err.message : JSON.stringify(err)}`);
    } finally {
      setIsReRequesting(false);
    }
  }, [isReRequesting]);

  // ── Re-scan Aetheric Link ────────────────────────────────────────────────
  // Re-runs the full diagnostic pipeline: re-imports module state, re-checks
  // device availability, and refreshes authorization status. Kept for potential
  // future use — all state mutations affect status readout text.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleRescan = useCallback(async () => {
    if (isRescanning) return;
    setIsRescanning(true);
    haptic(Haptics.ImpactFeedbackStyle.Light);
    setBridgeErrorDetail(null);

    console.log('[HealthKit Rescan] ⚡ RE-SCANNING AETHERIC LINK...');
    console.log('[HealthKit Rescan]   Refreshing module import state...');

    try {
      // Re-capture import diagnostics (module may have loaded since mount)
      const diag = getHealthKitImportDiagnostics();
      setImportDiag(diag);
      console.log(`[HealthKit Rescan]   moduleLoaded:       ${diag.moduleLoaded}`);
      console.log(`[HealthKit Rescan]   importError:        ${diag.importError ?? 'none'}`);
      console.log(`[HealthKit Rescan]   importedModuleType: ${diag.importedModuleType}`);
      console.log(`[HealthKit Rescan]   isHealthDataAvailable: ${diag.isHealthDataAvailableFn}`);
      console.log(`[HealthKit Rescan]   requestAuthorization:  ${diag.requestAuthorizationFn}`);

      // Re-check bridge availability
      const bridgeAvailable = isNativeHealthModuleAvailable();
      console.log(`[HealthKit Rescan]   Nitro bridge: ${bridgeAvailable ? '✅ ACTIVE' : '❌ MISSING'}`);

      if (!bridgeAvailable) {
        setNativeBridgeMissing(true);
        setDeviceAvailability('unknown');
        setLiveAuthStatus(null);
        setRequestStatus(null);

        let errorDetail = '';
        if (diag.importError) {
          errorDetail = `Re-scan: Import error persists: "${diag.importError}". `;
        } else if (!diag.moduleLoaded) {
          errorDetail = 'Re-scan: Module still not loaded (require returned null/undefined). ';
        } else if (!diag.isHealthDataAvailableFn) {
          errorDetail = `Re-scan: Module loaded (${diag.importedModuleType}) but Nitro bridge functions are missing. ` +
            `Keys found: [${diag.importedModuleKeys.slice(0, 5).join(', ')}]. `;
        } else {
          errorDetail = 'Re-scan: requestAuthorization still missing. ';
        }
        errorDetail += 'A new binary build is required: npx expo prebuild --clean && eas build --profile development --platform ios';
        setBridgeErrorDetail(errorDetail);
        console.warn('[HealthKit Rescan] ❌ Bridge still missing after re-scan');
        return;
      }

      // Bridge is available — proceed with full diagnostic
      setNativeBridgeMissing(false);

      const availability = await checkDeviceHealthAvailability();
      setDeviceAvailability(availability);
      console.log(`[HealthKit Rescan]   Device availability: ${availability}`);

      const authStatus = await getHealthKitAuthorizationStatus();
      setLiveAuthStatus(authStatus);
      console.log(`[HealthKit Rescan]   Auth status: ${authStatus}`);

      const reqStatus = await getRequestStatusForAuthorization();
      setRequestStatus(reqStatus);
      console.log(`[HealthKit Rescan]   Request status: ${reqStatus}`);

      // If previously shown as "missing" and now resolved, reset state
      if (phase === 'idle' || phase === 'broken') {
        // Don't reset phase — let user manually initiate calibration
        console.log('[HealthKit Rescan] ✅ Re-scan complete — bridge is now available!');
      }

      haptic(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : JSON.stringify(e);
      console.error('[HealthKit Rescan] ❌ Re-scan threw:', errMsg);
      setBridgeErrorDetail(`Re-scan error: ${errMsg}`);
    } finally {
      setIsRescanning(false);
    }
  }, [isRescanning, phase]);

  // ── Determine contact plate mode ──────────────────────────────────────────
  const isBroken   = phase === 'broken' || (
    phase === 'complete' &&
    (healthState === 'denied' || locationState === 'denied' || motionState === 'denied')
  );
  const isComplete   = phase === 'complete' && !isBroken;
  const isSpinning   = phase === 'spinup' || phase === 'calibrating' || phase === 'sealing';

  const allSealed = healthState === 'sealed' && locationState === 'sealed' && motionState === 'sealed';

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Deep void background gradient */}
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.bgGradientTop} />
        <View style={[StyleSheet.absoluteFill, styles.bgBase]} />
      </View>

      {/* Ambient ring glow */}
      <View style={styles.ambientGlow} pointerEvents="none" />

      <Animated.View
        style={[
          styles.innerContainer,
          {
            opacity: entranceFade,
            transform: [{ translateY: entranceSlide }],
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={true}
        >
        {/* ── HEADER ───────────────────────────────────────────────── */}
        <View style={styles.header}>
          <ProgressDots current={2} />
          <Text style={styles.stepLabel}>STEP 02 OF 05</Text>
        </View>

        {/* ── TITLE ────────────────────────────────────────────────── */}
        <View style={styles.titleBlock}>
          <Text style={styles.title}>AETHERIC{'\n'}CALIBRATION</Text>
          <View style={styles.titleDivider} />
          <Text style={styles.subtitle}>ESTABLISH VITAL LINK</Text>
        </View>

        {/* ── RING STAGE ───────────────────────────────────────────── */}
        <Animated.View
          style={[
            styles.ringsStage,
            { transform: [{ scale: sealScale }] },
          ]}
        >
          {/* Outer background disc */}
          <View style={styles.ringsBg} />

          {/* Rings — outermost to innermost */}
          <BrassRing
            radius={RING_OUTER}
            ringWidth={3}
            label="Health"
            icon="heart-outline"
            spinAnim={healthSpin}
            state={healthState}
            tickCount={24}
          />
          <BrassRing
            radius={RING_MID}
            ringWidth={4}
            label="Location"
            icon="location-outline"
            spinAnim={locationSpin}
            state={locationState}
            tickCount={18}
          />
          <BrassRing
            radius={RING_INNER}
            ringWidth={3}
            label="Motion"
            icon="walk-outline"
            spinAnim={motionSpin}
            state={motionState}
            tickCount={12}
          />

          {/* Hub core */}
          <View style={styles.hub}>
            <View style={styles.hubOuter}>
              <View style={styles.hubInner}>
                <Ionicons
                  name={allSealed ? 'checkmark-sharp' : isSpinning ? 'sync' : 'radio-button-off'}
                  size={18}
                  color={allSealed ? C.aethericGreen : isSpinning ? C.brassLight : C.mercury}
                />
              </View>
            </View>
          </View>

          {/* Cardinal alignment marks (static, non-rotating) */}
          {[0, 90, 180, 270].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const r   = RING_OUTER + 10;
            return (
              <View
                key={deg}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: C.brassBorder,
                  left: RING_OUTER + Math.cos(rad) * r - 3,
                  top:  RING_OUTER + Math.sin(rad) * r - 3,
                }}
              />
            );
          })}
        </Animated.View>

        {/* ── STATUS READOUT ───────────────────────────────────────── */}
        <View style={styles.statusReadout}>
          {nativeBridgeMissing ? (
            <Text style={[styles.statusText, { color: C.denied }]}>
              ◈  NATIVE BRIDGE MISSING — DEV CLIENT REQUIRED
            </Text>
          ) : isBroken ? (
            <Text style={[styles.statusText, { color: C.denied }]}>
              ◈  BROKEN LINK DETECTED — REPAIR REQUIRED
            </Text>
          ) : isComplete ? (
            <Text style={[styles.statusText, { color: C.aethericGreen }]}>
              ◈  CALIBRATION COMPLETE — SEAL CONFIRMED
            </Text>
          ) : isSpinning ? (
            <Text style={[styles.statusText, { color: C.brassLight }]}>
              ◈  HANDSHAKE IN PROGRESS…
            </Text>
          ) : (
            <Text style={styles.statusText}>
              {requestStatus === 'unnecessary'
                ? '◈  PERMISSIONS ALREADY RESOLVED BY OS'
                : '◈  AWAITING INITIATION'}
            </Text>
          )}
        </View>

        {/* Restriction hint removed from UI — logged to console for monitoring */}

        {/* Runtime diagnostics panel removed from UI — all state logged to console */}

        {/* Native bridge missing panel removed from UI — logged to console for monitoring */}

        {/* Bridge error detail removed from UI — classified error logged to console */}

        {/* Spacer */}
        <View style={{ flex: 1, minHeight: 16 }} />

        {/* ── CONTACT PLATE ────────────────────────────────────────── */}
        {isBroken ? (
          <View style={styles.repairContainer}>
            {/* ── Health permission re-request ──────────────────────────── */}
            {healthState === 'denied' ? (
              <View style={styles.restorationGuide}>
                <View style={styles.restorationGuideHeader}>
                  <Ionicons name="heart-outline" size={14} color={C.denied} />
                  <Text style={styles.restorationGuideTitle}>HEALTH ACCESS REQUIRED</Text>
                </View>

                <View style={styles.restorationNote}>
                  <Ionicons name="information-circle-outline" size={12} color="rgba(255,59,48,0.5)" />
                  <Text style={styles.restorationNoteText}>
                    Tap below to request Health permission again. If the prompt does not appear,
                    use the secondary button to open the Health app manually.
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Primary action: Re-request permission (triggers native overlay) */}
            {healthState === 'denied' ? (
              <>
                <TouchableOpacity
                  style={styles.repairButton}
                  onPress={handleReRequestHealth}
                  activeOpacity={0.82}
                  disabled={isReRequesting}
                >
                  <View style={styles.repairButtonInner}>
                    <Ionicons name="refresh-outline" size={18} color={C.denied} />
                    <Text style={styles.repairButtonText}>
                      {isReRequesting ? 'REQUESTING…' : 'REQUEST PERMISSION'}
                    </Text>
                  </View>
                  <Text style={styles.repairSubtext}>
                    TRIGGERS THE SYSTEM HEALTH PERMISSION PROMPT
                  </Text>
                </TouchableOpacity>

                {/* Secondary: Open Health app manually (fallback) */}
                <TouchableOpacity
                  style={styles.repairButtonSecondary}
                  onPress={handleRepairLink}
                  activeOpacity={0.82}
                >
                  <View style={styles.repairButtonInner}>
                    <Ionicons name="heart-outline" size={16} color="rgba(255,59,48,0.6)" />
                    <Text style={styles.repairButtonTextSecondary}>OPEN HEALTH APP</Text>
                    <Ionicons name="open-outline" size={12} color="rgba(255,59,48,0.4)" />
                  </View>
                  <Text style={styles.repairSubtext}>
                    IF APP NOT IN HEALTH → DATA ACCESS & DEVICES
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={styles.repairButton}
                onPress={handleRepairLink}
                activeOpacity={0.82}
              >
                <View style={styles.repairButtonInner}>
                  <Ionicons name="settings-outline" size={18} color={C.denied} />
                  <Text style={styles.repairButtonText}>OPEN SETTINGS</Text>
                  <Ionicons name="open-outline" size={14} color="rgba(255,59,48,0.6)" />
                </View>
                <Text style={styles.repairSubtext}>
                  SETTINGS → STEPQUEST → PERMISSIONS
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : isComplete ? (
          <TouchableOpacity
            style={styles.proceedButton}
            onPress={handleProceed}
            activeOpacity={0.85}
          >
            <View style={styles.proceedButtonInner}>
              <Ionicons name="lock-closed" size={18} color={C.aethericGreen} />
              <Text style={styles.proceedButtonText}>PROCEED TO MAP</Text>
              <Ionicons name="arrow-forward" size={16} color={C.aethericGreen} />
            </View>
            <View style={styles.proceedGlow} />
          </TouchableOpacity>
        ) : (
          <Animated.View style={{ transform: [{ scale: buttonPulse }], width: '100%' }}>
            <TouchableOpacity
              style={[
                styles.contactPlate,
                isSpinning && styles.contactPlateActive,
                nativeBridgeMissing && styles.contactPlateDisabled,
              ]}
              onPress={handleInitiate}
              disabled={isSpinning || nativeBridgeMissing}
              activeOpacity={0.88}
            >
              {/* Plate texture layers */}
              <View style={styles.plateSurface}>
                {/* Top highlight streak */}
                <View style={styles.plateHighlightStreak} />

                <View style={styles.plateContent}>
                  {isSpinning ? (
                    <>
                      <Ionicons name="sync" size={22} color={C.brassLight} />
                      <Text style={styles.plateText}>CALIBRATING…</Text>
                    </>
                  ) : (
                    <>
                      <View style={styles.plateIconWrap}>
                        <Ionicons name="radio-button-on-outline" size={22} color={C.mercury} />
                      </View>
                      <Text style={styles.plateText}>INITIATE CALIBRATION</Text>
                    </>
                  )}
                </View>

                {/* Bottom edge shadow */}
                <View style={styles.plateBottomEdge} />
              </View>

              {/* Brass border top edge */}
              <View style={styles.plateBrassTop} />
              <View style={styles.plateBrassBottom} />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* ── FOOTER ───────────────────────────────────────────────── */}
        <View style={styles.footer}>
          <Ionicons name="lock-closed-outline" size={10} color={C.textDim} />
          <Text style={styles.footerText}>
            All permissions are processed on-device. Data never leaves your hardware.
          </Text>
        </View>

        {/* ── VERSION STAMP ────────────────────────────────────────── */}
        {/* Always-visible binary identifier — compare against EAS build list */}
        <View style={{ alignItems: 'center', paddingBottom: 6 }}>
          <Text style={{
            fontSize: 9,
            color: C.textDim,
            letterSpacing: 1.2,
            fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
          }}>
            v{appVersion} · build {buildVersion} · {Platform.OS}
          </Text>
        </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: C.void,
  },
  bgBase: {
    backgroundColor: C.void,
  },
  bgGradientTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 300,
    backgroundColor: 'rgba(30,22,5,0.45)',
  },
  ambientGlow: {
    position: 'absolute',
    top: '30%',
    left: '50%',
    width: SW * 1.2,
    height: SW * 1.2,
    marginLeft: -(SW * 0.6),
    marginTop: -(SW * 0.6),
    borderRadius: SW * 0.6,
    backgroundColor: 'rgba(200,168,78,0.04)',
  },

  innerContainer: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    flexGrow: 1,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
  },

  // Header
  header: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
    marginBottom: 18,
  },
  stepLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: C.textDim,
    letterSpacing: 2.5,
  },

  // Title
  titleBlock: {
    alignItems: 'center',
    marginBottom: 36,
    gap: 8,
  },
  title: {
    fontSize: 30,
    fontWeight: '900',
    color: C.textPrimary,
    textAlign: 'center',
    letterSpacing: 6,
    lineHeight: 40,
  },
  titleDivider: {
    width: 60,
    height: 1,
    backgroundColor: C.brassBorder,
  },
  subtitle: {
    fontSize: 10,
    fontWeight: '700',
    color: C.textGold,
    letterSpacing: 4,
  },

  // Ring stage
  ringsStage: {
    width: RING_OUTER * 2 + 40,
    height: RING_OUTER * 2 + 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 48,
  },
  ringsBg: {
    position: 'absolute',
    width: RING_OUTER * 2 + 20,
    height: RING_OUTER * 2 + 20,
    borderRadius: RING_OUTER + 10,
    backgroundColor: 'rgba(10,8,3,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.08)',
  },

  // Hub
  hub: {
    position: 'absolute',
    width: RING_INNER * 2 - 16,
    height: RING_INNER * 2 - 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubOuter: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(200,168,78,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubInner: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Status
  statusReadout: {
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
    color: C.textDim,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },

  // Contact Plate button
  contactPlate: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.plateBorder,
    ...Platform.select({
      ios: {
        shadowColor: C.brass,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 16,
      },
      android: { elevation: 10 },
    }),
  },
  contactPlateActive: {
    borderColor: 'rgba(200,168,78,0.6)',
  },
  plateSurface: {
    backgroundColor: C.plateDark,
    overflow: 'hidden',
  },
  plateHighlightStreak: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  plateContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 20,
    paddingHorizontal: 28,
  },
  plateIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(184,184,192,0.08)',
    borderWidth: 1,
    borderColor: C.mercuryDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plateText: {
    fontSize: 14,
    fontWeight: '800',
    color: C.mercury,
    letterSpacing: 3.5,
    textTransform: 'uppercase',
  },
  plateBottomEdge: {
    height: 3,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  plateBrassTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: C.brass,
    opacity: 0.6,
  },
  plateBrassBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: C.brassDark,
    opacity: 0.5,
  },

  // Proceed button (post-calibration)
  proceedButton: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,255,136,0.4)',
    backgroundColor: 'rgba(0,255,136,0.06)',
    ...Platform.select({
      ios: {
        shadowColor: C.aethericGreen,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.4,
        shadowRadius: 18,
      },
      android: { elevation: 10 },
    }),
  },
  proceedButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 20,
    paddingHorizontal: 28,
  },
  proceedButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: C.aethericGreen,
    letterSpacing: 3.5,
  },
  proceedGlow: {
    position: 'absolute',
    inset: 0,
    borderRadius: 14,
    backgroundColor: C.aethericGreenDim,
  },

  // Repair container (instructions + button)
  repairContainer: {
    width: '100%',
    gap: 10,
  },
  repairInstructions: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.25)',
    backgroundColor: 'rgba(255,59,48,0.04)',
    paddingVertical: 14,
    paddingHorizontal: 18,
    gap: 8,
  },
  repairInstructionsTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: 'rgba(255,59,48,0.7)',
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  repairSteps: {
    gap: 5,
  },
  repairStep: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 18,
  },
  repairStepBold: {
    fontWeight: '700',
    color: C.textPrimary,
  },

  // ── Manual Restoration Guide ──────────────────────────────────────────────
  restorationGuide: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,59,48,0.30)',
    backgroundColor: 'rgba(20,8,8,0.85)',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 12,
  },
  restorationGuideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,59,48,0.15)',
  },
  restorationGuideTitle: {
    fontSize: 9,
    fontWeight: '900',
    color: C.denied,
    letterSpacing: 2.5,
    textTransform: 'uppercase',
  },
  restorationPath: {
    gap: 8,
  },
  restorationPathLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: 'rgba(255,59,48,0.45)',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  restorationSteps: {
    gap: 7,
  },
  restorationStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
  },
  restorationStepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,59,48,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  restorationStepNum: {
    fontSize: 10,
    fontWeight: '900',
    color: C.denied,
  },
  restorationStepCircle: {
    fontSize: 14,
    fontWeight: '700',
    color: C.denied,
    marginRight: 8,
    width: 20,
    textAlign: 'center',
  },
  restorationStepArrow: {
    width: 8,
    height: 1,
    backgroundColor: 'rgba(255,59,48,0.25)',
    marginRight: 6,
  },
  restorationNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,59,48,0.12)',
  },
  restorationNoteText: {
    flex: 1,
    fontSize: 11,
    color: C.textSecondary,
    lineHeight: 16,
  },
  restorationStepText: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 18,
    flex: 1,
  },
  restorationStepBold: {
    fontWeight: '800',
    color: C.textPrimary,
  },
  restorationDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 2,
  },
  restorationDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,59,48,0.12)',
  },
  restorationDividerText: {
    fontSize: 9,
    fontWeight: '700',
    color: 'rgba(255,59,48,0.35)',
    letterSpacing: 2,
  },
  restorationBreadcrumb: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    backgroundColor: 'rgba(255,59,48,0.06)',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.15)',
    gap: 2,
  },
  restorationBreadcrumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  restorationBreadcrumbText: {
    fontSize: 11,
    fontWeight: '700',
    color: C.textPrimary,
    letterSpacing: 0.3,
  },
  restorationBreadcrumbNote: {
    fontSize: 11,
    color: C.textSecondary,
    marginTop: 2,
    paddingHorizontal: 2,
  },

  // Repair button
  repairButton: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,59,48,0.4)',
    backgroundColor: 'rgba(255,59,48,0.05)',
    paddingVertical: 18,
    paddingHorizontal: 28,
    alignItems: 'center',
    gap: 4,
  },
  repairButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  repairButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: C.denied,
    letterSpacing: 3,
  },
  repairSubtext: {
    fontSize: 9,
    color: 'rgba(255,59,48,0.5)',
    letterSpacing: 1.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  repairButtonSecondary: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.2)',
    backgroundColor: 'rgba(255,59,48,0.02)',
    paddingVertical: 14,
    paddingHorizontal: 28,
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
  },
  repairButtonTextSecondary: {
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(255,59,48,0.6)',
    letterSpacing: 2,
  },

  // Restriction hint (post-ritual verification)
  restrictionHint: {
    width: '100%',
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.35)',
    backgroundColor: 'rgba(200,168,78,0.06)',
    padding: 14,
    gap: 8,
  },
  restrictionHintHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  restrictionHintTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: C.brass,
    letterSpacing: 2,
  },
  restrictionHintBody: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 18,
  },
  restrictionHintBold: {
    fontWeight: '800',
    color: C.textPrimary,
  },
  restrictionHintSteps: {
    gap: 4,
    paddingLeft: 4,
  },
  restrictionHintStep: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 20,
  },
  restrictionHintFooter: {
    fontSize: 11,
    color: C.textDim,
    lineHeight: 16,
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200,168,78,0.15)',
  },

  // Contact plate disabled (native bridge missing)
  contactPlateDisabled: {
    opacity: 0.4,
    borderColor: 'rgba(255,59,48,0.3)',
  },

  // Native Bridge Missing card
  nativeBridgeMissingContainer: {
    width: '100%',
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255,59,48,0.5)',
    backgroundColor: 'rgba(255,20,20,0.06)',
    padding: 16,
    gap: 10,
  },
  nativeBridgeMissingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,59,48,0.2)',
  },
  nativeBridgeMissingTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: C.denied,
    letterSpacing: 2,
  },
  nativeBridgeMissingBody: {
    fontSize: 12,
    color: C.textSecondary,
    lineHeight: 18,
  },
  nativeBridgeMissingSteps: {
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.15)',
  },
  nativeBridgeMissingStep: {
    fontSize: 11,
    color: C.textSecondary,
    lineHeight: 18,
  },
  nativeBridgeMissingCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 10,
    color: C.brassLight,
    fontWeight: '700',
  },
  nativeBridgeMissingFooter: {
    fontSize: 10,
    color: C.textDim,
    lineHeight: 15,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,59,48,0.12)',
    fontStyle: 'italic',
  },

  // Runtime diagnostics panel
  diagnosticsPanel: {
    width: '100%',
    marginTop: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.2)',
    backgroundColor: 'rgba(200,168,78,0.04)',
    padding: 10,
    gap: 6,
  },
  diagnosticsPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200,168,78,0.12)',
    marginBottom: 2,
  },
  diagnosticsPanelTitle: {
    fontSize: 8,
    fontWeight: '800',
    color: C.brassDark,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  diagnosticsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  diagnosticsLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: 'rgba(200,168,78,0.45)',
    letterSpacing: 1.5,
    minWidth: 46,
  },
  diagnosticsValue: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    flex: 1,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  // Bridge error diagnostic (shows exact native rejection reason)
  bridgeErrorContainer: {
    width: '100%',
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,59,48,0.4)',
    backgroundColor: 'rgba(255,59,48,0.06)',
    padding: 14,
    gap: 8,
  },
  bridgeErrorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bridgeErrorTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: C.denied,
    letterSpacing: 1.5,
  },
  bridgeErrorBody: {
    fontSize: 11,
    color: 'rgba(255,200,180,0.85)',
    lineHeight: 16,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  // Footer
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 8,
  },
  footerText: {
    flex: 1,
    fontSize: 11,
    color: C.textDim,
    lineHeight: 16,
    textAlign: 'center',
  },

  // Version badge — shown in NATIVE BRIDGE MISSING card and footer
  versionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(200,168,78,0.08)',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.2)',
    marginBottom: 6,
  },
  versionBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: C.brassDark,
    letterSpacing: 1,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  // Re-scan Aetheric Link button (shown inside "bridge missing" card)
  rescanButton: {
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.35)',
    backgroundColor: 'rgba(200,168,78,0.05)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 4,
  },
  rescanButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rescanButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: C.brass,
    letterSpacing: 2.5,
  },
  rescanButtonSubtext: {
    fontSize: 8,
    color: C.brassDark,
    letterSpacing: 1.5,
    textAlign: 'center',
  },
});
