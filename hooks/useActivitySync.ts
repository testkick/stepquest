/**
 * useActivitySync Hook
 * Provides unified activity data with automatic synchronization
 * Prevents double-counting and ensures data consistency
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { activitySyncManager, ActivitySnapshot } from '@/services/activitySyncManager';

interface UseActivitySyncOptions {
  /** Enable automatic periodic syncing */
  autoSync?: boolean;
  /** Sync interval in milliseconds (default: 5 minutes) */
  syncInterval?: number;
  /** Enable debug logging */
  debug?: boolean;
}

interface UseActivitySyncResult {
  /** Current unified activity snapshot */
  snapshot: ActivitySnapshot | null;
  /** Whether a sync is currently in progress */
  isSyncing: boolean;
  /** Manually trigger a sync */
  sync: (forceFresh?: boolean) => Promise<void>;
  /** Whether the hook is ready (manager initialized) */
  isReady: boolean;
  /** Last sync error if any */
  error: string | null;
}

export const useActivitySync = (
  options: UseActivitySyncOptions = {}
): UseActivitySyncResult => {
  const {
    autoSync = true,
    syncInterval = 5 * 60 * 1000, // 5 minutes
    debug = false,
  } = options;

  const [snapshot, setSnapshot] = useState<ActivitySnapshot | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);

  /**
   * Initialize the sync manager
   */
  useEffect(() => {
    const initialize = async () => {
      try {
        if (debug) console.log('🔄 [useActivitySync] Initializing...');

        // Configure sync manager
        activitySyncManager.setConfig({
          healthSyncInterval: syncInterval,
          smoothTransitions: true,
          debugMode: debug,
        });

        // Initialize sync manager
        await activitySyncManager.initialize();

        // Get initial snapshot
        const initialSnapshot = activitySyncManager.getCurrentSnapshot();
        if (initialSnapshot && isMountedRef.current) {
          setSnapshot(initialSnapshot);
        }

        if (isMountedRef.current) {
          setIsReady(true);
          if (debug) console.log('✅ [useActivitySync] Ready');
        }
      } catch (err) {
        console.error('❌ [useActivitySync] Initialization failed:', err);
        if (isMountedRef.current) {
          setError(err instanceof Error ? err.message : 'Initialization failed');
        }
      }
    };

    initialize();

    return () => {
      isMountedRef.current = false;
    };
  }, [syncInterval, debug]);

  /**
   * Subscribe to snapshot updates
   */
  useEffect(() => {
    if (!isReady) return;

    const unsubscribe = activitySyncManager.addListener((newSnapshot) => {
      if (isMountedRef.current) {
        if (debug) {
          console.log('📊 [useActivitySync] Snapshot updated:', {
            totalSteps: newSnapshot.totalSteps,
            missionSteps: newSnapshot.missionSteps,
            passiveSteps: newSnapshot.passiveSteps,
          });
        }
        setSnapshot(newSnapshot);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isReady, debug]);

  /**
   * Manual sync function
   */
  const sync = useCallback(
    async (forceFresh = false) => {
      if (!isReady || isSyncing) return;

      try {
        setIsSyncing(true);
        setError(null);

        if (debug) console.log('🔄 [useActivitySync] Manual sync triggered');

        await activitySyncManager.performSync(forceFresh);

        if (debug) console.log('✅ [useActivitySync] Manual sync complete');
      } catch (err) {
        console.error('❌ [useActivitySync] Sync failed:', err);
        if (isMountedRef.current) {
          setError(err instanceof Error ? err.message : 'Sync failed');
        }
      } finally {
        if (isMountedRef.current) {
          setIsSyncing(false);
        }
      }
    },
    [isReady, isSyncing, debug]
  );

  /**
   * Auto-sync on interval
   */
  useEffect(() => {
    if (!isReady || !autoSync) return;

    if (debug) console.log(`⏰ [useActivitySync] Starting auto-sync (${syncInterval}ms)`);

    syncIntervalRef.current = setInterval(() => {
      if (debug) console.log('⏰ [useActivitySync] Auto-sync triggered');
      sync(false);
    }, syncInterval);

    return () => {
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
        syncIntervalRef.current = null;
      }
    };
  }, [isReady, autoSync, syncInterval, sync, debug]);

  /**
   * Sync when app comes to foreground
   */
  useEffect(() => {
    if (!isReady) return;

    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        if (debug) console.log('📱 [useActivitySync] App became active, syncing...');
        await sync(true); // Force fresh sync when app becomes active
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, [isReady, sync, debug]);

  return {
    snapshot,
    isSyncing,
    sync,
    isReady,
    error,
  };
};

export default useActivitySync;
