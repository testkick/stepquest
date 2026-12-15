/**
 * Sync Engine — Resilient Background Data Synchronization
 *
 * Central coordinator for all cloud sync operations. Provides:
 * - Offline queue with persistent storage
 * - Network connectivity monitoring (lightweight fetch-based)
 * - Exponential backoff retry with jitter
 * - Event-driven sync status notifications
 * - Batch processing for efficient cloud writes
 *
 * All data operations route through the SyncEngine to guarantee
 * eventual consistency between local state and the cloud journal.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';
import { getEnvVar } from '@/utils/envConfig';

// ============================================================================
// TYPES
// ============================================================================

export type SyncItemType = 'heartbeat' | 'quest_log' | 'quest_archive' | 'mission_state' | 'stats_update';

export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error' | 'offline';

export interface SyncQueueItem {
  id: string;
  type: SyncItemType;
  payload: Record<string, unknown>;
  createdAt: string;
  retryCount: number;
  maxRetries: number;
  lastAttemptAt?: string;
  priority: number; // Lower = higher priority
}

export interface SyncEvent {
  type: 'sync_start' | 'sync_success' | 'sync_error' | 'connectivity_change' | 'queue_update';
  timestamp: string;
  data?: Record<string, unknown>;
}

type SyncEventListener = (event: SyncEvent) => void;

// ============================================================================
// STORAGE KEYS
// ============================================================================

const STORAGE_KEYS = {
  SYNC_QUEUE: '@stepquest/sync_queue',
  LAST_SYNC_SUCCESS: '@stepquest/last_sync_success',
  CONNECTIVITY_STATE: '@stepquest/connectivity_state',
  ACTIVE_MISSION_STATE: '@stepquest/active_mission_state',
  HEARTBEAT_QUEUE: '@stepquest/heartbeat_queue',
} as const;

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
  /** Base retry delay in ms */
  BASE_RETRY_DELAY_MS: 2000,
  /** Maximum retry delay in ms (5 minutes) */
  MAX_RETRY_DELAY_MS: 300_000,
  /** Maximum retries before dropping an item */
  MAX_RETRIES: 8,
  /** Connectivity check interval in ms (30 seconds) */
  CONNECTIVITY_CHECK_INTERVAL_MS: 30_000,
  /** Batch processing size */
  BATCH_SIZE: 10,
  /** Process queue interval when online (10 seconds) */
  QUEUE_PROCESS_INTERVAL_MS: 10_000,
  /** Connectivity check timeout (5 seconds) */
  CONNECTIVITY_TIMEOUT_MS: 5000,
} as const;

// ============================================================================
// SYNC ENGINE SINGLETON
// ============================================================================

class SyncEngine {
  private static instance: SyncEngine;
  private listeners: Set<SyncEventListener> = new Set();
  private isOnline: boolean = true;
  private isProcessing: boolean = false;
  private queueProcessTimer: ReturnType<typeof setInterval> | null = null;
  private connectivityTimer: ReturnType<typeof setInterval> | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private lastSyncSuccessAt: string | null = null;
  private syncInFlight: number = 0;
  private initialized: boolean = false;

  private constructor() {}

  static getInstance(): SyncEngine {
    if (!SyncEngine.instance) {
      SyncEngine.instance = new SyncEngine();
    }
    return SyncEngine.instance;
  }

  // ==========================================================================
  // LIFECYCLE
  // ==========================================================================

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    console.log('⚡ SyncEngine initializing...');

