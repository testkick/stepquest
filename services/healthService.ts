/**
 * Health Service — @kingstinct/react-native-healthkit
 *
 * Migrated from react-native-health (legacy bridge) to
 * @kingstinct/react-native-healthkit (Nitro/TurboModule, New Architecture compatible).
 *
 * KEY DIFFERENCES FROM OLD LIBRARY:
 *  - All APIs are async/Promise-based (no callbacks)
 *  - No AppleHealthKit singleton — named exports from the package
 *  - isHealthDataAvailable() is synchronous (no callback)
 *  - requestAuthorization() returns Promise<boolean>
 *  - authorizationStatusFor() is synchronous
 *  - getRequestStatusForAuthorization() returns Promise<AuthorizationRequestStatus>
 *  - saveQuantitySample() for writing data
 *  - queryStatisticsForQuantity() for reading aggregated data
 *
 * NEW ARCH COMPATIBILITY:
 *  - react-native-health uses the Old Architecture JSI bridge — returns null on
 *    newArchEnabled:true because TurboModules do NOT load legacy NativeModules.
 *  - @kingstinct/react-native-healthkit uses react-native-nitro-modules which is
 *    fully compatible with the New Architecture (Fabric + TurboModules).
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ─── @kingstinct/react-native-healthkit imports ────────────────────────────────
// All imports are wrapped in try/catch to handle the case where the native
// module is not available (Expo Go, web, unlinked binary). In those cases
// every function degrades gracefully.
let HKAvailable = false;
let requestAuthorization: ((data: { toRead: string[]; toWrite: string[] }) => Promise<boolean>) | null = null;
let isHealthDataAvailable: (() => boolean) | null = null;
let isHealthDataAvailableAsync: (() => Promise<boolean>) | null = null;
let authorizationStatusFor: ((type: string) => number) | null = null;
let getRequestStatusForAuthorization: ((data: { toRead: string[]; toWrite: string[] }) => Promise<number>) | null = null;
let queryStatisticsForQuantity: ((identifier: string, statistics: string[], options?: { filter?: { date?: { startDate?: Date; endDate?: Date } }; unit?: string }) => Promise<{ sumQuantity?: { quantity: number }; averageQuantity?: { quantity: number } }>) | null = null;
let saveQuantitySample: ((identifier: string, unit: string, value: number, start: Date, end: Date) => Promise<unknown>) | null = null;
let AuthorizationRequestStatusEnum: Record<string, number> = { unknown: 0, shouldRequest: 1, unnecessary: 2 };
let AuthorizationStatusEnum: Record<string, number> = { notDetermined: 0, sharingDenied: 1, sharingAuthorized: 2 };

// Verbose import logging — critical for diagnosing "null bridge" issues
let _importError: string | null = null;
let _importedModule: unknown = null;

if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const HK = require('@kingstinct/react-native-healthkit');
    _importedModule = HK;

    console.log('[HealthKit Import] ✅ @kingstinct/react-native-healthkit loaded');
    console.log('[HealthKit Import]   Module type:', typeof HK);
    console.log('[HealthKit Import]   Module keys:', HK && typeof HK === 'object' ? Object.keys(HK).slice(0, 20).join(', ') + '...' : 'N/A');
    console.log('[HealthKit Import]   isHealthDataAvailable:', typeof HK?.isHealthDataAvailable);
    console.log('[HealthKit Import]   requestAuthorization:', typeof HK?.requestAuthorization);
    console.log('[HealthKit Import]   authorizationStatusFor:', typeof HK?.authorizationStatusFor);
    console.log('[HealthKit Import]   getRequestStatusForAuthorization:', typeof HK?.getRequestStatusForAuthorization);
    console.log('[HealthKit Import]   saveQuantitySample:', typeof HK?.saveQuantitySample);
    console.log('[HealthKit Import]   queryStatisticsForQuantity:', typeof HK?.queryStatisticsForQuantity);

    if (HK && typeof HK.isHealthDataAvailable === 'function') {
      isHealthDataAvailable = HK.isHealthDataAvailable;
      HKAvailable = true;
      console.log('[HealthKit Import] ✅ Native Nitro module bridge confirmed ACTIVE');
    } else {
      console.warn('[HealthKit Import] ⚠️  isHealthDataAvailable not a function — Nitro bridge may be missing');
      console.warn('[HealthKit Import]   This usually means: newArchEnabled=true but binary was built without Nitro/JSI support,');
      console.warn('[HealthKit Import]   or the app is running in Expo Go (which cannot load native modules).');
      _importError = `Module loaded but isHealthDataAvailable is ${typeof HK?.isHealthDataAvailable} — Nitro bridge not initialized`;
    }

    if (typeof HK?.isHealthDataAvailableAsync === 'function') {
      isHealthDataAvailableAsync = HK.isHealthDataAvailableAsync;
    }
    if (typeof HK?.requestAuthorization === 'function') {
      requestAuthorization = HK.requestAuthorization;
    }
    if (typeof HK?.authorizationStatusFor === 'function') {
      authorizationStatusFor = HK.authorizationStatusFor;
    }
    if (typeof HK?.getRequestStatusForAuthorization === 'function') {
      getRequestStatusForAuthorization = HK.getRequestStatusForAuthorization;
    }
    if (typeof HK?.queryStatisticsForQuantity === 'function') {
      queryStatisticsForQuantity = HK.queryStatisticsForQuantity;
    }
    if (typeof HK?.saveQuantitySample === 'function') {
      saveQuantitySample = HK.saveQuantitySample;
    }
    if (HK?.AuthorizationRequestStatus) {
      AuthorizationRequestStatusEnum = HK.AuthorizationRequestStatus;
    }
    if (HK?.AuthorizationStatus) {
      AuthorizationStatusEnum = HK.AuthorizationStatus;
    }
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : JSON.stringify(e);
    _importError = `Failed to require('@kingstinct/react-native-healthkit'): ${errMsg}`;
    console.error('[HealthKit Import] ❌ CRITICAL: Import threw an exception!');
    console.error('[HealthKit Import]   Error:', errMsg);
    console.error('[HealthKit Import]   This almost always means the native Nitro module is not linked.');
    console.error('[HealthKit Import]   Solutions:');
    console.error('[HealthKit Import]     1. Ensure newArchEnabled:true in app.json (already set)');
    console.error('[HealthKit Import]     2. Run: npx expo prebuild --clean');
    console.error('[HealthKit Import]     3. Build: eas build --profile development --platform ios');
    console.error('[HealthKit Import]     4. Install the new IPA — Expo Go cannot load Nitro modules');
  }
} else {
  console.log(`[HealthKit Import] Platform is ${Platform.OS} — HealthKit not available`);
}

// ─── Exported diagnostic accessors ───────────────────────────────────────────

/**
 * Returns verbose import diagnostics for UI display.
 * Use in the onboarding screen to show EXACTLY what happened during module load.
 */
