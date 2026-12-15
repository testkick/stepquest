/**
 * Telemetry Service for Stepquest
 * Bulletproof event logging with retry logic and offline queueing
 * Ensures no user interaction is ever lost
 *
 * ============================================================================
 * DATA CAPTURED PER SCAN EVENT:
 * ============================================================================
 * - user_id: Authenticated user ID (null for guests)
 * - device_id: Anonymous Device UUID (always present)
 * - idfa: Apple IDFA (if ATT permission granted)
 * - latitude/longitude: GPS coordinates
 * - location_context: Human-readable location name
 * - accuracy: GPS accuracy in meters
 * - scanned_at: Precise timestamp of scan
 * ============================================================================
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { getEnvVar } from '@/utils/envConfig';
import { getIDFAStatus, getCachedIDFA } from '@/services/idfaService';

// Storage keys for offline queue
const TELEMETRY_QUEUE_KEY = '@stepquest/telemetry_queue';

// ============================================
// TYPES
// ============================================

export interface ScanEvent {
  latitude: number;
  longitude: number;
  locationContext: string | null;
  accuracy: number | null;
  scannedAt: string; // ISO 8601 timestamp
  deviceId: string;
  userId?: string; // Present for authenticated users
  idfa?: string | null; // Apple IDFA (if ATT permission granted)
}

interface QueuedEvent {
  type: 'scan';
  data: ScanEvent;
  attempts: number;
  queuedAt: string;
}

// ============================================
// OFFLINE QUEUE MANAGEMENT
// ============================================

/**
 * Get all queued events from local storage
 */
const getQueuedEvents = async (): Promise<QueuedEvent[]> => {
  try {
    const data = await AsyncStorage.getItem(TELEMETRY_QUEUE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.error('Failed to load telemetry queue:', error);
    return [];
  }
};

/**
 * Save queued events to local storage
 */
const saveQueuedEvents = async (events: QueuedEvent[]): Promise<void> => {
  try {
    await AsyncStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify(events));
  } catch (error) {
    console.error('Failed to save telemetry queue:', error);
  }
};

/**
 * Add an event to the offline queue
 */
const queueEvent = async (type: 'scan', data: ScanEvent): Promise<void> => {
  const queuedEvent: QueuedEvent = {
    type,
    data,
    attempts: 0,
    queuedAt: new Date().toISOString(),
  };

  const queue = await getQueuedEvents();
  queue.push(queuedEvent);
  await saveQueuedEvents(queue);
  if (__DEV__) { console.log('Event queued for later (offline). Queue size:', queue.length); }
};

/**
 * Remove an event from the queue
 */
const removeFromQueue = async (event: QueuedEvent): Promise<void> => {
  const queue = await getQueuedEvents();
  const filtered = queue.filter((e) => e.queuedAt !== event.queuedAt);
  await saveQueuedEvents(filtered);
};

// ============================================
// SCAN EVENT LOGGING
// ============================================

/**
 * Log a scan event to Supabase with retry logic (ANONYMOUS CLOUD BACKUP ENABLED)
 * Works for both authenticated users AND anonymous guests
 * @param event Scan event data
 * @param attempt Current retry attempt (internal use)
 */
const logScanEventToCloud = async (
  event: ScanEvent,
  attempt: number = 0
): Promise<boolean> => {
  const MAX_RETRIES = 3;
  const RETRY_DELAYS = [1000, 3000, 5000]; // ms

  try {
    const supabaseUrl = getEnvVar('EXPO_PUBLIC_API_URL');
    const supabaseKey = getEnvVar('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY');

    if (__DEV__) {
      console.log('Telemetry upload attempt:', attempt + 1, 'user:', event.userId || 'anonymous');
    }

    if (!event.deviceId) {
      console.error('CRITICAL: device_id is missing! Cannot log scan event.');
      return false;
    }

    const { error } = await db.from('scan_history').insert({
      user_id: event.userId || null, // Can be null for anonymous backups
      device_id: event.deviceId, // REQUIRED for anonymous backup
      idfa: event.idfa || null, // Apple IDFA (if ATT permission granted)
      latitude: event.latitude,
      longitude: event.longitude,
      location_context: event.locationContext,
      accuracy: event.accuracy,
      scanned_at: event.scannedAt,
    });

    if (error) {
      console.error('Supabase insert error (scan_history):', error.message, error.code);
      throw error;
    }

    if (__DEV__) {
      console.log('Scan event logged to cloud:', event.locationContext || 'Unknown location');
    }

    return true;
  } catch (error: any) {
    console.error(`Failed to log scan event (attempt ${attempt + 1}/${MAX_RETRIES + 1}):`, error.message || error);

    // Retry with exponential backoff
    if (attempt < MAX_RETRIES) {
      const delay = RETRY_DELAYS[attempt];
      if (__DEV__) { console.log(`Retrying in ${delay}ms... (attempt ${attempt + 2}/${MAX_RETRIES + 1})`); }
      await new Promise((resolve) => setTimeout(resolve, delay));
      return logScanEventToCloud(event, attempt + 1);
    }

    // Max retries exhausted - return failure
    console.error('Telemetry failure: Max retries exhausted. Event will be queued for later sync.');
    return false;
  }
};

