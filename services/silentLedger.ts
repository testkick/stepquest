/**
 * Silent Ledger - Local-first tracking service
 *
 * Begins logging steps, scans, and quest progress immediately
 * using an anonymous session with AsyncStorage.
 * Retroactively merges all data when user signs up.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { getCachedIDFA } from '@/services/idfaService';

// Storage keys for silent ledger
const LEDGER_KEYS = {
  SESSION_LOG: '@silentledger/session_log',
  STEP_LOG: '@silentledger/step_log',
  SCAN_LOG: '@silentledger/scan_log',
  QUEST_LOG: '@silentledger/quest_log',
  CREATED_AT: '@silentledger/created_at',
  NEEDS_PROFILE_SETUP: '@silentledger/needs_profile_setup',
  HEALTH_SYNC: '@silentledger/health_sync',
} as const;

export interface LedgerEntry {
  timestamp: string;
  type: 'steps' | 'scan' | 'quest_start' | 'quest_complete' | 'session_start';
  data: Record<string, unknown>;
  deviceId: string;
  /** IDFA when ATT authorized — primary persistent identifier */
  idfa?: string | null;
}

export interface SilentLedgerStats {
  totalSteps: number;
  totalScans: number;
  totalQuests: number;
  sessionsStarted: number;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
}

/**
 * Initialize a silent ledger session on app startup
 */
export const initializeSilentLedger = async (): Promise<void> => {
  try {
    const deviceId = await getAnonymousDeviceId();
    const existingCreatedAt = await AsyncStorage.getItem(LEDGER_KEYS.CREATED_AT);

    if (!existingCreatedAt) {
      await AsyncStorage.setItem(LEDGER_KEYS.CREATED_AT, new Date().toISOString());
    }

    // Log session start (include IDFA if cached)
    const idfa = getCachedIDFA();
    await logLedgerEntry({
      timestamp: new Date().toISOString(),
      type: 'session_start',
      data: { platform: 'mobile' },
      deviceId,
      idfa: idfa || null,
    });
  } catch (error) {
    console.error('Failed to initialize silent ledger:', error);
  }
};

/**
 * Log an entry to the silent ledger
 */
export const logLedgerEntry = async (entry: LedgerEntry): Promise<void> => {
  try {
    const existing = await AsyncStorage.getItem(LEDGER_KEYS.SESSION_LOG);
    const log: LedgerEntry[] = existing ? JSON.parse(existing) : [];

    // Keep last 500 entries to prevent storage bloat
    if (log.length >= 500) {
      log.splice(0, log.length - 499);
    }

    log.push(entry);
    await AsyncStorage.setItem(LEDGER_KEYS.SESSION_LOG, JSON.stringify(log));
  } catch (error) {
    console.error('Failed to log ledger entry:', error);
  }
};

/**
 * Log step activity
 */
export const logSteps = async (steps: number): Promise<void> => {
  try {
    const deviceId = await getAnonymousDeviceId();
    const idfa = getCachedIDFA();
    const existing = await AsyncStorage.getItem(LEDGER_KEYS.STEP_LOG);
    const stepLog = existing ? JSON.parse(existing) : { total: 0, entries: [] };

    stepLog.total += steps;
    stepLog.entries.push({
      steps,
      timestamp: new Date().toISOString(),
    });

    // Keep last 100 step entries
    if (stepLog.entries.length > 100) {
      stepLog.entries = stepLog.entries.slice(-100);
    }

    await AsyncStorage.setItem(LEDGER_KEYS.STEP_LOG, JSON.stringify(stepLog));

    await logLedgerEntry({
      timestamp: new Date().toISOString(),
      type: 'steps',
      data: { steps, cumulative: stepLog.total },
      deviceId,
      idfa: idfa || null,
    });
  } catch (error) {
    console.error('Failed to log steps:', error);
  }
};

/**
 * Log a scan event
 */