export const getHealthKitImportDiagnostics = (): {
  moduleLoaded: boolean;
  importError: string | null;
  importedModuleType: string;
  importedModuleKeys: string[];
  isHealthDataAvailableFn: boolean;
  requestAuthorizationFn: boolean;
  authorizationStatusForFn: boolean;
  getRequestStatusFn: boolean;
  saveQuantitySampleFn: boolean;
  queryStatisticsFn: boolean;
} => {
  const mod = _importedModule as Record<string, unknown> | null;
  return {
    moduleLoaded: _importedModule !== null,
    importError: _importError,
    importedModuleType: typeof _importedModule,
    importedModuleKeys: mod && typeof mod === 'object' ? Object.keys(mod).slice(0, 30) : [],
    isHealthDataAvailableFn: typeof isHealthDataAvailable === 'function',
    requestAuthorizationFn: typeof requestAuthorization === 'function',
    authorizationStatusForFn: typeof authorizationStatusFor === 'function',
    getRequestStatusFn: typeof getRequestStatusForAuthorization === 'function',
    saveQuantitySampleFn: typeof saveQuantitySample === 'function',
    queryStatisticsFn: typeof queryStatisticsForQuantity === 'function',
  };
};

// ─── HK Type Identifiers ─────────────────────────────────────────────────────
const HK_STEP_COUNT = 'HKQuantityTypeIdentifierStepCount';
const HK_DISTANCE_WALKING_RUNNING = 'HKQuantityTypeIdentifierDistanceWalkingRunning';
const HK_ACTIVE_ENERGY_BURNED = 'HKQuantityTypeIdentifierActiveEnergyBurned';
const HK_BODY_MASS = 'HKQuantityTypeIdentifierBodyMass';

// ─── Permission payloads ──────────────────────────────────────────────────────
const READ_TYPES = [HK_STEP_COUNT, HK_DISTANCE_WALKING_RUNNING, HK_ACTIVE_ENERGY_BURNED, HK_BODY_MASS];
// StepCount is intentionally READ-ONLY — never write StepCount.
// Including StepCount in WRITE_TYPES causes authorizationStatusFor(StepCount) to
// return SharingDenied on devices where write was previously denied, which was
// incorrectly being used to gate read access. Read access for StepCount is
// independent of write authorization and does NOT require write permission.
const WRITE_TYPES = [HK_BODY_MASS];
const AUTH_PAYLOAD = { toRead: READ_TYPES, toWrite: WRITE_TYPES };

