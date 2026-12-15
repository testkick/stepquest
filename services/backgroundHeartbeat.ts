/**
 * Background Heartbeat Service — Resilient Cloud Journal Sync
 *
 * Uses expo-task-manager and expo-background-fetch to periodically
 * ping the server with the user's latest step count and distance,
 * even when the app is minimized or the screen is off.
 *
 * Enhanced with:
 * - SyncEngine integration for offline queue processing
 * - Local heartbeat queue for network fluctuation resilience
 * - Automatic queue drain when connectivity is restored
 * - Mission state persistence for crash recovery
 */

import * as TaskManager from 'expo-task-manager';
import * as BackgroundFetch from 'expo-background-fetch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sendHeartbeat, processPendingQuestLogs } from '@/services/dataBackboneService';

const HEARTBEAT_TASK_NAME = 'STEPQUEST_BACKGROUND_HEARTBEAT';
const LAST_BG_STEPS_KEY = '@stepquest/last_bg_steps';
const LAST_BG_DISTANCE_KEY = '@stepquest/last_bg_distance';
const BG_HEARTBEAT_QUEUE_KEY = '@stepquest/bg_heartbeat_queue';
const LAST_BG_HEARTBEAT_SUCCESS_KEY = '@stepquest/last_bg_heartbeat_success';

// ============================================================================
// TYPES
// ============================================================================

interface QueuedHeartbeat {
  steps: number;
  distance: number;
  timestamp: string;
  retryCount: number;
}

// ============================================================================
// LOCAL HEARTBEAT QUEUE (for background task context)
// ============================================================================

/**
 * Queue a heartbeat locally when direct send fails
 * This queue is processed by the background task
 */
const queueHeartbeatLocally = async (steps: number, distance: number): Promise<void> => {
  try {
    const existing = await AsyncStorage.getItem(BG_HEARTBEAT_QUEUE_KEY);
    const queue: QueuedHeartbeat[] = existing ? JSON.parse(existing) : [];

    // Keep only the latest 5 queued heartbeats (dedup with latest data)
    // Older entries are less valuable since we always send the latest totals
    const newEntry: QueuedHeartbeat = {
      steps,
      distance,
      timestamp: new Date().toISOString(),
      retryCount: 0,
    };

    // Replace the queue with just the latest entry (heartbeats are cumulative)
    await AsyncStorage.setItem(BG_HEARTBEAT_QUEUE_KEY, JSON.stringify([newEntry]));
  } catch {
    // Non-critical
  }
};

/**
 * Process any queued heartbeats (called when connectivity is available)
 */
const processQueuedHeartbeats = async (): Promise<number> => {
  try {
    const data = await AsyncStorage.getItem(BG_HEARTBEAT_QUEUE_KEY);
    if (!data) return 0;

    const queue: QueuedHeartbeat[] = JSON.parse(data);
    if (queue.length === 0) return 0;

    let synced = 0;

    for (const entry of queue) {
      try {
        const success = await sendHeartbeat(entry.steps, entry.distance);
        if (success) {
          synced++;
        }
      } catch {
        // Will retry next time
      }
    }

    // Clear queue if all items synced, otherwise keep failed ones
    if (synced === queue.length) {
      await AsyncStorage.removeItem(BG_HEARTBEAT_QUEUE_KEY);
    }

    return synced;
  } catch {
    return 0;
  }
};

// ============================================================================
// BACKGROUND TASK DEFINITION
// ============================================================================

/**
 * Define the background task handler
 * This runs periodically (minimum ~15 minutes on iOS, ~15 minutes on Android)
 */
