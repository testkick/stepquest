/**
 * Sync Context — Reactive Sync State for Components
 *
 * Provides real-time sync status to the entire component tree.
 * The SyncPulseDot and other UI elements subscribe to this context
 * to show live feedback when data handshakes with the cloud succeed.
 *
 * Features:
 * - Real-time sync status (idle / syncing / success / error / offline)
 * - Success flash: briefly sets status to 'success' on handshake
 * - Queue size tracking
 * - Connectivity state
 * - Last successful sync timestamp
 */

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from 'react';
import {
  syncEngine,
  initializeSyncEngine,
  subscribeSyncEvents,
  forceSync,
  SyncEvent,
  SyncStatus,
} from '@/services/syncEngine';

// ============================================================================
// TYPES
// ============================================================================

export interface SyncState {
  /** Current sync status */
  status: SyncStatus;
  /** Whether the device is online */
  isOnline: boolean;
  /** Whether a sync operation is currently in progress */
  isSyncing: boolean;
  /** Brief 'success' flash after a successful handshake */
  isSuccessFlash: boolean;
  /** Last successful sync timestamp (ISO 8601) */
  lastSyncAt: string | null;
  /** Number of items waiting to be synced */
  pendingCount: number;
  /** Force an immediate sync attempt */
  forceSync: () => Promise<void>;
  /** Whether the sync engine has been initialized */
  isInitialized: boolean;
}

const defaultSyncState: SyncState = {
  status: 'idle',
  isOnline: true,
  isSyncing: false,
  isSuccessFlash: false,
  lastSyncAt: null,
  pendingCount: 0,
  forceSync: async () => {},
  isInitialized: false,
};

const SyncContext = createContext<SyncState>(defaultSyncState);

// ============================================================================
// PROVIDER
// ============================================================================

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSuccessFlash, setIsSuccessFlash] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [isInitialized, setIsInitialized] = useState(false);

  const successFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Initialize the sync engine
  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        await initializeSyncEngine();
        if (mounted) {
          setIsInitialized(true);

          // Get initial status
          const engineStatus = syncEngine.getStatus();
          setIsOnline(engineStatus.isOnline);
          setLastSyncAt(engineStatus.lastSyncAt);
        }
      } catch (err) {
        console.warn('⚡ SyncProvider: Failed to initialize sync engine:', err);
      }
    };

    init();

    return () => {
      mounted = false;
    };
  }, []);

  // Subscribe to sync events
  useEffect(() => {
    if (!isInitialized) return;

    const unsubscribe = subscribeSyncEvents((event: SyncEvent) => {
      switch (event.type) {
        case 'sync_start':
          setIsSyncing(true);
          setStatus('syncing');
          break;

        case 'sync_success': {
          setIsSyncing(false);
          setStatus('success');
          setLastSyncAt(event.timestamp);

          // Trigger success flash for 2 seconds
          setIsSuccessFlash(true);
          if (successFlashTimer.current) clearTimeout(successFlashTimer.current);
          successFlashTimer.current = setTimeout(() => {
            setIsSuccessFlash(false);
            setStatus('idle');
          }, 2000);

          // Update pending count
          const remaining = (event.data?.remaining as number) ?? 0;
          setPendingCount(remaining);
          break;
        }

        case 'sync_error':
          setIsSyncing(false);
          setStatus('error');
          // Reset to idle after showing error briefly
          setTimeout(() => setStatus('idle'), 3000);
          break;

        case 'connectivity_change': {
          const online = event.data?.isOnline as boolean;
          setIsOnline(online);
          if (!online) {
            setStatus('offline');
          } else {
            setStatus('idle');
          }
          break;
        }

        case 'queue_update': {
          const queueSize = (event.data?.queueSize as number) ?? 0;
          setPendingCount(queueSize);
          break;
        }
      }
    });

    return () => {
      unsubscribe();
      if (successFlashTimer.current) clearTimeout(successFlashTimer.current);
    };
  }, [isInitialized]);

  const handleForceSync = useCallback(async () => {
    try {
      await forceSync();
    } catch {
      // Non-critical
    }
  }, []);

  const value: SyncState = {
    status,
    isOnline,
    isSyncing,
    isSuccessFlash,
    lastSyncAt,
    pendingCount,
    forceSync: handleForceSync,
    isInitialized,
  };

  return (
    <SyncContext.Provider value={value}>
      {children}
    </SyncContext.Provider>
  );
}

// ============================================================================
// HOOK
// ============================================================================

export function useSync(): SyncState {
  return useContext(SyncContext);
}