/**
 * Log a scan event - bulletproof logging with offline queue fallback
 * This function NEVER fails the user experience
 *
 * @param coords GPS coordinates
 * @param locationContext Human-readable location name
 * @param accuracy GPS accuracy in meters
 */
export const logScanEvent = async (
  coords: { latitude: number; longitude: number },
  locationContext: string | null = null,
  accuracy: number | null = null
): Promise<void> => {
  try {
    if (__DEV__) { console.log('Scan event - telemetry capture starting'); }

    // Get user ID (if authenticated)
    const { data: { user } } = await supabase.auth.getUser();
    const userId = user?.id;

    // Get device ID
    const deviceId = await getAnonymousDeviceId();

    if (!deviceId) {
      console.error('CRITICAL: Failed to get device ID! Scan cannot be logged.');
      return;
    }

    // Capture IDFA (Apple Identifier for Advertisers)
    // Prefer the cached IDFA for instant access; fall back to live check
    let idfa: string | null = getCachedIDFA();
    if (!idfa) {
      try {
        const idfaResult = await getIDFAStatus();
        idfa = idfaResult.idfa;
      } catch (idfaError) {
        if (__DEV__) { console.warn('IDFA capture failed (non-critical):', idfaError); }
      }
    }

    // Create event payload with IDFA
    const event: ScanEvent = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      locationContext,
      accuracy,
      scannedAt: new Date().toISOString(),
      deviceId,
      userId,
      idfa, // Include IDFA in the event
    };

    // Attempt immediate cloud upload
    const success = await logScanEventToCloud(event);

    if (!success) {
      // Cloud upload failed - queue for later
      if (__DEV__) { console.warn('Cloud upload failed. Queueing event for later sync.'); }
      await queueEvent('scan', event);
    }

    // Process any queued events in the background (fire-and-forget)
    processQueue().catch((err) => {
      if (__DEV__) { console.warn('Background queue processing failed:', err); }
    });
  } catch (error: any) {
    console.error('Critical error in logScanEvent:', error.message || error);
    // Even if everything fails, we don't throw - silent failure for UX
  }
};

// ============================================
// QUEUE PROCESSING
// ============================================

/**
 * Process all queued events and sync to cloud
 * Called automatically after successful scan logging
 */
export const processQueue = async (): Promise<void> => {
  const queue = await getQueuedEvents();

  if (queue.length === 0) {
    return;
  }

  if (__DEV__) { console.log(`Processing ${queue.length} queued telemetry events...`); }

  for (const queuedEvent of queue) {
    try {
      // Try to upload to cloud
      const success = await logScanEventToCloud(queuedEvent.data);

      if (success) {
        // Remove from queue on success
        await removeFromQueue(queuedEvent);
        if (__DEV__) { console.log('Queued event synced and removed from queue'); }
      } else {
        // Increment attempt counter
        queuedEvent.attempts += 1;

        // If too many attempts, discard the event
        if (queuedEvent.attempts > 10) {
          if (__DEV__) { console.warn(`Discarding event after ${queuedEvent.attempts} attempts`); }
          await removeFromQueue(queuedEvent);
        }
      }
    } catch (error) {
      console.error('Error processing queued event:', error);
      // Continue processing other events
    }
  }

  if (__DEV__) { console.log('Queue processing complete'); }
};

/**
 * Get the number of queued events (for diagnostics)
 */
export const getQueueSize = async (): Promise<number> => {
  const queue = await getQueuedEvents();
  return queue.length;
};

/**
 * Clear all queued events (for testing/reset)
 */
export const clearQueue = async (): Promise<void> => {
  await AsyncStorage.removeItem(TELEMETRY_QUEUE_KEY);
  if (__DEV__) { console.log('Telemetry queue cleared'); }
};

// ============================================
// GUEST-TO-CLOUD SCAN SYNC
// ============================================

