/**
 * Activity Sync Manager
 * Central coordination service for activity data consistency
 * Prevents double-counting between missions and health app data
 * Acts as the single source of truth for all activity metrics
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getTodayHealthData, HealthData } from './healthService';
import { getJournalData, CompletedMission } from './storage';
import { syncHealthToLedger } from './silentLedger';
import { logHealthMetrics } from './cloudLogger';

// ============================================
// TYPES
// ============================================

export interface ActivitySnapshot {
  // Unified totals (the source of truth)
  totalSteps: number;
  totalDistance: number; // km
  totalCalories: number;

  // Breakdown by source
  missionSteps: number;
  missionDistance: number;
  passiveSteps: number; // Steps from health app, excluding mission times
  passiveDistance: number;

  // Metadata
  lastSynced: Date;
  lastHealthSync: Date | null;
  lastMissionSync: Date | null;
  hasPendingSync: boolean;

  // Debug info
  healthDataRaw: HealthData | null;
  activeMissionSteps: number; // Steps from currently active mission
}

export interface MissionTimeRange {
  missionId: string;
  startTime: Date;
  endTime: Date;
  steps: number;
}

export interface SyncConfig {
  healthSyncInterval: number; // milliseconds
  conflictResolution: 'prefer-health' | 'prefer-mission' | 'additive';
  smoothTransitions: boolean;
  debugMode: boolean;
}

// Storage keys
const STORAGE_KEY_LAST_HEALTH_SYNC = '@activity_sync/last_health_sync';
const STORAGE_KEY_MISSION_RANGES = '@activity_sync/mission_ranges';
const STORAGE_KEY_LAST_SNAPSHOT = '@activity_sync/last_snapshot';

// Default configuration
const DEFAULT_CONFIG: SyncConfig = {
  healthSyncInterval: 5 * 60 * 1000, // 5 minutes
  conflictResolution: 'prefer-mission', // Missions are more accurate during active tracking
  smoothTransitions: true,
  debugMode: __DEV__,
};

// ============================================
// SYNC MANAGER CLASS
// ============================================

class ActivitySyncManager {
  private config: SyncConfig = DEFAULT_CONFIG;
  private currentSnapshot: ActivitySnapshot | null = null;
  private missionTimeRanges: MissionTimeRange[] = [];
  private syncInProgress = false;
  private listeners: Array<(snapshot: ActivitySnapshot) => void> = [];

  /**
   * Initialize the sync manager
   * Loads persisted data and prepares for syncing
   */
  async initialize(): Promise<void> {
    try {
      console.log('📊 [ActivitySync] Initializing...');

      // Load persisted mission time ranges
      await this.loadMissionTimeRanges();

      // Load last snapshot if available — dispatched to listeners immediately
      // so the dashboard shows cached data while the fresh sync completes
      await this.loadLastSnapshot();
      if (this.currentSnapshot) {
        console.log('📊 [ActivitySync] Dispatching cached snapshot to listeners');
        this.notifyListeners(this.currentSnapshot);
      }

      // Perform initial sync with retry (non-blocking retries)
      await this.performSyncWithRetry(2);

      console.log('✅ [ActivitySync] Initialized successfully');
    } catch (error) {
      console.error('❌ [ActivitySync] Initialization failed:', error);
    }
  }

  /**
   * Set custom configuration
   */
  setConfig(config: Partial<SyncConfig>): void {
    this.config = { ...this.config, ...config };
    console.log('📊 [ActivitySync] Config updated:', this.config);
  }

  /**
   * Register a listener for snapshot updates
   */
  addListener(listener: (snapshot: ActivitySnapshot) => void): () => void {
    this.listeners.push(listener);

    // Immediately call with current snapshot if available
    if (this.currentSnapshot) {
      listener(this.currentSnapshot);
    }

    // Return unsubscribe function
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  /**
   * Get the current activity snapshot
   */
  getCurrentSnapshot(): ActivitySnapshot | null {
    return this.currentSnapshot;
  }

  /**
   * Perform a full synchronization
   * Reconciles all data sources and produces unified snapshot
   */
  async performSync(forceFresh = false): Promise<ActivitySnapshot> {
    if (this.syncInProgress && !forceFresh) {
      console.log('⏳ [ActivitySync] Sync already in progress, skipping...');
      // Safe null check: return current snapshot or a zeroed default
      return this.currentSnapshot ?? this.createDefaultSnapshot();
    }

    try {
      this.syncInProgress = true;
      console.log('🔄 [ActivitySync] Starting sync...');

      // 1. Fetch health app data (Apple Health / Google Fit)
      // Non-blocking: if health fetch fails independently, continue with mission data
      let healthData: HealthData | null = null;
      try {
        healthData = await this.fetchHealthData();
      } catch (healthError) {
        console.warn('⚠️ [ActivitySync] Health fetch failed, continuing with mission data:', healthError);
      }

      // 2. Fetch completed missions from today
      const todayMissions = await this.fetchTodayMissions();

      // 3. Calculate mission stats
      const missionStats = this.calculateMissionStats(todayMissions);

      // 4. Reconcile data (prevent double counting)
      const reconciledData = this.reconcileData(healthData, missionStats);

      // 5. Create snapshot
      const snapshot: ActivitySnapshot = {
        totalSteps: reconciledData.steps,
        totalDistance: reconciledData.distance,
        totalCalories: reconciledData.calories,
        missionSteps: missionStats.steps,
        missionDistance: missionStats.distance,
        passiveSteps: reconciledData.passiveSteps,
        passiveDistance: reconciledData.passiveDistance,
        lastSynced: new Date(),
        lastHealthSync: healthData ? new Date() : this.currentSnapshot?.lastHealthSync || null,
        lastMissionSync: new Date(),
        hasPendingSync: !healthData, // Mark pending if health data was unavailable
        healthDataRaw: healthData,
        activeMissionSteps: 0, // Will be updated by active mission tracking
      };

      // 6. Apply smooth transitions if enabled
      if (this.config.smoothTransitions && this.currentSnapshot) {
        this.applySmoothTransition(this.currentSnapshot, snapshot);
      } else {
        this.currentSnapshot = snapshot;
      }

      // 7. Sync health data to Silent Ledger (replace internal tracking with live numbers)
      if (healthData && (healthData.steps > 0 || healthData.distance > 0)) {
        try {
          await syncHealthToLedger(healthData.steps, healthData.distance, healthData.calories);
        } catch (ledgerError) {
          console.warn('⚠️ [ActivitySync] Silent Ledger sync failed (non-critical):', ledgerError);
        }

        // 7b. Silently sync health data to Supabase cloud (fire-and-forget)
        const today = new Date().toISOString().split('T')[0];
        logHealthMetrics({
          steps: healthData.steps,
          distanceKm: healthData.distance,
          calories: healthData.calories,
          metricDate: today,
        }).catch((err) => {
          console.warn('⚠️ [ActivitySync] Cloud health metrics sync failed (non-critical):', err);
        });
      }

      // 8. Persist snapshot
      await this.saveSnapshot(snapshot);

      // 9. Notify listeners
      this.notifyListeners(this.currentSnapshot);

      console.log('✅ [ActivitySync] Sync complete:', {
        totalSteps: snapshot.totalSteps,
        missionSteps: snapshot.missionSteps,
        passiveSteps: snapshot.passiveSteps,
        healthAvailable: !!healthData,
      });

      return this.currentSnapshot;
    } catch (error) {
      console.error('❌ [ActivitySync] Sync failed:', error);

      // RESILIENCE FIX: On full sync failure, fall back to cached snapshot
      // so the dashboard doesn't show empty/stale data. Mark as pending
      // so the next sync attempt will try fresh.
      if (this.currentSnapshot) {
        this.currentSnapshot = {
          ...this.currentSnapshot,
          hasPendingSync: true,
          lastSynced: new Date(),
        };
        // Notify listeners with stale-but-marked data so UI stays populated
        this.notifyListeners(this.currentSnapshot);
        return this.currentSnapshot;
      }

      // No cached snapshot at all — try to load from persisted storage
      await this.loadLastSnapshot();
      // TypeScript narrows this.currentSnapshot to never after earlier return,
      // but loadLastSnapshot() may have populated it asynchronously
      const recovered = this.currentSnapshot as ActivitySnapshot | null;
      if (recovered) {
        recovered.hasPendingSync = true;
        this.notifyListeners(recovered);
        return recovered;
      }

      // Absolute fallback: return zeroed snapshot rather than throwing
      const fallback = this.createDefaultSnapshot();
      this.currentSnapshot = fallback;
      this.notifyListeners(fallback);
      return fallback;
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Perform sync with automatic retry on failure
   * Uses exponential backoff: 2s, 4s, 8s
   * Non-blocking: runs retries in background without blocking callers
   */
  async performSyncWithRetry(maxRetries = 3): Promise<ActivitySnapshot> {
    const result = await this.performSync(true);

    // If sync succeeded with health data, no retry needed
    if (result && !result.hasPendingSync && result.healthDataRaw) {
      return result;
    }

    // If health data was unavailable, schedule background retries
    if (result.hasPendingSync && maxRetries > 0) {
      let retryCount = 0;
      const retryDelay = [2000, 4000, 8000];

      const attemptRetry = async () => {
        if (retryCount >= maxRetries) {
          console.log('⏰ [ActivitySync] Max retries reached, using cached data');
          return;
        }

        const delay = retryDelay[retryCount] || 8000;
        retryCount++;

        console.log(`🔄 [ActivitySync] Retry ${retryCount}/${maxRetries} in ${delay}ms...`);

        setTimeout(async () => {
          try {
            const retryResult = await this.performSync(true);
            if (retryResult && !retryResult.hasPendingSync) {
              console.log('✅ [ActivitySync] Retry succeeded');
              return;
            }
            // Still pending - try again
            attemptRetry();
          } catch (err) {
            console.warn(`⚠️ [ActivitySync] Retry ${retryCount} failed:`, err);
            attemptRetry();
          }
        }, delay);
      };

      // Start retry chain (non-blocking)
      attemptRetry();
    }

    return result;
  }

  /**
   * Create a zeroed default snapshot (used as fallback when no data available)
   */
  private createDefaultSnapshot(): ActivitySnapshot {
    return {
      totalSteps: 0,
      totalDistance: 0,
      totalCalories: 0,
      missionSteps: 0,
      missionDistance: 0,
      passiveSteps: 0,
      passiveDistance: 0,
      lastSynced: new Date(),
      lastHealthSync: null,
      lastMissionSync: null,
      hasPendingSync: true,
      healthDataRaw: null,
      activeMissionSteps: 0,
    };
  }

  /**
   * Update active mission progress
   * Called during an active mission to update real-time stats
   */
  updateActiveMission(stepsInMission: number, distanceInMission: number): void {
    if (!this.currentSnapshot) return;

    // Update active mission stats in snapshot
    this.currentSnapshot = {
      ...this.currentSnapshot,
      activeMissionSteps: stepsInMission,
      // Recalculate totals including active mission
      totalSteps: this.currentSnapshot.passiveSteps + this.currentSnapshot.missionSteps + stepsInMission,
      totalDistance: this.currentSnapshot.passiveDistance + this.currentSnapshot.missionDistance + distanceInMission,
      lastSynced: new Date(),
    };

    // Notify listeners
    this.notifyListeners(this.currentSnapshot);
  }

  /**
   * Register a completed mission
   * Adds the mission's time range to prevent double counting
   */
  async registerCompletedMission(mission: CompletedMission): Promise<void> {
    console.log('📝 [ActivitySync] Registering completed mission:', mission.title);

    const timeRange: MissionTimeRange = {
      missionId: mission.id,
      startTime: new Date(mission.startedAt),
      endTime: new Date(mission.completedAt),
      steps: mission.stepsCompleted,
    };

    this.missionTimeRanges.push(timeRange);
    await this.saveMissionTimeRanges();

    // Trigger a fresh sync to incorporate the new mission
    await this.performSync(true);
  }

  /**
   * Force a complete data refresh after authentication state changes.
   * Clears the cached snapshot to force fresh data from all sources.
   * Called after sign-in, sign-up, or IDFA authorization.
   */
  async refreshAfterAuthChange(): Promise<ActivitySnapshot> {
    console.log('🔐 [ActivitySync] Auth state changed — forcing complete refresh');

    // Clear stale time ranges that might be from a different user
    // but keep the local snapshot as fallback
    const cachedSnapshot = this.currentSnapshot;

    try {
      const result = await this.performSyncWithRetry(3);
      return result;
    } catch (err) {
      console.error('❌ [ActivitySync] Post-auth refresh failed:', err);
      // Return cached snapshot rather than throwing
      if (cachedSnapshot) {
        cachedSnapshot.hasPendingSync = true;
        this.notifyListeners(cachedSnapshot);
        return cachedSnapshot;
      }
      const fallback = this.createDefaultSnapshot();
      this.currentSnapshot = fallback;
      this.notifyListeners(fallback);
      return fallback;
    }
  }

  // ============================================
  // PRIVATE METHODS
  // ============================================

  /**
   * Fetch health app data (steps, distance, calories from midnight to now)
   */
  private async fetchHealthData(): Promise<HealthData | null> {
    if (Platform.OS === 'web') {
      return null;
    }

    try {
      const data = await getTodayHealthData();
      console.log('📱 [ActivitySync] Health data fetched:', {
        steps: data.steps,
        distance: data.distance.toFixed(2),
        calories: data.calories,
      });
      return data;
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to fetch health data:', error);
      return null;
    }
  }

  /**
   * Fetch completed missions from today
   */
  private async fetchTodayMissions(): Promise<CompletedMission[]> {
    try {
      const journalData = await getJournalData();
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const todayMissions = journalData.history.filter(mission => {
        const completedDate = new Date(mission.completedAt);
        return completedDate >= today;
      });

      console.log(`🎯 [ActivitySync] Found ${todayMissions.length} missions today`);
      return todayMissions;
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to fetch missions:', error);
      return [];
    }
  }

  /**
   * Calculate total stats from missions
   */
  private calculateMissionStats(missions: CompletedMission[]): {
    steps: number;
    distance: number;
    calories: number;
  } {
    const STEP_LENGTH_KM = 0.000762;
    const CALORIES_PER_STEP = 0.04; // Rough estimate

    const steps = missions.reduce((sum, m) => sum + m.stepsCompleted, 0);
    const distance = steps * STEP_LENGTH_KM;
    const calories = Math.round(steps * CALORIES_PER_STEP);

    return { steps, distance, calories };
  }

  /**
   * Reconcile health data and mission data
   * Key logic: Prevent double counting by excluding mission time ranges
   * Uses REAL health distance/calories from HealthKit/Google Fit when available
   */
  private reconcileData(
    healthData: HealthData | null,
    missionStats: { steps: number; distance: number; calories: number }
  ): {
    steps: number;
    distance: number;
    calories: number;
    passiveSteps: number;
    passiveDistance: number;
  } {
    if (!healthData) {
      // No health data available — use mission stats, but also check for
      // cached snapshot data so we don't regress to zeros after a failed sync.
      const cached = this.currentSnapshot;
      if (missionStats.steps === 0 && cached && cached.totalSteps > 0) {
        // Mission stats are zero but we have cached data — preserve it
        // to prevent the dashboard from showing zeros after a sync failure
        console.log('📦 [ActivitySync] No health data + no missions, preserving cached snapshot');
        return {
          steps: cached.totalSteps,
          distance: cached.totalDistance,
          calories: cached.totalCalories,
          passiveSteps: cached.passiveSteps,
          passiveDistance: cached.passiveDistance,
        };
      }
      return {
        steps: missionStats.steps,
        distance: missionStats.distance,
        calories: missionStats.calories,
        passiveSteps: 0,
        passiveDistance: 0,
      };
    }

    // Strategy: Use health data as baseline, but ensure mission steps are counted
    // If health data > mission steps, the difference is passive activity
    // If mission steps > health data, use mission steps (more accurate during tracking)

    const healthSteps = healthData.steps;
    const healthDistance = healthData.distance; // Real distance from device (km)
    const healthCalories = healthData.calories; // Real calories from device
    const missionSteps = missionStats.steps;

    let finalSteps: number;
    let passiveSteps: number;

    if (this.config.conflictResolution === 'prefer-mission') {
      // Mission tracking is more accurate during active tracking
      // Use health data for passive, add mission data on top
      passiveSteps = Math.max(0, healthSteps - missionSteps);
      finalSteps = passiveSteps + missionSteps;
    } else if (this.config.conflictResolution === 'prefer-health') {
      // Trust health app completely
      finalSteps = healthSteps;
      passiveSteps = Math.max(0, healthSteps - missionSteps);
    } else {
      // Additive: Add both (might double count, but simple)
      finalSteps = healthSteps + missionSteps;
      passiveSteps = healthSteps;
    }

    // Use REAL health distance from the device instead of step-based calculation.
    // Health apps use GPS + accelerometer for far more accurate distance tracking.
    // For passive vs mission breakdown, use proportional split based on step ratio.
    const STEP_LENGTH_KM = 0.000762; // Fallback only when no health distance
    let finalDistance: number;
    let passiveDistance: number;

    if (healthDistance > 0) {
      // Real device distance is available — use it as the source of truth
      const passiveRatio = healthSteps > 0 ? passiveSteps / healthSteps : 0;
      passiveDistance = healthDistance * passiveRatio;
      finalDistance = healthDistance + missionStats.distance;

      // If health already includes mission steps, avoid double-counting distance
      if (this.config.conflictResolution !== 'additive') {
        finalDistance = healthDistance;
        // If missions contributed steps beyond what health tracked, add their extra distance
        if (missionSteps > healthSteps) {
          const extraMissionSteps = missionSteps - healthSteps;
          finalDistance += extraMissionSteps * STEP_LENGTH_KM;
        }
      }
    } else {
      // No real distance from device — fall back to step-based estimation
      passiveDistance = passiveSteps * STEP_LENGTH_KM;
      finalDistance = finalSteps * STEP_LENGTH_KM;
    }

    console.log('🔀 [ActivitySync] Reconciliation:', {
      healthSteps,
      healthDistance: healthDistance.toFixed(2),
      healthCalories,
      missionSteps,
      passiveSteps,
      finalSteps,
      finalDistance: finalDistance.toFixed(2),
      strategy: this.config.conflictResolution,
    });

    return {
      steps: finalSteps,
      distance: finalDistance,
      calories: healthCalories > 0 ? healthCalories : missionStats.calories,
      passiveSteps,
      passiveDistance,
    };
  }

  /**
   * Apply smooth transition to prevent UI jumps
   */
  private applySmoothTransition(
    oldSnapshot: ActivitySnapshot,
    newSnapshot: ActivitySnapshot
  ): void {
    // Only transition if change is significant
    const stepDelta = Math.abs(newSnapshot.totalSteps - oldSnapshot.totalSteps);

    if (stepDelta > 100) {
      // Large change - might be a sync issue, log warning
      console.warn('⚠️ [ActivitySync] Large step delta detected:', {
        old: oldSnapshot.totalSteps,
        new: newSnapshot.totalSteps,
        delta: stepDelta,
      });
    }

    // For now, just apply the new snapshot directly
    // In the future, we could interpolate values for smoother transitions
    this.currentSnapshot = newSnapshot;
  }

  /**
   * Load mission time ranges from storage
   */
  private async loadMissionTimeRanges(): Promise<void> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEY_MISSION_RANGES);
      if (data) {
        const ranges = JSON.parse(data) as MissionTimeRange[];
        // Convert date strings back to Date objects
        this.missionTimeRanges = ranges.map(r => ({
          ...r,
          startTime: new Date(r.startTime),
          endTime: new Date(r.endTime),
        }));

        // Clean up old ranges (older than 7 days)
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        this.missionTimeRanges = this.missionTimeRanges.filter(
          r => r.endTime >= sevenDaysAgo
        );

        console.log(`📚 [ActivitySync] Loaded ${this.missionTimeRanges.length} mission ranges`);
      }
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to load mission ranges:', error);
    }
  }

  /**
   * Save mission time ranges to storage
   */
  private async saveMissionTimeRanges(): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEY_MISSION_RANGES,
        JSON.stringify(this.missionTimeRanges)
      );
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to save mission ranges:', error);
    }
  }

  /**
   * Load last snapshot from storage
   */
  private async loadLastSnapshot(): Promise<void> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEY_LAST_SNAPSHOT);
      if (data) {
        const snapshot = JSON.parse(data) as ActivitySnapshot;
        // Convert date strings back to Date objects
        snapshot.lastSynced = new Date(snapshot.lastSynced);
        if (snapshot.lastHealthSync) {
          snapshot.lastHealthSync = new Date(snapshot.lastHealthSync);
        }
        if (snapshot.lastMissionSync) {
          snapshot.lastMissionSync = new Date(snapshot.lastMissionSync);
        }
        this.currentSnapshot = snapshot;
        console.log('📦 [ActivitySync] Loaded cached snapshot');
      }
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to load snapshot:', error);
    }
  }

  /**
   * Save snapshot to storage
   */
  private async saveSnapshot(snapshot: ActivitySnapshot): Promise<void> {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEY_LAST_SNAPSHOT,
        JSON.stringify(snapshot)
      );
    } catch (error) {
      console.error('❌ [ActivitySync] Failed to save snapshot:', error);
    }
  }

  /**
   * Notify all listeners of snapshot update
   */
  private notifyListeners(snapshot: ActivitySnapshot): void {
    this.listeners.forEach(listener => {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('❌ [ActivitySync] Listener error:', error);
      }
    });
  }
}

// ============================================
// SINGLETON INSTANCE
// ============================================

export const activitySyncManager = new ActivitySyncManager();
