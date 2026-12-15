/**
 * ============================================================================
 * ◈ NARRATIVE ENCOUNTERS HOOK — Phase 5: Location-Based Atmospheric Events
 * ============================================================================
 *
 * Monitors the operative's GPS position and triggers narrative encounters
 * based on regional movement, distance walked, and temporal windows.
 *
 * Architecture mirrors useRelicDiscovery:
 *  - Periodic scan (every 15 seconds)
 *  - Queue-based presentation (one at a time)
 *  - Only active in real GPS mode (not virtual expedition)
 *  - Respects cooldowns and session limits
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  checkEncounterTrigger,
  generateEncounter,
  initializeEncounterState,
  persistVisitedSectors,
  NarrativeEncounter,
} from '@/services/narrativeEncounterService';
import { virtualExpeditionStore } from '@/services/virtualExpeditionStore';

// ============================================================================
// CONSTANTS
// ============================================================================

/** How often to check for encounter triggers (ms) */
const SCAN_INTERVAL_MS = 15_000;

/** Minimum location change to trigger a rescan (degrees ~11m) */
const MIN_MOVEMENT_DEG = 0.0001;

// ============================================================================
// HOOK INTERFACE
// ============================================================================

export interface UseNarrativeEncountersResult {
  /** Currently pending encounter for display (show modal) */
  pendingEncounter: NarrativeEncounter | null;
  /** Dismiss the current encounter (called after modal animation) */
  dismissEncounter: () => void;
  /** Total encounters triggered this session */
  sessionCount: number;
  /** Whether the encounter system is actively scanning */
  isScanning: boolean;
}

// ============================================================================
// HOOK IMPLEMENTATION
// ============================================================================

export function useNarrativeEncounters(
  userLat: number | null,
  userLon: number | null,
): UseNarrativeEncountersResult {
  const [pendingEncounter, setPendingEncounter] = useState<NarrativeEncounter | null>(null);
  const [sessionCount, setSessionCount] = useState(0);
  const [isScanning, setIsScanning] = useState(false);

  // Queue for sequential encounter presentation
  const encounterQueue = useRef<NarrativeEncounter[]>([]);
  const isShowingModal = useRef(false);
  const isGenerating = useRef(false);
  const scanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastScannedLocation = useRef<{ lat: number; lon: number } | null>(null);
  const initialized = useRef(false);

  // ── Initialize encounter state from storage ──────────────────────────────
  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      initializeEncounterState().catch(() => {});
    }
  }, []);

  // ── Present next queued encounter ────────────────────────────────────────
  const presentNextEncounter = useCallback(() => {
    if (isShowingModal.current || encounterQueue.current.length === 0) return;
    const next = encounterQueue.current.shift()!;
    isShowingModal.current = true;
    setPendingEncounter(next);
  }, []);

  // ── Dismiss handler ──────────────────────────────────────────────────────
  const dismissEncounter = useCallback(() => {
    isShowingModal.current = false;
    setPendingEncounter(null);
    // Present next in queue after delay
    setTimeout(presentNextEncounter, 800);
  }, [presentNextEncounter]);

  // ── Core scan logic ──────────────────────────────────────────────────────
  const runScan = useCallback(async (lat: number, lon: number) => {
    // Skip in virtual expedition mode
    if (virtualExpeditionStore.isActive) return;

    // Skip if already generating
    if (isGenerating.current) return;

    // Skip if location hasn't changed meaningfully
    if (lastScannedLocation.current) {
      const dLat = Math.abs(lat - lastScannedLocation.current.lat);
      const dLon = Math.abs(lon - lastScannedLocation.current.lon);
      if (dLat < MIN_MOVEMENT_DEG && dLon < MIN_MOVEMENT_DEG) return;
    }

    lastScannedLocation.current = { lat, lon };

    // Check triggers
    const triggerType = checkEncounterTrigger(lat, lon);
    if (!triggerType) return;

    // Generate encounter
    isGenerating.current = true;
    setIsScanning(true);

    try {
      const encounter = await generateEncounter(triggerType, lat, lon);

      // Enqueue
      encounterQueue.current.push(encounter);
      setSessionCount(prev => prev + 1);

      // Present if not already showing one
      if (!isShowingModal.current) {
        presentNextEncounter();
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('◈ [NarrativeEncounters] Generation failed:', err);
      }
    } finally {
      isGenerating.current = false;
      setIsScanning(false);
    }
  }, [presentNextEncounter]);

  // ── Periodic scanning ────────────────────────────────────────────────────
  useEffect(() => {
    if (userLat === null || userLon === null) return;

    // Initial scan
    runScan(userLat, userLon);

    // Periodic scans
    scanIntervalRef.current = setInterval(() => {
      if (userLat !== null && userLon !== null) {
        runScan(userLat, userLon);
      }
    }, SCAN_INTERVAL_MS);

    return () => {
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLat, userLon]);

  // ── Persist visited sectors on unmount ────────────────────────────────────
  useEffect(() => {
    return () => {
      persistVisitedSectors().catch(() => {});
    };
  }, []);

  return {
    pendingEncounter,
    dismissEncounter,
    sessionCount,
    isScanning,
  };
}