// ─── AsyncStorage keys ───────────────────────────────────────────────────────
const HEALTH_PERMISSION_REQUESTED_KEY = '@health_permission_requested';
const HEALTH_LINKED_KEY = '@health_linked';

// ─── Types ────────────────────────────────────────────────────────────────────

export type DeviceAvailabilityStatus = 'available' | 'unavailable' | 'unknown';
export type RequestStatus = 'unknown' | 'shouldRequest' | 'unnecessary' | 'unavailable';

export interface HealthKitInitResult {
  granted: boolean;
  errorDetail: string | null;
}

export interface HealthData {
  steps: number;
  distance: number;
  calories: number;
  lastSynced: Date;
}

export interface WeeklyData {
  date: string;
  steps: number;
  distance: number;
  calories: number;
}

export interface HealthMetrics {
  today: HealthData;
  weeklyAverage: { steps: number; distance: number; calories: number };
  weeklyGoal: { steps: number; distance: number; calories: number };
  weeklyHistory: WeeklyData[];
}

export type HealthLinkStatus = 'linked' | 'denied' | 'offline';

const DEFAULT_GOALS = { steps: 10000, distance: 8.0, calories: 2500 };

// ─── AsyncStorage helpers ─────────────────────────────────────────────────────

export const hasHealthPermissionBeenRequested = async (): Promise<boolean> => {
  try {
    const val = await AsyncStorage.getItem(HEALTH_PERMISSION_REQUESTED_KEY);
    return val === 'true';
  } catch { return false; }
};

export const markHealthPermissionRequested = async (): Promise<void> => {
  try { await AsyncStorage.setItem(HEALTH_PERMISSION_REQUESTED_KEY, 'true'); } catch { /* non-fatal */ }
};

export const hasHealthBeenLinked = async (): Promise<boolean> => {
  try {
    const val = await AsyncStorage.getItem(HEALTH_LINKED_KEY);
    return val === 'true';
  } catch { return false; }
};

export const markHealthLinked = async (): Promise<void> => {
  try { await AsyncStorage.setItem(HEALTH_LINKED_KEY, 'true'); } catch { /* non-fatal */ }
};

// ─── Module availability check ───────────────────────────────────────────────

/**
 * Returns true if the @kingstinct/react-native-healthkit Nitro module is
 * loaded and the isHealthDataAvailable function is callable.
 *
 * Returns false when:
 *  - Running in Expo Go (Nitro modules cannot be loaded without a custom build)
 *  - Binary built without @kingstinct linked (needs npx expo prebuild --clean + EAS build)
 *  - newArchEnabled:false with an incompatible build
 *  - Platform is web or Android
 */
export const isNativeHealthModuleAvailable = (): boolean => {
  if (Platform.OS !== 'ios') return false;
  return HKAvailable && typeof isHealthDataAvailable === 'function';
};

// ─── Device availability ─────────────────────────────────────────────────────

export const checkDeviceHealthAvailability = async (): Promise<DeviceAvailabilityStatus> => {
  if (Platform.OS !== 'ios') return 'unavailable';

  if (!isNativeHealthModuleAvailable()) {
    console.log('[HealthKit] checkDeviceHealthAvailability: Nitro module not loaded — returning unknown');
    return 'unknown';
  }

  try {
    // isHealthDataAvailable is synchronous in @kingstinct
    const available = isHealthDataAvailable!();
    const status: DeviceAvailabilityStatus = available ? 'available' : 'unavailable';
    console.log(`[HealthKit] checkDeviceHealthAvailability (sync) → ${status}`);

    // Also try the async version for extra reliability — on some iPadOS versions,
    // the sync call may return false while async returns true due to a race
    // condition in the HealthKit initialization on iPads with M-series chips.
    if (isHealthDataAvailableAsync) {
      try {
        const asyncAvailable = await isHealthDataAvailableAsync();
        console.log(`[HealthKit] checkDeviceHealthAvailability (async) → ${asyncAvailable ? 'available' : 'unavailable'}`);
        // If async reports available but sync didn't, trust async (iPadOS quirk)
        if (asyncAvailable && !available) {
          console.log('[HealthKit] checkDeviceHealthAvailability: async overrides sync (iPadOS M-series race)');
          return 'available';
        }
      } catch (asyncErr) {
        console.warn('[HealthKit] isHealthDataAvailableAsync threw:', asyncErr);
      }
    }

    return status;
  } catch (e) {
    console.warn('[HealthKit] checkDeviceHealthAvailability threw:', e);
    return 'unknown';
  }
};

