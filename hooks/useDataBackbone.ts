/**
 * useDataBackbone Hook
 * Central hook for the Data Backbone system.
 * Manages permission persistence, heartbeat, unfinished quest detection,
 * and live cloud stats syncing.
 *
 * Enhanced with:
 * - SyncEngine integration for resilient queue processing
 * - Automatic quest segment archiving in background
 * - Foreground queue drain on app resume
 * - Mission state persistence for crash recovery
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import {
  getPermissionStates,
  getOperativeProfile,
  checkForUnfinishedQuests,
  sendHeartbeat,
  getCloudPlayerStats,
  processPendingQuestLogs,
  updateActiveMissionSnapshot,
  PermissionStates,
  OperativeProfile,
  UnfinishedQuest,
} from '@/services/dataBackboneService';
import { drainHeartbeatQueue } from '@/services/backgroundHeartbeat';
import { syncEngine } from '@/services/syncEngine';
import { useAuth } from '@/contexts/AuthContext';

// Heartbeat interval: 5 minutes
const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

// Stats refresh interval: 60 seconds
const STATS_REFRESH_INTERVAL_MS = 60 * 1000;

// Quest segment auto-archive interval: 30 seconds
const QUEST_ARCHIVE_INTERVAL_MS = 30 * 1000;

export interface CloudStats {
  totalSteps: number;
  totalDistance: number;
  level: number;
  totalXP: number;
  currentXP: number;
  questsCompleted: number;
}

export interface UseDataBackboneReturn {
  // Permission states from DB
  permissionStates: PermissionStates | null;
  permissionsLoaded: boolean;

  // Operative profile
  operativeProfile: OperativeProfile | null;
  profileLoaded: boolean;

  // Unfinished quest detection
  unfinishedQuest: UnfinishedQuest | null;
  unfinishedQuestChecked: boolean;
  dismissUnfinished: () => void;

  // Cloud stats for HUD
  cloudStats: CloudStats | null;
  isStatsSyncing: boolean;

  // Active mission state persistence
  saveMissionSnapshot: (
    questId: string,
    currentSteps: number,
    latitude?: number,
    longitude?: number,
    additionalData?: Record<string, unknown>
  ) => Promise<void>;

  // Manual refresh
  refreshAll: () => Promise<void>;
}

export function useDataBackbone(): UseDataBackboneReturn {
  const { user, isAuthenticated } = useAuth();

  // State
  const [permissionStates, setPermissionStates] = useState<PermissionStates | null>(null);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [operativeProfile, setOperativeProfile] = useState<OperativeProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [unfinishedQuest, setUnfinishedQuest] = useState<UnfinishedQuest | null>(null);
  const [unfinishedQuestChecked, setUnfinishedQuestChecked] = useState(false);
  const [cloudStats, setCloudStats] = useState<CloudStats | null>(null);
  const [isStatsSyncing, setIsStatsSyncing] = useState(false);

  // Refs for intervals
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statsRefreshRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const questArchiveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentStepsRef = useRef(0);
  const currentDistanceRef = useRef(0);

  // Load permission states
  const loadPermissions = useCallback(async () => {
    try {
      const states = await getPermissionStates();
      setPermissionStates(states);
    } catch {
      // Ignore
    } finally {
      setPermissionsLoaded(true);
    }
  }, []);

  // Load operative profile
  const loadProfile = useCallback(async () => {
    try {
      const profile = await getOperativeProfile();
      setOperativeProfile(profile);
    } catch {
      // Ignore
    } finally {
      setProfileLoaded(true);
    }
  }, []);

  // Check for unfinished quests (enhanced with multi-layer detection)
  const checkUnfinished = useCallback(async () => {
    try {
      const quest = await checkForUnfinishedQuests();
      setUnfinishedQuest(quest);
    } catch {
      // Ignore
    } finally {
      setUnfinishedQuestChecked(true);
    }
  }, []);

  // Dismiss unfinished quest
  const dismissUnfinished = useCallback(() => {
    setUnfinishedQuest(null);
  }, []);

  // Refresh cloud stats
  const refreshCloudStats = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsStatsSyncing(true);
    try {
      const stats = await getCloudPlayerStats();
      if (stats) setCloudStats(stats);
    } catch {
      // Ignore
    } finally {
      setIsStatsSyncing(false);
    }
  }, [isAuthenticated]);

  // Heartbeat function with SyncEngine integration
  const doHeartbeat = useCallback(async () => {
    try {
      // Send heartbeat directly
      const success = await sendHeartbeat(currentStepsRef.current, currentDistanceRef.current);

      // If direct send failed, enqueue via SyncEngine for later
      if (!success && currentStepsRef.current > 0) {
        try {
          await syncEngine.enqueueHeartbeat(currentStepsRef.current, currentDistanceRef.current);
        } catch {
          // Non-critical
        }
      }
    } catch {
      // Queue via SyncEngine as fallback
      try {
        await syncEngine.enqueueHeartbeat(currentStepsRef.current, currentDistanceRef.current);
      } catch {
        // Silent
      }
    }
  }, []);

  // Process quest archives silently in background
  const processQuestArchives = useCallback(async () => {
    try {
      // Process any pending quest logs
      await processPendingQuestLogs();

      // Also trigger SyncEngine queue processing
      if (syncEngine.getStatus().isOnline) {
        await syncEngine.processQueue();
      }
    } catch {
      // Silent
    }
  }, []);

  // Save mission snapshot for crash recovery
  const saveMissionSnapshot = useCallback(async (
    questId: string,
    currentSteps: number,
    latitude?: number,
    longitude?: number,
    additionalData?: Record<string, unknown>
  ) => {
    try {
      await updateActiveMissionSnapshot(questId, currentSteps, latitude, longitude, additionalData);
    } catch {
      // Non-critical
    }
  }, []);

  // Refresh all data
  const refreshAll = useCallback(async () => {
    await Promise.allSettled([
      loadPermissions(),
      loadProfile(),
      checkUnfinished(),
      refreshCloudStats(),
      processPendingQuestLogs(),
      drainHeartbeatQueue(),
    ]);
  }, [loadPermissions, loadProfile, checkUnfinished, refreshCloudStats]);

  // Initial load
  useEffect(() => {
    loadPermissions();
    loadProfile();
    refreshCloudStats();

    // Delay unfinished quest check to avoid showing immediately on launch
    const timer = setTimeout(() => {
      checkUnfinished();
    }, 2000);

    return () => clearTimeout(timer);
  }, [loadPermissions, loadProfile, checkUnfinished, refreshCloudStats]);

  // Re-load when auth changes
  useEffect(() => {
    if (isAuthenticated) {
      refreshAll();
    }
  }, [isAuthenticated, refreshAll]);

  // Heartbeat interval
  useEffect(() => {
    if (!isAuthenticated) return;

    heartbeatRef.current = setInterval(doHeartbeat, HEARTBEAT_INTERVAL_MS);

    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
    };
  }, [isAuthenticated, doHeartbeat]);

  // Stats refresh interval
  useEffect(() => {
    if (!isAuthenticated) return;

    statsRefreshRef.current = setInterval(refreshCloudStats, STATS_REFRESH_INTERVAL_MS);

    return () => {
      if (statsRefreshRef.current) clearInterval(statsRefreshRef.current);
    };
  }, [isAuthenticated, refreshCloudStats]);

  // Quest archive processing interval (silent background archiving)
  useEffect(() => {
    if (!isAuthenticated) return;

    questArchiveRef.current = setInterval(processQuestArchives, QUEST_ARCHIVE_INTERVAL_MS);

    return () => {
      if (questArchiveRef.current) clearInterval(questArchiveRef.current);
    };
  }, [isAuthenticated, processQuestArchives]);

  // App state monitoring - enhanced with queue drain and heartbeat
  useEffect(() => {
    const handleAppState = async (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        // Send immediate heartbeat when going to background
        doHeartbeat();
      } else if (nextState === 'active') {
        // App returned to foreground — drain all queues
        refreshCloudStats();

        // Process any accumulated offline data
        await Promise.allSettled([
          processPendingQuestLogs(),
          drainHeartbeatQueue(),
        ]);

        // Trigger SyncEngine queue processing
        try {
          await syncEngine.forcSync();
        } catch {
          // Non-critical
        }
      }
    };

    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, [doHeartbeat, refreshCloudStats]);

  return {
    permissionStates,
    permissionsLoaded,
    operativeProfile,
    profileLoaded,
    unfinishedQuest,
    unfinishedQuestChecked,
    dismissUnfinished,
    cloudStats,
    isStatsSyncing,
    saveMissionSnapshot,
    refreshAll,
  };
}