TaskManager.defineTask(HEARTBEAT_TASK_NAME, async () => {
  try {
    console.log('💓 Background heartbeat executing...');
    const startTime = Date.now();

    // Read the latest cached steps/distance from local storage
    const [stepsStr, distanceStr] = await Promise.all([
      AsyncStorage.getItem(LAST_BG_STEPS_KEY),
      AsyncStorage.getItem(LAST_BG_DISTANCE_KEY),
    ]);

    const steps = stepsStr ? parseInt(stepsStr, 10) : 0;
    const distance = distanceStr ? parseFloat(distanceStr) : 0;

    // Attempt direct heartbeat send
    let heartbeatSuccess = false;
    try {
      heartbeatSuccess = await sendHeartbeat(steps, distance);
    } catch {
      heartbeatSuccess = false;
    }

    // If direct send failed, queue it for later
    if (!heartbeatSuccess && steps > 0) {
      await queueHeartbeatLocally(steps, distance);
      console.log('💓 Heartbeat queued locally (offline/failed)');
    }

    // Process any previously queued heartbeats
    let queuedSynced = 0;
    if (heartbeatSuccess) {
      queuedSynced = await processQueuedHeartbeats();
    }

    // Process any pending quest logs
    let questLogsSynced = 0;
    try {
      questLogsSynced = await processPendingQuestLogs();
    } catch {
      // Non-critical
    }

    // Record last successful background heartbeat
    if (heartbeatSuccess) {
      await AsyncStorage.setItem(LAST_BG_HEARTBEAT_SUCCESS_KEY, new Date().toISOString());
    }

    const elapsed = Date.now() - startTime;
    console.log(
      `💓 Background heartbeat complete (${elapsed}ms): ` +
      `${steps} steps, ${distance.toFixed(2)}km, ` +
      `heartbeat=${heartbeatSuccess ? '✓' : '✗ (queued)'}, ` +
      `${queuedSynced} queued synced, ${questLogsSynced} quest logs synced`
    );

    return heartbeatSuccess
      ? BackgroundFetch.BackgroundFetchResult.NewData
      : BackgroundFetch.BackgroundFetchResult.NoData;
  } catch (error) {
    console.warn('💓 Background heartbeat failed:', error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

// ============================================================================
// REGISTRATION
// ============================================================================

/**
 * Register the background heartbeat task
 * Should be called once during app initialization
 */
export const registerBackgroundHeartbeat = async (): Promise<boolean> => {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(HEARTBEAT_TASK_NAME);

    if (isRegistered) {
      console.log('💓 Background heartbeat already registered');
      return true;
    }

    await BackgroundFetch.registerTaskAsync(HEARTBEAT_TASK_NAME, {
      minimumInterval: 15 * 60, // 15 minutes (iOS minimum)
      stopOnTerminate: false,
      startOnBoot: true,
    });

    console.log('💓 Background heartbeat registered successfully');
    return true;
  } catch (error) {
    console.warn('💓 Failed to register background heartbeat:', error);
    return false;
  }
};

/**
 * Unregister the background heartbeat task
 */
export const unregisterBackgroundHeartbeat = async (): Promise<void> => {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(HEARTBEAT_TASK_NAME);
    if (isRegistered) {
      await BackgroundFetch.unregisterTaskAsync(HEARTBEAT_TASK_NAME);
      console.log('💓 Background heartbeat unregistered');
    }
  } catch (error) {
    console.warn('💓 Failed to unregister background heartbeat:', error);
  }
};

// ============================================================================
// DATA CACHE
// ============================================================================

/**
 * Update the cached step count and distance for the next background heartbeat
 * Call this from the foreground periodically
 */
export const updateBackgroundHeartbeatData = async (
  steps: number,
  distanceKm: number
): Promise<void> => {
  try {
    await Promise.all([
      AsyncStorage.setItem(LAST_BG_STEPS_KEY, String(steps)),
      AsyncStorage.setItem(LAST_BG_DISTANCE_KEY, String(distanceKm)),
    ]);
  } catch {
    // Non-critical
  }
};

// ============================================================================
// STATUS
// ============================================================================

/**
 * Check the status of the background heartbeat
 */
export const getBackgroundHeartbeatStatus = async (): Promise<{
  isRegistered: boolean;
  status: BackgroundFetch.BackgroundFetchStatus | null;
  lastSuccessAt: string | null;
  pendingQueueSize: number;
}> => {
  try {
    const [isRegistered, status, lastSuccess, queueData] = await Promise.all([
      TaskManager.isTaskRegisteredAsync(HEARTBEAT_TASK_NAME),
      BackgroundFetch.getStatusAsync(),
      AsyncStorage.getItem(LAST_BG_HEARTBEAT_SUCCESS_KEY),
      AsyncStorage.getItem(BG_HEARTBEAT_QUEUE_KEY),
    ]);

    const queue: QueuedHeartbeat[] = queueData ? JSON.parse(queueData) : [];

    return {
      isRegistered,
      status,
      lastSuccessAt: lastSuccess,
      pendingQueueSize: queue.length,
    };
  } catch {
    return { isRegistered: false, status: null, lastSuccessAt: null, pendingQueueSize: 0 };
  }
};

/**
 * Force process any queued heartbeats (call when app returns to foreground)
 */
export const drainHeartbeatQueue = async (): Promise<number> => {
  return processQueuedHeartbeats();
};