/**
 * Migrate all local scan history to cloud after user signs in
 * Called by the legacy sync system after successful authentication
 *
 * @param userId Authenticated user ID
 */
export const syncGuestScansToCloud = async (userId: string): Promise<number> => {
  try {
    const queue = await getQueuedEvents();
    const scanEvents = queue.filter((e) => e.type === 'scan');

    if (scanEvents.length === 0) {
      if (__DEV__) { console.log('No guest scans to sync'); }
      return 0;
    }

    if (__DEV__) { console.log(`Syncing ${scanEvents.length} guest scans to cloud...`); }

    let syncedCount = 0;

    for (const queuedEvent of scanEvents) {
      try {
        // Update event with authenticated user ID
        const event: ScanEvent = {
          ...queuedEvent.data,
          userId, // Associate with authenticated user
        };

        const success = await logScanEventToCloud(event);

        if (success) {
          await removeFromQueue(queuedEvent);
          syncedCount++;
        }
      } catch (error) {
        console.error('Failed to sync guest scan:', error);
        // Continue with other scans
      }
    }

    if (__DEV__) { console.log(`Synced ${syncedCount}/${scanEvents.length} guest scans to cloud`); }
    return syncedCount;
  } catch (error) {
    console.error('Error syncing guest scans:', error);
    return 0;
  }
};

/**
 * Check if there are queued scans waiting to be synced
 */
export const hasQueuedScans = async (): Promise<boolean> => {
  const queue = await getQueuedEvents();
  return queue.some((e) => e.type === 'scan');
};

// ============================================
// DIAGNOSTIC TOOLS
// ============================================

/**
 * Get comprehensive diagnostic information for troubleshooting
 * Use this when investigating why scans aren't appearing in the database
 */
export const getDiagnostics = async (): Promise<{
  environment: {
    hasSupabaseUrl: boolean;
    hasSupabaseKey: boolean;
    supabaseUrlPrefix: string;
  };
  user: {
    isAuthenticated: boolean;
    userId: string | null;
  };
  device: {
    deviceId: string | null;
    deviceIdPrefix: string | null;
  };
  idfa: {
    status: string;
    value: string | null;
    isCaptured: boolean;
  };
  queue: {
    totalEvents: number;
    scanEvents: number;
    oldestEvent: string | null;
  };
}> => {
  try {
    // Check environment (PRODUCTION-SAFE)
    const supabaseUrl = getEnvVar('EXPO_PUBLIC_API_URL');
    const supabaseKey = getEnvVar('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY');

    // Check user
    const { data: { user } } = await supabase.auth.getUser();

    // Check device
    const deviceId = await getAnonymousDeviceId();

    // Check IDFA
    let idfaStatus = 'unknown';
    let idfaValue: string | null = null;
    try {
      const idfaResult = await getIDFAStatus();
      idfaStatus = idfaResult.status;
      idfaValue = idfaResult.idfa;
    } catch {
      idfaStatus = 'error';
    }

    // Check queue
    const queue = await getQueuedEvents();
    const scanEvents = queue.filter((e) => e.type === 'scan');
    const oldestEvent = queue.length > 0 ? queue[0].queuedAt : null;

    return {
      environment: {
        hasSupabaseUrl: !!supabaseUrl,
        hasSupabaseKey: !!supabaseKey,
        supabaseUrlPrefix: supabaseUrl ? supabaseUrl.substring(0, 30) + '...' : 'MISSING',
      },
      user: {
        isAuthenticated: !!user,
        userId: user?.id || null,
      },
      device: {
        deviceId: deviceId || null,
        deviceIdPrefix: deviceId ? deviceId.substring(0, 8) + '...' : null,
      },
      idfa: {
        status: idfaStatus,
        value: idfaValue,
        isCaptured: !!idfaValue,
      },
      queue: {
        totalEvents: queue.length,
        scanEvents: scanEvents.length,
        oldestEvent,
      },
    };
  } catch (error) {
    console.error('Error getting diagnostics:', error);
    throw error;
  }
};

/**
 * Print diagnostic information to console
 * Useful for debugging on physical devices
 */
export const printDiagnostics = async (): Promise<void> => {
  if (__DEV__) { console.log('========== TELEMETRY DIAGNOSTICS =========='); }

  try {
    const diagnostics = await getDiagnostics();

    if (__DEV__) {
      console.log('Environment:', diagnostics.environment);
      console.log('User:', diagnostics.user);
      console.log('Device:', diagnostics.device);
      console.log('Queue:', diagnostics.queue);
    }
  } catch (error) {
    console.error('Failed to get diagnostics:', error);
  }
};