// ─── Authorization status ─────────────────────────────────────────────────────

/**
 * Returns the current HealthKit authorization status for reading health data.
 *
 * IMPORTANT: We do NOT use authorizationStatusFor(StepCount) to gate read
 * access. Apple's privacy model means authorizationStatusFor reflects WRITE
 * authorization, not read authorization. A result of SharingDenied only means
 * the user denied write access — the app may still read step data just fine.
 *
 * Strategy:
 *  1. Check if the module is available at all (Unavailable if not).
 *  2. Use getRequestStatusForAuthorization to distinguish NotDetermined vs already-resolved.
 *  3. Attempt an actual step query to determine if READ access is working.
 *     - If the query succeeds (even with 0 steps) → SharingAuthorized
 *     - If the query throws → SharingDenied (read genuinely blocked)
 *  4. Fall back to authorizationStatusFor for NotDetermined detection only.
 */
export const getHealthKitAuthorizationStatus = async (): Promise<'NotDetermined' | 'SharingDenied' | 'SharingAuthorized' | 'Unavailable'> => {
  if (Platform.OS !== 'ios') return 'Unavailable';

  if (!isHealthDataAvailable || !queryStatisticsForQuantity) {
    console.warn('[HealthKit] authorizationStatus: module not available');
    return 'Unavailable';
  }

  // Check if the OS has not yet been asked for permission (NotDetermined)
  // Use getRequestStatusForAuthorization — shouldRequest means not-yet-asked
  if (getRequestStatusForAuthorization) {
    try {
      const reqCode = await getRequestStatusForAuthorization(AUTH_PAYLOAD);
      const shouldRequest = reqCode === AuthorizationRequestStatusEnum.shouldRequest || reqCode === 1;
      console.log(`[HealthKit] getRequestStatusForAuthorization → code=${reqCode}, shouldRequest=${shouldRequest}`);
      if (shouldRequest) {
        // OS has not shown the permission dialog yet → NotDetermined
        return 'NotDetermined';
      }
    } catch (e) {
      console.warn('[HealthKit] getRequestStatusForAuthorization threw during status check:', e);
    }
  }

  // Permissions have been resolved by the OS (either granted or denied).
  // Attempt an actual read query to determine if read access is working.
  // Apple does NOT let apps know read authorization status via authorizationStatusFor
  // (it always returns NotDetermined/Unavailable for reads per Apple's privacy model).
  // The only reliable way to detect read access is to attempt the query.
  try {
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const result = await queryStatisticsForQuantity(
      HK_STEP_COUNT,
      ['cumulativeSum'],
      { filter: { date: { startDate: startOfDay, endDate: now } }, unit: 'count' }
    );
    // Query succeeded (even returning 0 steps means read access is granted)
    console.log(`[HealthKit] authorizationStatus: test query succeeded → SharingAuthorized (steps=${result?.sumQuantity?.quantity ?? 0})`);
    return 'SharingAuthorized';
  } catch (queryErr) {
    const errMsg = queryErr instanceof Error ? queryErr.message : String(queryErr);
    console.warn(`[HealthKit] authorizationStatus: test query failed → SharingDenied. Error: ${errMsg}`);
    return 'SharingDenied';
  }
};

// ─── Request status for authorization ────────────────────────────────────────

export const getRequestStatusForAuthorizationFn = async (): Promise<RequestStatus> => {
  if (Platform.OS !== 'ios') return 'unavailable';

  if (!getRequestStatusForAuthorization) {
    console.log('[HealthKit] getRequestStatusForAuthorization not available (module not loaded)');
    return 'unavailable';
  }

  try {
    const code = await getRequestStatusForAuthorization(AUTH_PAYLOAD);
    console.log(`[HealthKit] getRequestStatusForAuthorization → code=${code}`);
    if (code === AuthorizationRequestStatusEnum.shouldRequest || code === 1) return 'shouldRequest';
    if (code === AuthorizationRequestStatusEnum.unnecessary || code === 2) return 'unnecessary';
    return 'unknown';
  } catch (e) {
    console.warn('[HealthKit] getRequestStatusForAuthorization threw:', e);
    return 'unavailable';
  }
};

// Re-export with original name for backwards compat with onboarding screen
export { getRequestStatusForAuthorizationFn as getRequestStatusForAuthorization };

// ─── Main initialization ──────────────────────────────────────────────────────