export const logScan = async (latitude: number, longitude: number): Promise<void> => {
  try {
    const deviceId = await getAnonymousDeviceId();
    const idfa = getCachedIDFA();
    const existing = await AsyncStorage.getItem(LEDGER_KEYS.SCAN_LOG);
    const scanLog = existing ? JSON.parse(existing) : { total: 0, locations: [] };

    scanLog.total += 1;
    scanLog.locations.push({
      latitude,
      longitude,
      timestamp: new Date().toISOString(),
    });

    await AsyncStorage.setItem(LEDGER_KEYS.SCAN_LOG, JSON.stringify(scanLog));

    await logLedgerEntry({
      timestamp: new Date().toISOString(),
      type: 'scan',
      data: { latitude, longitude, scanNumber: scanLog.total },
      deviceId,
      idfa: idfa || null,
    });
  } catch (error) {
    console.error('Failed to log scan:', error);
  }
};

/**
 * Get silent ledger statistics.
 * When health data has been synced from the device, uses the official
 * system numbers instead of internal tracking values.
 */
export const getLedgerStats = async (): Promise<SilentLedgerStats> => {
  try {
    const [sessionLogStr, stepLogStr, scanLogStr, createdAt, healthSyncStr] = await Promise.all([
      AsyncStorage.getItem(LEDGER_KEYS.SESSION_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.STEP_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.SCAN_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.CREATED_AT),
      AsyncStorage.getItem(LEDGER_KEYS.HEALTH_SYNC),
    ]);

    const sessionLog: LedgerEntry[] = sessionLogStr ? JSON.parse(sessionLogStr) : [];
    const stepLog = stepLogStr ? JSON.parse(stepLogStr) : { total: 0, entries: [] };
    const scanLog = scanLogStr ? JSON.parse(scanLogStr) : { total: 0, locations: [] };
    const healthSync = healthSyncStr ? JSON.parse(healthSyncStr) : null;

    const sessions = sessionLog.filter(e => e.type === 'session_start').length;
    const quests = sessionLog.filter(e => e.type === 'quest_complete').length;

    const lastEntry = sessionLog[sessionLog.length - 1];

    // Prefer official device health data when available (synced from HealthKit/Google Fit)
    let totalSteps = stepLog.total || 0;
    if (healthSync?.entries?.length > 0) {
      const today = new Date().toISOString().split('T')[0];
      const todayHealthEntry = healthSync.entries.find(
        (e: { date: string }) => e.date === today
      );
      if (todayHealthEntry && todayHealthEntry.steps > 0) {
        totalSteps = todayHealthEntry.steps;
      }
    }

    return {
      totalSteps,
      totalScans: scanLog.total || 0,
      totalQuests: quests,
      sessionsStarted: sessions,
      firstActivityAt: createdAt,
      lastActivityAt: lastEntry?.timestamp || null,
    };
  } catch (error) {
    console.error('Failed to get ledger stats:', error);
    return {
      totalSteps: 0,
      totalScans: 0,
      totalQuests: 0,
      sessionsStarted: 0,
      firstActivityAt: null,
      lastActivityAt: null,
    };
  }
};

/**
 * Mark that user needs profile setup (after sign-up)
 */
export const setNeedsProfileSetup = async (needs: boolean): Promise<void> => {
  try {
    await AsyncStorage.setItem(LEDGER_KEYS.NEEDS_PROFILE_SETUP, JSON.stringify(needs));
  } catch (error) {
    console.error('Failed to set needs profile setup:', error);
  }
};

/**
 * Check if user needs profile setup
 */
export const getNeedsProfileSetup = async (): Promise<boolean> => {
  try {
    const value = await AsyncStorage.getItem(LEDGER_KEYS.NEEDS_PROFILE_SETUP);
    return value ? JSON.parse(value) : false;
  } catch {
    return false;
  }
};

/**
 * Sync official device health data into the Silent Ledger.
 * Called by activitySyncManager after successfully reading from HealthKit/Google Fit.
 * Replaces internal step tracking with authoritative system health numbers.
 */
