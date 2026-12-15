/**
 * ============================================================================
 * MEMORY DIAGNOSTICS – Carousel Swipe Memory Monitor
 * ============================================================================
 *
 * Real-time tracking of JS heap usage and resident set size during carousel
 * swipes. Designed to detect the "staircase" effect where memory climbs with
 * each swipe (swipes 3–10) and never returns to baseline.
 *
 * USAGE:
 *   import { logMemorySnapshot, useSwipeMemoryMonitor } from '@/utils/memoryDiagnostics';
 *
 *   // After each swipe settle:
 *   logMemorySnapshot('swipe-settle', swipeIndex);
 *
 * HERMES NOTE:
 *   On Hermes (default RN JSI engine), global.performance.memory is available
 *   and provides usedJSHeapSize / totalJSHeapSize.
 *   On JavaScriptCore, this may not be available – the utility will log a
 *   fallback message and still track relative swipe counts for analysis.
 */

import { Platform } from 'react-native';

// ============================================================================
// TYPES
// ============================================================================

export interface MemorySnapshot {
  label: string;
  swipeIndex: number;
  timestamp: number;
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  deltaUsedMB: number | null;
}

// ============================================================================
// SNAPSHOT RING BUFFER – Keeps last 30 snapshots for staircase analysis
// ============================================================================

const RING_SIZE = 30;
const ringBuffer: MemorySnapshot[] = [];

let baselineHeapMB: number | null = null;
let lastHeapMB: number | null = null;

// ============================================================================
// MEMORY READER – Hermes JSI or fallback
// ============================================================================

function readHeapMB(): { used: number | null; total: number | null } {
  try {
    const perf = (global as any).performance;
    if (perf?.memory) {
      return {
        used: perf.memory.usedJSHeapSize / (1024 * 1024),
        total: perf.memory.totalJSHeapSize / (1024 * 1024),
      };
    }
  } catch {
    // Not available on this runtime
  }
  return { used: null, total: null };
}

// ============================================================================
// PUBLIC API
// ============================================================================

/**
 * Log a memory snapshot with optional swipe index context.
 * Call this after each carousel swipe settles (momentum-end).
 *
 * In __DEV__ builds:
 *  - Prints heap stats to console
 *  - Warns when a staircase effect is detected (swipes 3–10)
 *  - Errors when delta > 2 MB per swipe (severe leak indicator)
 *
 * In production builds: no-op.
 */
export function logMemorySnapshot(label: string, swipeIndex: number = -1): void {
  if (!__DEV__) return;

  const { used, total } = readHeapMB();
  const delta = used !== null && lastHeapMB !== null ? used - lastHeapMB : null;

  const snapshot: MemorySnapshot = {
    label,
    swipeIndex,
    timestamp: Date.now(),
    jsHeapUsedMB: used,
    jsHeapTotalMB: total,
    deltaUsedMB: delta,
  };

  // Push to ring buffer
  if (ringBuffer.length >= RING_SIZE) {
    ringBuffer.shift();
  }
  ringBuffer.push(snapshot);

  // Set baseline on first swipe
  if (baselineHeapMB === null && used !== null) {
    baselineHeapMB = used;
  }

  // Update last heap for delta tracking
  if (used !== null) {
    lastHeapMB = used;
  }

  // ========================================================================
  // STAIRCASE DETECTOR: swipes 3–10 are the critical window
  // ========================================================================
  if (swipeIndex >= 0) {
    if (used !== null) {
      const heapAboveBaseline = baselineHeapMB !== null ? used - baselineHeapMB : null;

      if (swipeIndex >= 3 && swipeIndex <= 10) {
        // Critical diagnostic window
        if (delta !== null && delta > 2.0) {
          console.error(
            `🚨 MEMORY STAIRCASE [${Platform.OS.toUpperCase()}] swipe ${swipeIndex}: ` +
            `+${delta.toFixed(2)} MB detected (heap: ${used.toFixed(1)} MB) — possible leak!`
          );
        } else if (delta !== null && delta > 0.5) {
          console.warn(
            `⚠️ MEMORY CLIMB [swipe ${swipeIndex}]: +${delta.toFixed(2)} MB ` +
            `(heap: ${used.toFixed(1)} MB)`
          );
        } else {
          console.log(
            `📊 MEMORY [swipe ${swipeIndex}]: ${used.toFixed(1)} MB ` +
            `${delta !== null ? (delta >= 0 ? `(+${delta.toFixed(2)} MB)` : `(${delta.toFixed(2)} MB)`) : ''}` +
            `${heapAboveBaseline !== null ? ` [+${heapAboveBaseline.toFixed(1)} MB from baseline]` : ''}`
          );
        }
      } else {
        // Outside critical window – lighter log
        console.log(`📊 MEMORY [${label}|swipe ${swipeIndex}]: ${used.toFixed(1)} MB`);
      }
    } else {
      // Heap unavailable (JavaScriptCore or restricted environment)
      console.log(
        `📊 MEMORY [${label}|swipe ${swipeIndex}]: heap unavailable on ${Platform.OS} ` +
        `(Hermes required for heap tracking)`
      );
    }
  }
}

/**
 * Log a named event snapshot (not tied to a swipe index).
 * Useful for tracking memory at specific lifecycle events.
 */
export function logMemoryEvent(label: string): void {
  logMemorySnapshot(label, -1);
}

/**
 * Reset the baseline heap reference.
 * Call when the carousel first appears to establish the baseline.
 */
export function resetMemoryBaseline(): void {
  if (!__DEV__) return;
  const { used } = readHeapMB();
  baselineHeapMB = used;
  lastHeapMB = used;
  if (used !== null) {
    console.log(`📊 MEMORY BASELINE: ${used.toFixed(1)} MB`);
  }
}

/**
 * Dump the full snapshot ring buffer to the console.
 * Call this when debugging a crash or leak.
 */
export function dumpMemoryHistory(): void {
  if (!__DEV__) return;
  console.log('═══════════ MEMORY HISTORY ═══════════');
  ringBuffer.forEach((snap, i) => {
    const heap = snap.jsHeapUsedMB !== null ? `${snap.jsHeapUsedMB.toFixed(1)} MB` : 'n/a';
    const delta = snap.deltaUsedMB !== null
      ? (snap.deltaUsedMB >= 0 ? `+${snap.deltaUsedMB.toFixed(2)}` : snap.deltaUsedMB.toFixed(2))
      : '±?';
    console.log(`  [${i}] swipe=${snap.swipeIndex} | ${snap.label} | ${heap} | Δ${delta} MB`);
  });
  console.log('═══════════════════════════════════════');
}

/**
 * Get the full ring buffer for programmatic analysis.
 */
export function getMemoryHistory(): readonly MemorySnapshot[] {
  return ringBuffer;
}