/**
 * Requests HealthKit authorization using @kingstinct/react-native-healthkit.
 *
 * IMPORTANT DIFFERENCES FROM OLD LIBRARY:
 *  - requestAuthorization() is a plain async function (no callback)
 *  - Returns Promise<boolean> directly (true = granted, false = denied/error)
 *  - Must be called on the MAIN THREAD from a user gesture (iOS requirement)
 *  - The Nitro module handles thread dispatching internally via JSI
 */
export const initializeHealthKitDetailed = async (): Promise<HealthKitInitResult> => {
  if (Platform.OS === 'web') {
    return { granted: false, errorDetail: 'HealthKit not available on web.' };
  }

  // ── VERBOSE MODULE DIAGNOSTICS ────────────────────────────────────────────
  const diag = getHealthKitImportDiagnostics();
  console.log('[HealthKit Init] ═══════════════════════════════════════════');
  console.log('[HealthKit Init] 🔍 DEEP MODULE DIAGNOSTIC REPORT');
  console.log('[HealthKit Init] ─────────────────────────────────────────────');
  console.log(`[HealthKit Init]   Platform:              ${Platform.OS}`);
  console.log(`[HealthKit Init]   Library:               @kingstinct/react-native-healthkit`);
  console.log(`[HealthKit Init]   New Architecture:      ${true} (newArchEnabled in app.json)`);
  console.log(`[HealthKit Init]   Module loaded:         ${diag.moduleLoaded}`);
  console.log(`[HealthKit Init]   Import error:          ${diag.importError ?? 'none'}`);
  console.log(`[HealthKit Init]   Module type:           ${diag.importedModuleType}`);
  console.log(`[HealthKit Init]   Module keys (first 30): ${diag.importedModuleKeys.join(', ')}`);
  console.log(`[HealthKit Init]   isHealthDataAvailable: ${diag.isHealthDataAvailableFn ? '✅ function' : '❌ missing'}`);
  console.log(`[HealthKit Init]   requestAuthorization:  ${diag.requestAuthorizationFn ? '✅ function' : '❌ missing'}`);
  console.log(`[HealthKit Init]   authorizationStatusFor:${diag.authorizationStatusForFn ? '✅ function' : '❌ missing'}`);
  console.log(`[HealthKit Init]   getRequestStatus:      ${diag.getRequestStatusFn ? '✅ function' : '❌ missing'}`);
  console.log(`[HealthKit Init]   saveQuantitySample:    ${diag.saveQuantitySampleFn ? '✅ function' : '❌ missing'}`);
  console.log(`[HealthKit Init]   queryStatistics:       ${diag.queryStatisticsFn ? '✅ function' : '❌ missing'}`);
  console.log('[HealthKit Init] ═══════════════════════════════════════════');

  if (!isNativeHealthModuleAvailable() || !requestAuthorization) {
    const importDiag = diag.importError
      ? `Import error: ${diag.importError}`
      : diag.moduleLoaded
        ? `Module loaded (type: ${diag.importedModuleType}) but requestAuthorization is ${typeof requestAuthorization}. ` +
          `Module keys: [${diag.importedModuleKeys.slice(0, 10).join(', ')}]. ` +
          'This suggests the Nitro bridge initialized partially — the binary may be stale.'
        : 'Module not loaded at all (_importedModule is null). ';

    const detail =
      `@kingstinct/react-native-healthkit Nitro module not available. ${importDiag} ` +
      'DIAGNOSIS: (1) App is running in Expo Go — Nitro modules require a custom EAS build. ' +
      '(2) Binary was built before @kingstinct was added — run npx expo prebuild --clean. ' +
      '(3) react-native-nitro-modules is not linked — ensure it is in package.json dependencies. ' +
      '(4) newArchEnabled:true requires Nitro/JSI; legacy NativeModules (react-native-health) return null. ' +
      'FIX: eas build --profile development --platform ios && install the new .ipa';

    console.error(`[HealthKit Init] ❌ ${detail}`);
    return { granted: false, errorDetail: detail };
  }

  // ── Device availability check ─────────────────────────────────────────────
  // On iPadOS with M-series chips (M1, M2, M3, M4), isHealthDataAvailable()
  // can transiently return false at cold start due to a race condition in the
  // HealthKit daemon initialization. We try sync first, then async, and if both
  // fail we still attempt requestAuthorization as a final heuristic — the OS
  // will simply reject it if the device truly doesn't support HealthKit.
  let deviceAvailable = false;
  try {
    deviceAvailable = isHealthDataAvailable!();
    console.log(`[HealthKit Init] 📱 isHealthDataAvailable() (sync) → ${deviceAvailable}`);
  } catch (syncErr) {
    console.warn('[HealthKit Init] isHealthDataAvailable sync threw:', syncErr);
  }

  // If sync returned false, try async as fallback (more reliable on iPadOS)
  if (!deviceAvailable && isHealthDataAvailableAsync) {
    try {
      deviceAvailable = await isHealthDataAvailableAsync();
      console.log(`[HealthKit Init] 📱 isHealthDataAvailableAsync() → ${deviceAvailable}`);
    } catch (asyncErr) {
      console.warn('[HealthKit Init] isHealthDataAvailableAsync threw:', asyncErr);
    }
  }

  if (!deviceAvailable) {
    // On iPadOS 17+ with Apple Silicon, don't hard-fail. Instead, log the warning
    // and still attempt the authorization — requestAuthorization will fail gracefully
    // if the device truly doesn't support HealthKit, but it will succeed on iPads
    // where HealthKit IS supported but the availability check was transiently false.
    console.warn(
      '[HealthKit Init] ⚠️ isHealthDataAvailable returned false. ' +
      'On iPadOS M-series this may be a transient cold-start race. ' +
      'Proceeding with requestAuthorization attempt anyway.'
    );
  }

  // ── Pre-call authorization status ────────────────────────────────────────
  let preStatus = 'Unknown';
  try {
    preStatus = await getHealthKitAuthorizationStatus();
    console.log(`[HealthKit Init] 📊 PRE-CALL auth status (StepCount): ${preStatus}`);
  } catch (e) {
    console.warn('[HealthKit Init] Pre-call status check failed:', e);
  }

  // ── Request authorization ─────────────────────────────────────────────────
  const invokeTime = Date.now();
  console.log('[HealthKit Init] ⚡ CALLING requestAuthorization() via Nitro bridge...');
  console.log(`[HealthKit Init]   Read types:  ${READ_TYPES.join(', ')}`);
  console.log(`[HealthKit Init]   Write types: ${WRITE_TYPES.join(', ')}`);
  console.log(`[HealthKit Init]   This is async/Promise — no user gesture window restriction with Nitro`);

  try {
    const granted = await requestAuthorization!(AUTH_PAYLOAD as Parameters<typeof requestAuthorization>[0]);
    const elapsed = Date.now() - invokeTime;

    console.log(`[HealthKit Init] ✅ requestAuthorization resolved → granted=${granted} (elapsed: ${elapsed}ms)`);

    // ── Post-call status ──────────────────────────────────────────────────
    let postStatus = 'Unknown';
    try {
      postStatus = await getHealthKitAuthorizationStatus();
      console.log(`[HealthKit Init] 📊 POST-CALL auth status: ${preStatus} → ${postStatus}`);
    } catch (e) {
      console.warn('[HealthKit Init] Post-call status check failed:', e);
    }

    if (!granted) {
      await markHealthPermissionRequested();
      const detail =
        `requestAuthorization returned false. ` +
        `Pre-call status: ${preStatus}, Post-call status: ${postStatus}. ` +
        'The user may have denied access, or a Screen Time restriction blocked the prompt. ' +
        'Check: Settings → Privacy & Security → Health → Stepquest, or Health app → Sharing → Apps.';
      console.warn(`[HealthKit Init] ⚠️ ${detail}`);
      return { granted: false, errorDetail: detail };
    }

    // NOTE: We do NOT check authorizationStatusFor(StepCount) for SharingDenied here.
    // SharingDenied from authorizationStatusFor only reflects WRITE authorization status.
    // Since StepCount is now read-only (not in WRITE_TYPES), SharingDenied is expected
    // on devices that previously denied write access and does NOT affect read access.
    // The actual data accessibility is determined by attempting a query (see getHealthKitAuthorizationStatus).

    if (postStatus === 'NotDetermined' && elapsed < 500) {
      console.warn('[HealthKit Init] ⚠️ Status still NotDetermined after fast resolution — prompt may have been suppressed');
      // Don't fail here — the OS may have granted it anyway, just not reflected yet
    }

    await markHealthPermissionRequested();
    await markHealthLinked();
    return { granted: true, errorDetail: null };

  } catch (e) {
    const elapsed = Date.now() - invokeTime;
    const errMsg = e instanceof Error ? e.message : JSON.stringify(e);
    console.error(`[HealthKit Init] ❌ requestAuthorization threw after ${elapsed}ms: ${errMsg}`);

    const errLower = errMsg.toLowerCase();
    let detail = `requestAuthorization threw an exception: "${errMsg}". `;

    if (errLower.includes('null') || errLower.includes('undefined') || errLower.includes('not a function')) {
      detail += 'The Nitro bridge returned null/undefined. This confirms the native module is not properly linked. ' +
        'The binary must be rebuilt: npx expo prebuild --clean && eas build --profile development --platform ios. ';
    }
    if (errLower.includes('healthkit not available') || errLower.includes('not available')) {
      detail += 'HealthKit is not available on this device. ';
    }
    if (errLower.includes('authorization') && errLower.includes('denied')) {
      detail += 'User previously denied access. Re-enable in Health app → Data Access & Devices → Stepquest. ';
    }

    await markHealthPermissionRequested();
    return { granted: false, errorDetail: detail.trim() };
  }
};

