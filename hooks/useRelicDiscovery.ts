/**
 * ============================================================================
 * 🏺 RELIC DISCOVERY HOOK
 * ============================================================================
 *
 * Polls the user's GPS location (real location only — no simulation mode)
 * and triggers discovery events when a relic is within range.
 *
 * Key behaviours:
 * - Only activates when NOT in Virtual Expedition (simulation) mode
 * - Scans every 30 seconds to preserve battery
 * - Queues multiple discoveries and presents them one at a time
 * - Tracks discovered relic IDs in a fast in-memory Set
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  GLOBAL_RELICS,
  DiscoveredRelic,
  Relic,
  getDiscoveredRelics,
  saveDiscoveredRelic,
  scanForNearbyRelics,
} from '@/services/relicService';
import { virtualExpeditionStore } from '@/services/virtualExpeditionStore';

// ============================================================================
// CONSTANTS
// ============================================================================

const SCAN_INTERVAL_MS = 30_000; // Scan every 30 seconds

// ============================================================================
// HOOK
// ============================================================================

export interface UseRelicDiscoveryResult {
  /** Relic currently pending presentation to the user (show modal) */
  pendingRelic: Relic | null;
  /** All relics discovered so far this session + stored */
  discoveredRelics: DiscoveredRelic[];
  /** Dismiss the current pending relic (called after modal closes) */
  dismissPendingRelic: () => void;
  /** Total count of discovered relics */
  discoveredCount: number;
  /** Reload discovered relics from storage (call on focus) */
  reload: () => Promise<void>;
}

export function useRelicDiscovery(
  userLat: number | null,
  userLon: number | null
): UseRelicDiscoveryResult {
  const [discoveredRelics, setDiscoveredRelics] = useState<DiscoveredRelic[]>([]);
  const [pendingRelic, setPendingRelic] = useState<Relic | null>(null);

  // Fast lookup set of already-discovered IDs
  const discoveredIds = useRef<Set<string>>(new Set());
  // Queue of relics to show one-by-one
  const discoveryQueue = useRef<Relic[]>([]);
  // Whether we're currently showing a relic modal
  const isShowingModal = useRef(false);

  // Load discovered relics from storage on mount
  const reload = useCallback(async () => {
    try {
      const stored = await getDiscoveredRelics();
      setDiscoveredRelics(stored);
      discoveredIds.current = new Set(stored.map((r) => r.id));
    } catch {
      // Non-critical
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // Present the next queued relic
  const presentNextRelic = useCallback(() => {
    if (isShowingModal.current || discoveryQueue.current.length === 0) return;
    const next = discoveryQueue.current.shift()!;
    isShowingModal.current = true;
    setPendingRelic(next);
  }, []);

  const dismissPendingRelic = useCallback(() => {
    isShowingModal.current = false;
    setPendingRelic(null);
    // Present next in queue after a short delay
    setTimeout(presentNextRelic, 500);
  }, [presentNextRelic]);

  // ─── PERIODIC SCAN ───────────────────────────────────────────────────────
  const scanRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const runScan = useCallback(async (lat: number, lon: number) => {
    // Skip when in Virtual Expedition (simulation) mode
    if (virtualExpeditionStore.isActive) return;

    try {
      const nearbyUndiscovered = await scanForNearbyRelics(
        lat, lon, discoveredIds.current
      );

      for (const relic of nearbyUndiscovered) {
        // Mark as discovered immediately to prevent duplicate triggers
        discoveredIds.current.add(relic.id);

        const discoveredRelic: DiscoveredRelic = {
          ...relic,
          discoveredAt: new Date().toISOString(),
          discoveryLocation: { latitude: lat, longitude: lon },
        };

        // Persist to storage
        await saveDiscoveredRelic(discoveredRelic);

        // Update state
        setDiscoveredRelics((prev) => [discoveredRelic, ...prev]);

        // Enqueue for display
        discoveryQueue.current.push(relic);
      }

      // Trigger presentation if not already showing
      if (nearbyUndiscovered.length > 0 && !isShowingModal.current) {
        presentNextRelic();
      }
    } catch (err) {
      console.warn('[RelicDiscovery] Scan failed:', err);
    }
  }, [presentNextRelic]);

  useEffect(() => {
    // Don't scan without coordinates
    if (userLat === null || userLon === null) return;

    // Initial scan
    runScan(userLat, userLon);

    // Periodic scans
    scanRef.current = setInterval(() => {
      if (userLat !== null && userLon !== null) {
        runScan(userLat, userLon);
      }
    }, SCAN_INTERVAL_MS);

    return () => {
      if (scanRef.current) {
        clearInterval(scanRef.current);
        scanRef.current = null;
      }
    };
  // Only re-run when coordinates change (with meaningful movement)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLat, userLon]);

  return {
    pendingRelic,
    discoveredRelics,
    dismissPendingRelic,
    discoveredCount: discoveredRelics.length,
    reload,
  };
}
