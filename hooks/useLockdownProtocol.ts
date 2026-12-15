/**
 * ============================================================================
 * 🔒 TOTAL LOCKDOWN PROTOCOL — "Quiet Bridge" Swipe Crash Prevention
 * ============================================================================
 *
 * A centralized state machine that coordinates ALL subsystems during carousel
 * swipe gestures. When the user begins swiping through mission cards, this
 * hook activates a global lockdown that:
 *
 *   1. HALTS map coordinate updates and camera transitions ("Quiet Bridge")
 *   2. DEGRADES MissionCard to "Low-Power Mode" (simplified visuals)
 *   3. HIDES tactical markers with a fade-out
 *   4. SUPPRESSES route polyline updates
 *   5. DEBOUNCES mission index changes (300ms) so rapid swipes never
 *      trigger intermediate path computations
 *
 * After the swipe settles and a 150ms dwell period passes, all subsystems
 * are gracefully restored with staggered fade-in animations.
 *
 * ARCHITECTURE:
 *   onScrollBeginDrag  →  lockdown ACTIVE   →  bridge goes quiet
 *   onMomentumScrollEnd → 150ms dwell timer →  lockdown RELEASED
 *   lockdown released  →  staggered restore →  markers fade in, camera moves
 *
 * This eliminates the root cause of carousel swipe crashes: concurrent
 * native bridge updates (MapView.animateToRegion, Polyline coordinate
 * arrays, Marker mount/unmount) fighting for JS thread time during the
 * scroll gesture's 16ms frame budget.
 */

import { useRef, useState, useCallback, useEffect } from 'react';

// ============================================================================
// TYPES
// ============================================================================

export interface LockdownState {
  /** TRUE while the user is actively swiping or the settle timer is running */
  isLockdownActive: boolean;
  /** TRUE during the visual throttle window — MissionCard should render in Low-Power Mode */
  isLowPowerMode: boolean;
  /** TRUE when markers should be hidden (during swipe + brief settle window) */
  areMarkersHidden: boolean;
  /** TRUE when map camera transitions should be suppressed */
  isCameraFrozen: boolean;
  /** TRUE when route polyline updates should be suppressed */
  isRouteFrozen: boolean;
  /** The debounced mission index — only updates after rapid swipes settle */
  settledMissionIndex: number | null;
}

export interface LockdownActions {
  /** Call when carousel scroll begins (onScrollBeginDrag) */
  onSwipeBegin: () => void;
  /** Call when carousel momentum ends (onMomentumScrollEnd) */
  onSwipeSettle: (finalIndex: number) => void;
  /** Force-release lockdown (e.g., carousel dismiss) */
  forceRelease: () => void;
  /** Report a candidate mission index during rapid swiping — debounced */
  reportCandidateIndex: (index: number) => void;
}

// ============================================================================
// TIMING CONSTANTS
// ============================================================================

/** Ms after momentum-end before lockdown releases (allows native bridge to settle) */
const SETTLE_DWELL_MS = 150;

/** Ms after lockdown release before markers begin fading in */
const MARKER_RESTORE_DELAY_MS = 80;

/** Ms after lockdown release before Low-Power Mode is deactivated (visual upgrade) */
const VISUAL_UPGRADE_DELAY_MS = 150;

/** Ms to debounce rapid mission index changes — intermediate indices are dropped */
const INDEX_DEBOUNCE_MS = 300;

/** Safety timeout: forcibly release lockdown after this many ms */
const SAFETY_TIMEOUT_MS = 5000;

// ============================================================================
// HOOK
// ============================================================================