export const initializeHealthKit = async (): Promise<boolean> => {
  const result = await initializeHealthKitDetailed();
  return result.granted;
};

export const requestHealthAuthorization = (): Promise<boolean> => initializeHealthKit();

// ─── Calibration ping ─────────────────────────────────────────────────────────

/**
 * Write a minimal BodyMass sample to force the app to appear in
 * Health → Data Access & Devices. Uses @kingstinct saveQuantitySample.
 *
 * NOTE: We no longer write StepCount — it was removed from WRITE_TYPES because
 * the app only needs to READ step data, not write it. Writing BodyMass is
 * sufficient to register the app in Health → Data Access & Devices.
 */
export const writeCalibrationPing = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;
  if (!saveQuantitySample) {
    console.warn('[HealthKit Ping] saveQuantitySample not available');
    return false;
  }

  const now = new Date();

  try {
    console.log('[HealthKit Ping] 📡 Writing calibration ping via saveQuantitySample(BodyMass, kg, 70)...');
    // Use a short timeout to prevent this from blocking on iPadOS where
    // HealthKit write authorization may silently hang or take longer to resolve.
    // The ping is non-essential — it just registers the app in Health → Apps.
    const pingPromise = saveQuantitySample(HK_BODY_MASS, 'kg', 70, now, now);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Calibration ping timed out after 5s')), 5000)
    );
    await Promise.race([pingPromise, timeoutPromise]);
    console.log('[HealthKit Ping] ✅ Calibration ping succeeded. App registered in Health → Apps.');
    return true;
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : JSON.stringify(e);
    console.warn(`[HealthKit Ping] ⚠️ saveQuantitySample(BodyMass) failed: ${errMsg}`);
    // Non-fatal — the app may still appear in Health via read-only access.
    // On iPadOS, write authorization for BodyMass may not be granted even when
    // read authorization succeeds. This is expected behavior and should not
    // block the onboarding flow or show an error to the user.
    return false;
  }
};

