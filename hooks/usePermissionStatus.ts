/**
 * usePermissionStatus — Global Permission State Hook
 *
 * Real-time monitoring of all permission statuses across the app.
 * Used by VitalsHUD and status indicators to update immediately when
 * permissions are revoked or granted.
 *
 * Monitors:
 *  - Location (foreground)
 *  - Health / HealthKit (Steps + Distance)
 *  - Motion & Fitness (Pedometer)
 *  - Tracking (ATT) — iOS only
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as Location from 'expo-location';

// ─── Optional native modules ─────────────────────────────────────────────────
let checkHealthPermissions: (() => Promise<boolean>) | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const hs = require('@/services/healthService');
  checkHealthPermissions = hs.checkHealthPermissions;
} catch { /* not available on web */ }

let Pedometer: { getPermissionsAsync: () => Promise<{ granted: boolean }> } | null = null;
if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Sensors = require('expo-sensors');
    Pedometer = Sensors.Pedometer;
  } catch { /* not available */ }
}

let getTrackingPermissionsAsync: (() => Promise<{ status: string }>) | null = null;
if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ATT = require('expo-tracking-transparency');
    getTrackingPermissionsAsync = ATT.getTrackingPermissionsAsync;
  } catch { /* not available in simulator */ }
}

// ─── Types ───────────────────────────────────────────────────────────────────
export interface PermissionStatusState {
  location: boolean;
  health: boolean;
  motion: boolean;
  tracking: boolean | null; // null = not applicable (Android/web)
  isChecking: boolean;
  /** True if ALL relevant permissions (location + health) are granted */
  allGranted: boolean;
  /** True if any previously-granted permission has been revoked */
  hasRevoked: boolean;
  /**
   * True until the very first permission check has completed.
   * Consumers should treat the state as "unknown / not yet interacted"
   * while this is true rather than showing "revoked" or "missing" UI.
   */
  isPending: boolean;
}

const POLL_INTERVAL_MS = 8000; // Check every 8 seconds when app is active

// ─── Singleton shared state ──────────────────────────────────────────────────
// Allows multiple hook instances to share one polling loop
let listeners: Array<(state: PermissionStatusState) => void> = [];
let currentState: PermissionStatusState = {
  location: false,
  health: false,
  motion: false,
  tracking: null,
  isChecking: true,
  allGranted: false,
  hasRevoked: false,
  // isPending stays true until the first real check completes so that
  // consumers never flash a "revoked" / "missing" state at startup.
  isPending: true,
};
let lastKnownGrantedState: { location: boolean; health: boolean; motion: boolean } | null = null;
let pollIntervalId: ReturnType<typeof setInterval> | null = null;
let isPolling = false;

async function fetchPermissions(): Promise<PermissionStatusState> {
  try {
    // Location — treat 'granted', 'whenInUse', and 'always' as authorized.
    // On some expo-location builds the raw iOS strings 'whenInUse' / 'always'
    // can surface instead of the normalised 'granted' string.
    const locResult = await Location.getForegroundPermissionsAsync();
    const locStatus = locResult.status as string;
    const location =
      locStatus === 'granted' ||
      locStatus === 'whenInUse' ||
      locStatus === 'always';

    // Health
    let health = false;
    if (checkHealthPermissions) {
      try { health = await checkHealthPermissions(); } catch { health = false; }
    }

    // Motion — On iPads without motion/fitness hardware, Pedometer may be null
    // or getPermissions may throw. Treat as granted (not-applicable) so the app
    // doesn't perpetually redirect to onboarding for a non-existent sensor.
    let motion = false;
    if (Pedometer) {
      try {
        const res = await Pedometer.getPermissionsAsync();
        motion = res.granted;
      } catch {
        // Sensor unavailable (common on iPad) — treat as not-applicable
        motion = true;
      }
    } else {
      // Pedometer module not available (web or hardware missing) — treat as granted
      motion = true;
    }

    // Tracking (ATT) — iOS only
    let tracking: boolean | null = null;
    if (Platform.OS === 'ios' && getTrackingPermissionsAsync) {
      try {
        const res = await getTrackingPermissionsAsync();
        tracking = res.status === 'authorized';
      } catch { tracking = false; }
    }

    const allGranted = location && health;

    // Detect revocation: if something was previously granted and is now denied
    let hasRevoked = false;
    if (lastKnownGrantedState) {
      if (lastKnownGrantedState.location && !location) hasRevoked = true;
      if (lastKnownGrantedState.health && !health) hasRevoked = true;
      if (lastKnownGrantedState.motion && !motion) hasRevoked = true;
    }

    // Update last known granted state
    lastKnownGrantedState = {
      location: location || (lastKnownGrantedState?.location ?? false),
      health: health || (lastKnownGrantedState?.health ?? false),
      motion: motion || (lastKnownGrantedState?.motion ?? false),
    };

    return { location, health, motion, tracking, isChecking: false, allGranted, hasRevoked, isPending: false };
  } catch {
    return { ...currentState, isChecking: false, isPending: false };
  }
}

function notifyListeners(state: PermissionStatusState) {
  currentState = state;
  listeners.forEach(fn => fn(state));
}

async function runCheck() {
  if (isPolling) return;
  isPolling = true;
  try {
    const state = await fetchPermissions();
    notifyListeners(state);
  } finally {
    isPolling = false;
  }
}

/**
 * Forced recheck that bypasses the isPolling guard.
 * Use this after triggering a permission request to ensure the singleton
 * state is updated before navigating away (avoiding stale health=false state
 * at downstream screens like ledger-authorization).
 */
async function forceRunCheck(): Promise<void> {
  // If a poll is in progress, wait briefly for it to complete before forcing
  if (isPolling) {
    await new Promise<void>(resolve => setTimeout(resolve, 300));
  }
  isPolling = true;
  try {
    const state = await fetchPermissions();
    notifyListeners(state);
  } finally {
    isPolling = false;
  }
}

function startPolling() {
  if (pollIntervalId) return;
  runCheck();
  pollIntervalId = setInterval(runCheck, POLL_INTERVAL_MS);
}

function stopPolling() {
  if (pollIntervalId) {
    clearInterval(pollIntervalId);
    pollIntervalId = null;
  }
}

/**
 * Exported for use outside of React components.
 * Awaiting this guarantees the singleton state is updated before any navigation.
 */
export const forcePermissionRecheck = (): Promise<void> => forceRunCheck();

// ─── Hook ────────────────────────────────────────────────────────────────────
export function usePermissionStatus(): PermissionStatusState & { recheck: () => void } {
  const [state, setState] = useState<PermissionStatusState>(currentState);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const recheck = useCallback(() => {
    forceRunCheck();
  }, []);

  useEffect(() => {
    // Subscribe to shared state
    const listener = (newState: PermissionStatusState) => setState(newState);
    listeners.push(listener);

    // Start polling if not running
    startPolling();

    // Listen for app foregrounding — recheck immediately
    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        runCheck();
      }
      appStateRef.current = nextState;
    });

    return () => {
      listeners = listeners.filter(fn => fn !== listener);
      appStateSub.remove();
      // Stop polling when no more listeners
      if (listeners.length === 0) {
        stopPolling();
      }
    };
  }, []);

  return { ...state, recheck };
}