    // Restore last sync time
    try {
      const lastSync = await AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC_SUCCESS);
      if (lastSync) this.lastSyncSuccessAt = lastSync;
    } catch {
      // Non-critical
    }

    // Initial connectivity check
    await this.checkConnectivity();

    // Start periodic connectivity monitoring
    this.connectivityTimer = setInterval(
      () => this.checkConnectivity(),
      CONFIG.CONNECTIVITY_CHECK_INTERVAL_MS
    );

    // Start queue processing
    this.queueProcessTimer = setInterval(
      () => this.processQueue(),
      CONFIG.QUEUE_PROCESS_INTERVAL_MS
    );

    // Monitor app state for foreground/background transitions
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);

    // Process any pending items immediately
    await this.processQueue();

    console.log('⚡ SyncEngine initialized — online:', this.isOnline);
  }

  destroy(): void {
    if (this.queueProcessTimer) clearInterval(this.queueProcessTimer);
    if (this.connectivityTimer) clearInterval(this.connectivityTimer);
    if (this.appStateSubscription) this.appStateSubscription.remove();
    this.listeners.clear();
    this.initialized = false;
    console.log('⚡ SyncEngine destroyed');
  }

  // ==========================================================================
  // EVENT SYSTEM
  // ==========================================================================

  subscribe(listener: SyncEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: SyncEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Don't let listener errors crash the engine
      }
    }
  }

  // ==========================================================================
  // CONNECTIVITY
  // ==========================================================================

  private async checkConnectivity(): Promise<boolean> {
    try {
      // Lightweight connectivity check against the StepQuest API
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CONFIG.CONNECTIVITY_TIMEOUT_MS);

      const apiUrl = (getEnvVar('EXPO_PUBLIC_API_URL') || '').replace(/\/+$/, '');
      if (!apiUrl) {
        clearTimeout(timeout);
        this.setOnlineState(false);
        return false;
      }

      const response = await fetch(`${apiUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
      });

      clearTimeout(timeout);

      const wasOnline = this.isOnline;
      const nowOnline = response.ok || response.status === 400; // 400 means server is reachable
      this.setOnlineState(nowOnline);

      // If we just came back online, process the queue immediately
      if (!wasOnline && nowOnline) {
        console.log('⚡ Connection restored! Processing queue...');
        this.processQueue();
      }

      return nowOnline;
    } catch {
      this.setOnlineState(false);
      return false;
    }
  }

  private setOnlineState(online: boolean): void {
    if (this.isOnline !== online) {
      this.isOnline = online;
      this.emit({
        type: 'connectivity_change',
        timestamp: new Date().toISOString(),
        data: { isOnline: online },
      });
      console.log(`⚡ Connectivity: ${online ? '🟢 ONLINE' : '🔴 OFFLINE'}`);
    }
  }

  getIsOnline(): boolean {
    return this.isOnline;
  }

  // ==========================================================================
  // QUEUE MANAGEMENT
  // ==========================================================================

  /**
   * Enqueue a sync item with priority-based ordering
   * Lower priority number = processed first
   */
  async enqueue(
    type: SyncItemType,
    payload: Record<string, unknown>,
    priority: number = 5
  ): Promise<string> {
    const item: SyncQueueItem = {
      id: `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type,
      payload,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      maxRetries: CONFIG.MAX_RETRIES,
      priority,
    };

    try {
      const queue = await this.getQueue();
      queue.push(item);

      // Sort by priority (lower first), then by creation time
      queue.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.createdAt.localeCompare(b.createdAt);
      });

      await this.saveQueue(queue);

      this.emit({
        type: 'queue_update',
        timestamp: new Date().toISOString(),
        data: { queueSize: queue.length, itemType: type },
      });

      // Try to process immediately if online
      if (this.isOnline && !this.isProcessing) {
        this.processQueue();
      }

      return item.id;
    } catch {
      return item.id;
    }
  }

  /**
   * Enqueue a heartbeat — deduplicates to only keep the latest
   */
  async enqueueHeartbeat(steps: number, distance: number): Promise<void> {
    try {
      const queue = await this.getQueue();

      // Remove any existing heartbeat items (keep only latest)
      const filtered = queue.filter(item => item.type !== 'heartbeat');

      const heartbeatItem: SyncQueueItem = {
        id: `heartbeat_${Date.now()}`,
        type: 'heartbeat',
        payload: {
          steps,
          distance,
          timestamp: new Date().toISOString(),
        },
        createdAt: new Date().toISOString(),
        retryCount: 0,
        maxRetries: CONFIG.MAX_RETRIES,
        priority: 3, // Medium priority
      };

      filtered.push(heartbeatItem);
      filtered.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.createdAt.localeCompare(b.createdAt);
      });

      await this.saveQueue(filtered);

      if (this.isOnline && !this.isProcessing) {
        this.processQueue();
      }
    } catch {
      // Non-critical
    }
  }

  /**
   * Enqueue a quest log segment for background archiving
   */
  async enqueueQuestLog(entry: {
    questId: string;
    segmentNumber: number;
    stepsInSegment: number;
    distanceInSegment: number;
    xpEarnedInSegment: number;
    latitude?: number;
    longitude?: number;
    status: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.enqueue(
      'quest_log',
      {
        ...entry,
        loggedAt: new Date().toISOString(),
      },
      2 // High priority — quest data is critical
    );
  }

  /**
   * Enqueue a completed quest for archiving
   */
  async enqueueQuestArchive(questData: Record<string, unknown>): Promise<void> {
    await this.enqueue(
      'quest_archive',
      {
        ...questData,
        archivedAt: new Date().toISOString(),
      },
      1 // Highest priority
    );
  }

  /**
   * Save active mission state for crash recovery
   */
  async saveMissionState(missionState: Record<string, unknown> | null): Promise<void> {
    try {
      if (missionState) {
        await AsyncStorage.setItem(
          STORAGE_KEYS.ACTIVE_MISSION_STATE,
          JSON.stringify({
            ...missionState,
            savedAt: new Date().toISOString(),
          })
        );
      } else {
        await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_MISSION_STATE);
      }
    } catch {
      // Non-critical
    }
  }

  /**
   * Recover active mission state after crash/interruption
   */
  async recoverMissionState(): Promise<{
    missionState: Record<string, unknown>;
    savedAt: string;
  } | null> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.ACTIVE_MISSION_STATE);
      if (!data) return null;

      const parsed = JSON.parse(data);
      return {
        missionState: parsed,
        savedAt: parsed.savedAt || new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }

  /**
   * Clear recovered mission state after successful resume or dismiss
   */
  async clearMissionState(): Promise<void> {
    try {
      await AsyncStorage.removeItem(STORAGE_KEYS.ACTIVE_MISSION_STATE);
    } catch {
      // Non-critical
    }
  }

  // ==========================================================================
  // QUEUE PROCESSING
  // ==========================================================================

  async processQueue(): Promise<number> {
    if (this.isProcessing) return 0;
    if (!this.isOnline) return 0;

    this.isProcessing = true;
    let processed = 0;

    try {
      const queue = await this.getQueue();
      if (queue.length === 0) {
        this.isProcessing = false;
        return 0;
      }

      this.syncInFlight = Math.min(queue.length, CONFIG.BATCH_SIZE);
      this.emit({
        type: 'sync_start',
        timestamp: new Date().toISOString(),
        data: { queueSize: queue.length },
      });

      const batch = queue.slice(0, CONFIG.BATCH_SIZE);
      const remaining: SyncQueueItem[] = queue.slice(CONFIG.BATCH_SIZE);
      const failed: SyncQueueItem[] = [];

      for (const item of batch) {
        try {
          const success = await this.processItem(item);
          if (success) {
            processed++;
          } else {
            // Retry with exponential backoff
            item.retryCount++;
            item.lastAttemptAt = new Date().toISOString();

            if (item.retryCount < item.maxRetries) {
              failed.push(item);
            } else {
              console.warn(`⚡ Dropped sync item after ${item.maxRetries} retries:`, item.type, item.id);
            }
          }
        } catch {
          item.retryCount++;
          item.lastAttemptAt = new Date().toISOString();
          if (item.retryCount < item.maxRetries) {
            failed.push(item);
          }
        }
      }

      // Save remaining + failed back to queue
      const updatedQueue = [...failed, ...remaining];
      updatedQueue.sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.createdAt.localeCompare(b.createdAt);
      });

      await this.saveQueue(updatedQueue);

      if (processed > 0) {
        this.lastSyncSuccessAt = new Date().toISOString();
        await AsyncStorage.setItem(STORAGE_KEYS.LAST_SYNC_SUCCESS, this.lastSyncSuccessAt);

        this.emit({
          type: 'sync_success',
          timestamp: this.lastSyncSuccessAt,
          data: { processed, remaining: updatedQueue.length },
        });
      }

      if (failed.length > 0) {
        this.emit({
          type: 'sync_error',
          timestamp: new Date().toISOString(),
          data: { failed: failed.length, willRetry: true },
        });
      }
    } catch (err) {
      console.warn('⚡ Queue processing error:', err);
      this.emit({
        type: 'sync_error',
        timestamp: new Date().toISOString(),
        data: { error: 'processing_failed' },
      });
    } finally {
      this.syncInFlight = 0;
      this.isProcessing = false;
    }

    return processed;
  }

  private async processItem(item: SyncQueueItem): Promise<boolean> {
    // Check if backoff period has elapsed
    if (item.lastAttemptAt && item.retryCount > 0) {
      const backoffMs = this.calculateBackoff(item.retryCount);
      const elapsed = Date.now() - new Date(item.lastAttemptAt).getTime();
      if (elapsed < backoffMs) {
        return false; // Not ready to retry yet
      }
    }

    const userId = await this.getCurrentUserId();

    switch (item.type) {
      case 'heartbeat':
        return this.processHeartbeat(item.payload, userId);
      case 'quest_log':
        return this.processQuestLog(item.payload, userId);
      case 'quest_archive':
        return this.processQuestArchive(item.payload, userId);
      case 'mission_state':
        return this.processMissionState(item.payload, userId);
      case 'stats_update':
        return this.processStatsUpdate(item.payload, userId);
      default:
        console.warn(`⚡ Unknown sync item type: ${item.type}`);
        return true; // Drop unknown items
    }
  }

  private calculateBackoff(retryCount: number): number {
    // Exponential backoff with jitter: base * 2^retry + random jitter
    const exponentialDelay = CONFIG.BASE_RETRY_DELAY_MS * Math.pow(2, retryCount);
    const jitter = Math.random() * CONFIG.BASE_RETRY_DELAY_MS;
    return Math.min(exponentialDelay + jitter, CONFIG.MAX_RETRY_DELAY_MS);
  }

  // ==========================================================================
  // ITEM PROCESSORS
  // ==========================================================================

  private async processHeartbeat(
    payload: Record<string, unknown>,
    userId: string | null
  ): Promise<boolean> {
    if (!userId) return true; // No user, discard gracefully

    try {
      const { error } = await db
        .from('player_profiles')
        .update({
          last_heartbeat_at: payload.timestamp as string,
          last_heartbeat_steps: payload.steps as number,
          last_heartbeat_distance: payload.distance as number,
          last_active_at: payload.timestamp as string,
        })
        .eq('id', userId);

      return !error;
    } catch {
      return false;
    }
  }

  private async processQuestLog(
    payload: Record<string, unknown>,
    userId: string | null
  ): Promise<boolean> {
    if (!userId) return true; // Queue for later when user logs in

    try {
      const { error } = await db.from('quest_logs').insert({
        user_id: userId,
        quest_id: payload.questId as string,
        segment_number: payload.segmentNumber as number,
        steps_in_segment: payload.stepsInSegment as number,
        distance_in_segment: payload.distanceInSegment as number,
        xp_earned_in_segment: payload.xpEarnedInSegment as number,
        latitude: payload.latitude as number | undefined,
        longitude: payload.longitude as number | undefined,
        status: payload.status as string,
        metadata: (payload.metadata as Record<string, unknown>) || {},
        logged_at: payload.loggedAt as string,
      });

      return !error;
    } catch {
      return false;
    }
  }

  private async processQuestArchive(
    payload: Record<string, unknown>,
    userId: string | null
  ): Promise<boolean> {
    if (!userId) return true;

    try {
      // Mark all active segments for this quest as completed
      const questId = payload.questId as string;
      if (questId) {
        const { error } = await db
          .from('quest_logs')
          .update({ status: 'completed' })
          .eq('user_id', userId)
          .eq('quest_id', questId)
          .eq('status', 'active');

        return !error;
      }
      return true;
    } catch {
      return false;
    }
  }

  private async processMissionState(
    payload: Record<string, unknown>,
    userId: string | null
  ): Promise<boolean> {
    if (!userId) return true;

    try {
      const questId = payload.questId as string;
      const status = payload.status as string;

      if (questId && status === 'interrupted') {
        const { error } = await db
          .from('quest_logs')
          .update({ status: 'interrupted' })
          .eq('user_id', userId)
          .eq('quest_id', questId)
          .eq('status', 'active');

        return !error;
      }
      return true;
    } catch {
      return false;
    }
  }

  private async processStatsUpdate(
    payload: Record<string, unknown>,
    userId: string | null
  ): Promise<boolean> {
    if (!userId) return true;

    try {
      const updates: Record<string, unknown> = {};
      if (payload.totalSteps !== undefined) updates.total_steps = payload.totalSteps;
      if (payload.totalDistance !== undefined) updates.total_distance = payload.totalDistance;
      if (payload.level !== undefined) updates.level = payload.level;
      if (payload.totalXP !== undefined) updates.total_xp = payload.totalXP;
      updates.last_active_at = new Date().toISOString();

      if (Object.keys(updates).length <= 1) return true; // Only last_active_at

      const { error } = await db
        .from('player_profiles')
        .update(updates)
        .eq('id', userId);

      return !error;
    } catch {
      return false;
    }
  }

  // ==========================================================================
  // HELPERS
  // ==========================================================================

  private async getCurrentUserId(): Promise<string | null> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      return user?.id ?? null;
    } catch {
      return null;
    }
  }

  private async getQueue(): Promise<SyncQueueItem[]> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.SYNC_QUEUE);
      if (!data) return [];
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  private async saveQueue(queue: SyncQueueItem[]): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.SYNC_QUEUE, JSON.stringify(queue));
    } catch {
      // Non-critical
    }
  }

  private handleAppStateChange = (nextState: AppStateStatus): void => {
    if (nextState === 'active') {
      // App came to foreground — check connectivity and process queue
      this.checkConnectivity().then(() => {
        if (this.isOnline) {
          this.processQueue();
        }
      });
    } else if (nextState === 'background' || nextState === 'inactive') {
      // App going to background — save any pending state
      // Queue processing will be handled by background fetch task
    }
  };

  // ==========================================================================
  // PUBLIC API
  // ==========================================================================

  getStatus(): {
    isOnline: boolean;
    isSyncing: boolean;
    lastSyncAt: string | null;
    queueSize: number;
  } {
    return {
      isOnline: this.isOnline,
      isSyncing: this.isProcessing || this.syncInFlight > 0,
      lastSyncAt: this.lastSyncSuccessAt,
      queueSize: 0, // Synchronous access — use getQueueSize() for async
    };
  }

  async getQueueSize(): Promise<number> {
    const queue = await this.getQueue();
    return queue.length;
  }

  /**
   * Force an immediate sync attempt
   */
  async forcSync(): Promise<number> {
    await this.checkConnectivity();
    if (this.isOnline) {
      return this.processQueue();
    }
    return 0;
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

/** Global sync engine instance */
export const syncEngine = SyncEngine.getInstance();

/** Initialize the sync engine (call once at app startup) */
export const initializeSyncEngine = (): Promise<void> => syncEngine.initialize();

/** Subscribe to sync events */
export const subscribeSyncEvents = (listener: SyncEventListener): (() => void) => {
  return syncEngine.subscribe(listener);
};

/** Enqueue a heartbeat for background sync */
export const enqueueHeartbeat = (steps: number, distance: number): Promise<void> => {
  return syncEngine.enqueueHeartbeat(steps, distance);
};

/** Enqueue a quest log segment */
export const enqueueQuestLog = (entry: {
  questId: string;
  segmentNumber: number;
  stepsInSegment: number;
  distanceInSegment: number;
  xpEarnedInSegment: number;
  latitude?: number;
  longitude?: number;
  status: string;
  metadata?: Record<string, unknown>;
}): Promise<void> => {
  return syncEngine.enqueueQuestLog(entry);
};

/** Enqueue a quest completion for archiving */
export const enqueueQuestArchive = (questData: Record<string, unknown>): Promise<void> => {
  return syncEngine.enqueueQuestArchive(questData);
};

/** Save active mission state for crash recovery */
export const saveMissionState = (state: Record<string, unknown> | null): Promise<void> => {
  return syncEngine.saveMissionState(state);
};

/** Recover mission state after crash */
export const recoverMissionState = (): Promise<{
  missionState: Record<string, unknown>;
  savedAt: string;
} | null> => {
  return syncEngine.recoverMissionState();
};

/** Clear recovered mission state */
export const clearMissionState = (): Promise<void> => {
  return syncEngine.clearMissionState();
};

/** Get current sync status */
export const getSyncStatus = (): {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  queueSize: number;
} => {
  return syncEngine.getStatus();
};

/** Force immediate sync */
export const forceSync = (): Promise<number> => {
  return syncEngine.forcSync();
};

/** Get queue size (async) */
export const getQueueSize = (): Promise<number> => {
  return syncEngine.getQueueSize();
};