// ─── Data reading ─────────────────────────────────────────────────────────────

const queryStepCount = async (startDate: Date, endDate: Date): Promise<number> => {
  if (!queryStatisticsForQuantity) return 0;
  try {
    const result = await queryStatisticsForQuantity(
      HK_STEP_COUNT,
      ['cumulativeSum'],
      { filter: { date: { startDate: startDate, endDate: endDate } }, unit: 'count' }
    );
    return Math.round(result?.sumQuantity?.quantity ?? 0);
  } catch (e) {
    console.warn('[HealthKit] queryStepCount failed:', e instanceof Error ? e.message : e);
    return 0;
  }
};

const queryDistance = async (startDate: Date, endDate: Date): Promise<number> => {
  if (!queryStatisticsForQuantity) return 0;
  try {
    const result = await queryStatisticsForQuantity(
      HK_DISTANCE_WALKING_RUNNING,
      ['cumulativeSum'],
      { filter: { date: { startDate: startDate, endDate: endDate } }, unit: 'm' }
    );
    // Convert meters to km
    return (result?.sumQuantity?.quantity ?? 0) / 1000;
  } catch (e) {
    console.warn('[HealthKit] queryDistance failed:', e instanceof Error ? e.message : e);
    return 0;
  }
};

const queryCalories = async (startDate: Date, endDate: Date): Promise<number> => {
  if (!queryStatisticsForQuantity) return 0;
  try {
    const result = await queryStatisticsForQuantity(
      HK_ACTIVE_ENERGY_BURNED,
      ['cumulativeSum'],
      { filter: { date: { startDate: startDate, endDate: endDate } }, unit: 'kcal' }
    );
    return Math.round(result?.sumQuantity?.quantity ?? 0);
  } catch (e) {
    console.warn('[HealthKit] queryCalories failed:', e instanceof Error ? e.message : e);
    return 0;
  }
};

