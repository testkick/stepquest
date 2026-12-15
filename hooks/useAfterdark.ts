/**
 * useAfterdark – Time-of-day theme system for Stepquest
 *
 * Automatically switches between 'Daylight' and 'Afterdark' modes based
 * on the current time of day, with an optional manual override.
 *
 * - Daylight (06:00 – 19:59): Clean, high-visibility light theme
 * - Afterdark (20:00 – 05:59): Tactical gold & dark glassmorphism
 *
 * Re-checks every 60 seconds so the transition happens smoothly in the
 * background without the user needing to restart the app.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Appearance } from 'react-native';

// ============================================================================
// TYPES
// ============================================================================

export type ThemeMode = 'daylight' | 'afterdark';
export type ThemeOverride = 'auto' | 'daylight' | 'afterdark';

export interface AfterdarkState {
  /** Current resolved theme mode */
  mode: ThemeMode;
  /** Whether afterdark is active */
  isAfterdark: boolean;
  /** Whether daylight is active */
  isDaylight: boolean;
  /** Current override setting */
  override: ThemeOverride;
  /** Set manual override ('auto' returns to time-based) */
  setOverride: (override: ThemeOverride) => void;
  /** Toggle between daylight and afterdark manually */
  toggle: () => void;
}

// ============================================================================
// TIME BOUNDARIES
// ============================================================================

/** Hour when daylight begins (inclusive) */
const DAYLIGHT_START_HOUR = 6;  // 06:00

/** Hour when afterdark begins (inclusive) */
const AFTERDARK_START_HOUR = 20; // 20:00

/** How often to re-check time (ms) */
const CHECK_INTERVAL_MS = 60_000; // 1 minute

// ============================================================================
// HELPERS
// ============================================================================

/** Determine the theme mode from the current time */
function getTimeBasedMode(): ThemeMode {
  const hour = new Date().getHours();
  if (hour >= DAYLIGHT_START_HOUR && hour < AFTERDARK_START_HOUR) {
    return 'daylight';
  }
  return 'afterdark';
}

// ============================================================================
// HOOK
// ============================================================================

export function useAfterdark(): AfterdarkState {
  const [override, setOverride] = useState<ThemeOverride>('auto');
  const [timeMode, setTimeMode] = useState<ThemeMode>(getTimeBasedMode);

  // Re-check time periodically
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeMode(getTimeBasedMode());
    }, CHECK_INTERVAL_MS);

    return () => clearInterval(interval);
  }, []);

  // Also re-check when the app comes to the foreground
  useEffect(() => {
    const subscription = Appearance.addChangeListener(() => {
      setTimeMode(getTimeBasedMode());
    });
    return () => subscription.remove();
  }, []);

  // Resolve the active mode
  const mode: ThemeMode = override === 'auto' ? timeMode : override;

  const toggle = useCallback(() => {
    setOverride(prev => {
      if (prev === 'auto') {
        // First toggle: switch to opposite of current time-based mode
        return getTimeBasedMode() === 'daylight' ? 'afterdark' : 'daylight';
      }
      // Subsequent toggles: flip between modes
      return prev === 'daylight' ? 'afterdark' : 'daylight';
    });
  }, []);

  return useMemo(() => ({
    mode,
    isAfterdark: mode === 'afterdark',
    isDaylight: mode === 'daylight',
    override,
    setOverride,
    toggle,
  }), [mode, override, toggle]);
}