export function useLockdownProtocol(): [LockdownState, LockdownActions] {
  // ─── Core lockdown flag ──────────────────────────────────────────────
  const [isLockdownActive, setIsLockdownActive] = useState(false);
  const [isLowPowerMode, setIsLowPowerMode] = useState(false);
  const [areMarkersHidden, setAreMarkersHidden] = useState(false);
  const [isCameraFrozen, setIsCameraFrozen] = useState(false);
  const [isRouteFrozen, setIsRouteFrozen] = useState(false);
  const [settledMissionIndex, setSettledMissionIndex] = useState<number | null>(null);

  // ─── Timer refs ──────────────────────────────────────────────────────
  const settleDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markerRestoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visualUpgradeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const indexDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  // ─── Track active state in ref for non-reactive reads ────────────────
  const isLockdownActiveRef = useRef(false);
  isLockdownActiveRef.current = isLockdownActive;

  // ─── Cleanup all pending timers ──────────────────────────────────────
  const cancelAllTimers = useCallback(() => {
    if (settleDwellTimerRef.current) { clearTimeout(settleDwellTimerRef.current); settleDwellTimerRef.current = null; }
    if (markerRestoreTimerRef.current) { clearTimeout(markerRestoreTimerRef.current); markerRestoreTimerRef.current = null; }
    if (visualUpgradeTimerRef.current) { clearTimeout(visualUpgradeTimerRef.current); visualUpgradeTimerRef.current = null; }
    if (indexDebounceTimerRef.current) { clearTimeout(indexDebounceTimerRef.current); indexDebounceTimerRef.current = null; }
    if (safetyTimerRef.current) { clearTimeout(safetyTimerRef.current); safetyTimerRef.current = null; }
  }, []);

  // ─── Staggered restore after lockdown release ────────────────────────
  const performStaggeredRestore = useCallback(() => {
    if (!isMountedRef.current) return;

    // Phase 1: Immediately unfreeze route + camera
    setIsRouteFrozen(false);
    setIsCameraFrozen(false);
    setIsLockdownActive(false);
    isLockdownActiveRef.current = false;

    // Phase 2: Restore markers with a brief delay (allows map to settle)
    markerRestoreTimerRef.current = setTimeout(() => {
      markerRestoreTimerRef.current = null;
      if (!isMountedRef.current) return;
      setAreMarkersHidden(false);
    }, MARKER_RESTORE_DELAY_MS);

    // Phase 3: Upgrade visuals (exit Low-Power Mode) after markers are in
    visualUpgradeTimerRef.current = setTimeout(() => {
      visualUpgradeTimerRef.current = null;
      if (!isMountedRef.current) return;
      setIsLowPowerMode(false);
    }, VISUAL_UPGRADE_DELAY_MS);
  }, []);

  // ═══════════════════════════════════════════════════════════════════════
  // ACTION: onSwipeBegin — Activate lockdown immediately
  // ═══════════════════════════════════════════════════════════════════════
  const onSwipeBegin = useCallback(() => {
    if (!isMountedRef.current) return;

    // Cancel any pending restore from a previous swipe
    cancelAllTimers();

    // Engage all lockdown flags synchronously
    setIsLockdownActive(true);
    isLockdownActiveRef.current = true;
    setIsLowPowerMode(true);
    setAreMarkersHidden(true);
    setIsCameraFrozen(true);
    setIsRouteFrozen(true);

    // Safety timeout — prevents permanent lockdown if carousel crashes
    safetyTimerRef.current = setTimeout(() => {
      safetyTimerRef.current = null;
      if (!isMountedRef.current) return;
      if (__DEV__) console.warn('⚠️ LOCKDOWN SAFETY: Lock held >' + SAFETY_TIMEOUT_MS + 'ms, force releasing');
      performStaggeredRestore();
    }, SAFETY_TIMEOUT_MS);
  }, [cancelAllTimers, performStaggeredRestore]);

  // ═══════════════════════════════════════════════════════════════════════
  // ACTION: onSwipeSettle — Begin the dwell timer, then release lockdown
  // ═══════════════════════════════════════════════════════════════════════
  const onSwipeSettle = useCallback((finalIndex: number) => {
    if (!isMountedRef.current) return;

    // Cancel stale timers from rapid swipes
    if (settleDwellTimerRef.current) { clearTimeout(settleDwellTimerRef.current); settleDwellTimerRef.current = null; }
    if (indexDebounceTimerRef.current) { clearTimeout(indexDebounceTimerRef.current); indexDebounceTimerRef.current = null; }

    // Commit the settled index
    setSettledMissionIndex(finalIndex);

    // Start dwell timer — lockdown persists for a brief window after swipe ends
    settleDwellTimerRef.current = setTimeout(() => {
      settleDwellTimerRef.current = null;
      if (!isMountedRef.current) return;

      // Cancel safety timer since we're releasing normally
      if (safetyTimerRef.current) { clearTimeout(safetyTimerRef.current); safetyTimerRef.current = null; }

      performStaggeredRestore();
    }, SETTLE_DWELL_MS);
  }, [performStaggeredRestore]);

  // ═══════════════════════════════════════════════════════════════════════
  // ACTION: reportCandidateIndex — Debounced index from rapid swiping
  // ═══════════════════════════════════════════════════════════════════════
  const reportCandidateIndex = useCallback((index: number) => {
    if (indexDebounceTimerRef.current) { clearTimeout(indexDebounceTimerRef.current); indexDebounceTimerRef.current = null; }

    indexDebounceTimerRef.current = setTimeout(() => {
      indexDebounceTimerRef.current = null;
      if (!isMountedRef.current) return;
      setSettledMissionIndex(index);
    }, INDEX_DEBOUNCE_MS);
  }, []);

  // ═══════════════════════════════════════════════════════════════════════
  // ACTION: forceRelease — Emergency release (carousel dismiss, unmount)
  // ═══════════════════════════════════════════════════════════════════════
  const forceRelease = useCallback(() => {
    cancelAllTimers();
    setIsLockdownActive(false);
    isLockdownActiveRef.current = false;
    setIsLowPowerMode(false);
    setAreMarkersHidden(false);
    setIsCameraFrozen(false);
    setIsRouteFrozen(false);
    setSettledMissionIndex(null);
  }, [cancelAllTimers]);

  // ─── Cleanup on unmount ──────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelAllTimers();
    };
  }, [cancelAllTimers]);

  // ─── Return state + actions ──────────────────────────────────────────
  const state: LockdownState = {
    isLockdownActive,
    isLowPowerMode,
    areMarkersHidden,
    isCameraFrozen,
    isRouteFrozen,
    settledMissionIndex,
  };

  const actions: LockdownActions = {
    onSwipeBegin,
    onSwipeSettle,
    forceRelease,
    reportCandidateIndex,
  };

  return [state, actions];
}