export const getTodayHealthData = async (): Promise<HealthData> => {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  if (Platform.OS === 'web' || !queryStatisticsForQuantity) {
    return { steps: 0, distance: 0, calories: 0, lastSynced: now };
  }

  try {
    const [steps, distance, calories] = await Promise.all([
      queryStepCount(startOfDay, now),
      queryDistance(startOfDay, now),
      queryCalories(startOfDay, now),
    ]);
    return { steps, distance, calories, lastSynced: now };
  } catch (e) {
    console.error('[HealthKit] getTodayHealthData failed:', e);
    return { steps: 0, distance: 0, calories: 0, lastSynced: now };
  }
};

export const getWeeklyHealthData = async (): Promise<WeeklyData[]> => {
  if (Platform.OS === 'web' || !queryStatisticsForQuantity) return [];

  const weeklyData: WeeklyData[] = [];
  const today = new Date();

  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    date.setHours(0, 0, 0, 0);
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    try {
      const [steps, distance, calories] = await Promise.all([
        queryStepCount(date, endDate),
        queryDistance(date, endDate),
        queryCalories(date, endDate),
      ]);
      weeklyData.push({ date: date.toISOString(), steps, distance, calories });
    } catch (e) {
      weeklyData.push({ date: date.toISOString(), steps: 0, distance: 0, calories: 0 });
    }
  }

  return weeklyData;
};

export const getHealthMetrics = async (): Promise<HealthMetrics> => {
  const [todayData, weeklyHistory] = await Promise.all([
    getTodayHealthData(),
    getWeeklyHealthData(),
  ]);

  const weeklyAverage = { steps: 0, distance: 0, calories: 0 };
  if (weeklyHistory.length > 0) {
    weeklyAverage.steps = Math.round(weeklyHistory.reduce((s, d) => s + d.steps, 0) / weeklyHistory.length);
    weeklyAverage.distance = weeklyHistory.reduce((s, d) => s + d.distance, 0) / weeklyHistory.length;
    weeklyAverage.calories = Math.round(weeklyHistory.reduce((s, d) => s + d.calories, 0) / weeklyHistory.length);
  }

  return { today: todayData, weeklyAverage, weeklyGoal: DEFAULT_GOALS, weeklyHistory };
};

// ─── Permission checks ────────────────────────────────────────────────────────

export const checkHealthPermissions = async (): Promise<boolean> => {
  if (Platform.OS === 'web') return false;

  if (!isNativeHealthModuleAvailable()) {
    console.warn('[HealthKit] checkHealthPermissions: Nitro module not available');
    return false;
  }

  const alreadyRequested = await hasHealthPermissionBeenRequested();
  if (!alreadyRequested) {
    console.log('[HealthKit] Permission flow not yet triggered — returning false');
    return false;
  }

  // Use query-based status: SharingAuthorized means query succeeded,
  // SharingDenied means query threw, NotDetermined means OS not yet asked.
  //
  // iPadOS FIX: On iPad Air M3 and other M-series iPads, the HealthKit store
  // can take up to 2-3 seconds after authorization to accept queries. During
  // this propagation window, queryStatisticsForQuantity throws transiently.
  // We must NOT interpret a transient throw as "SharingDenied" — instead,
  // fall back to the linked flag from AsyncStorage which was set during the
  // successful authorization flow.
  try {
    const status = await getHealthKitAuthorizationStatus();
    if (status === 'SharingAuthorized') return true;
    if (status === 'SharingDenied') {
      // Before reporting denied, check if we recently linked successfully.
      // On iPadOS, the query can fail transiently right after authorization.
      const linkedFlag = await hasHealthBeenLinked();
      if (linkedFlag) {
        console.log('[HealthKit] checkHealthPermissions: query failed but linked flag is true (iPadOS propagation delay) — reporting true');
        return true;
      }
      return false;
    }
    // NotDetermined — use linked flag as tiebreaker
    const linkedFlag = await hasHealthBeenLinked();
    return linkedFlag;
  } catch (e) {
    // If the query itself throws (not just returns denied), trust the linked flag
    const linkedFlag = await hasHealthBeenLinked();
    return linkedFlag;
  }
};

export const getHealthLinkStatus = async (): Promise<HealthLinkStatus> => {
  if (Platform.OS !== 'ios') return 'offline';
  if (!isNativeHealthModuleAvailable()) return 'offline';

  // Query-based status check: SharingAuthorized = read works, SharingDenied = read blocked
  try {
    const status = await getHealthKitAuthorizationStatus();
    if (status === 'SharingAuthorized') return 'linked';
    if (status === 'SharingDenied') return 'denied';
    // NotDetermined — permissions not yet requested
    const linkedFlag = await hasHealthBeenLinked();
    return linkedFlag ? 'linked' : 'offline';
  } catch {
    const linkedFlag = await hasHealthBeenLinked();
    return linkedFlag ? 'linked' : 'offline';
  }
};