export const syncHealthToLedger = async (
  steps: number,
  distanceKm: number,
  calories: number
): Promise<void> => {
  try {
    const now = new Date().toISOString();
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

    const existingStr = await AsyncStorage.getItem(LEDGER_KEYS.HEALTH_SYNC);
    const healthSync = existingStr ? JSON.parse(existingStr) : { lastDate: null, entries: [] };

    // Attach IDFA if available (primary persistent identifier when authorized)
    const idfa = getCachedIDFA();

    // Update today's health sync record (replace, don't accumulate)
    const todayEntry = {
      date: today,
      steps,
      distanceKm,
      calories,
      syncedAt: now,
      idfa: idfa || null,
    };

    // Replace or add today's entry
    const existingIndex = healthSync.entries.findIndex(
      (e: { date: string }) => e.date === today
    );
    if (existingIndex >= 0) {
      healthSync.entries[existingIndex] = todayEntry;
    } else {
      healthSync.entries.push(todayEntry);
    }

    // Keep last 30 days of health sync entries
    if (healthSync.entries.length > 30) {
      healthSync.entries = healthSync.entries.slice(-30);
    }

    healthSync.lastDate = today;
    healthSync.lastSyncedAt = now;

    await AsyncStorage.setItem(LEDGER_KEYS.HEALTH_SYNC, JSON.stringify(healthSync));

    // Also update the step log to reflect the official device numbers
    // This replaces any internal tracking with the authoritative health data
    const stepLogStr = await AsyncStorage.getItem(LEDGER_KEYS.STEP_LOG);
    const stepLog = stepLogStr ? JSON.parse(stepLogStr) : { total: 0, entries: [] };

    // Replace today's cumulative total with official device steps
    stepLog.total = steps;
    stepLog.healthSynced = true;
    stepLog.lastHealthSync = now;

    await AsyncStorage.setItem(LEDGER_KEYS.STEP_LOG, JSON.stringify(stepLog));

    console.log(`✅ [SilentLedger] Health data synced: ${steps} steps, ${distanceKm.toFixed(2)}km, ${calories} cal`);
  } catch (error) {
    console.error('Failed to sync health data to ledger:', error);
  }
};

/**
 * Get all silent ledger data for merge on sign-up.
 * Includes official device health sync data when available.
 */
export const getAllLedgerData = async (): Promise<{
  sessionLog: LedgerEntry[];
  stepLog: { total: number; entries: Array<{ steps: number; timestamp: string }> };
  scanLog: { total: number; locations: Array<{ latitude: number; longitude: number; timestamp: string }> };
  healthSync: { lastDate: string | null; entries: Array<{ date: string; steps: number; distanceKm: number; calories: number; syncedAt: string }> } | null;
  createdAt: string | null;
}> => {
  try {
    const [sessionLogStr, stepLogStr, scanLogStr, createdAt, healthSyncStr] = await Promise.all([
      AsyncStorage.getItem(LEDGER_KEYS.SESSION_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.STEP_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.SCAN_LOG),
      AsyncStorage.getItem(LEDGER_KEYS.CREATED_AT),
      AsyncStorage.getItem(LEDGER_KEYS.HEALTH_SYNC),
    ]);

    return {
      sessionLog: sessionLogStr ? JSON.parse(sessionLogStr) : [],
      stepLog: stepLogStr ? JSON.parse(stepLogStr) : { total: 0, entries: [] },
      scanLog: scanLogStr ? JSON.parse(scanLogStr) : { total: 0, locations: [] },
      healthSync: healthSyncStr ? JSON.parse(healthSyncStr) : null,
      createdAt,
    };
  } catch (error) {
    console.error('Failed to get all ledger data:', error);
    return {
      sessionLog: [],
      stepLog: { total: 0, entries: [] },
      scanLog: { total: 0, locations: [] },
      healthSync: null,
      createdAt: null,
    };
  }
};
