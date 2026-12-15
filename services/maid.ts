/**
 * MAID — Mobile Anonymous ID
 *
 * Thin facade over the anonymous device ID system. Every outbound data sync
 * (quest searches, generated quests, health metrics, heartbeats) passes
 * through getMAID() so the field device is consistently identified across
 * all Supabase tables without requiring authentication.
 *
 * PRIVACY-FIRST:
 * - Random UUID stored locally in AsyncStorage
 * - Survives app restarts, resets on reinstall
 * - GDPR / CCPA / App Store compliant
 * - Cannot be used for cross-app tracking
 */

import {
  getAnonymousDeviceId,
  initializeAnonymousDeviceId,
} from '@/services/anonymousDeviceId';

// Re-export core helpers under the MAID alias
export const getMAID = getAnonymousDeviceId;
export const initializeMAID = initializeAnonymousDeviceId;

/**
 * Get MAID synchronously from cache (returns null if not yet initialized).
 * Useful in fire-and-forget logging paths where we don't want to await.
 */
let _cachedMAID: string | null = null;

export const warmMAIDCache = async (): Promise<string> => {
  const maid = await getMAID();
  _cachedMAID = maid;
  return maid;
};

export const getMAIDSync = (): string | null => _cachedMAID;
