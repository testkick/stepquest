/**
 * IDFA SERVICE — STUB (IDFA/ATT removed)
 *
 * All IDFA and App Tracking Transparency logic has been removed to comply
 * with App Store review requirements. These exports remain as no-op stubs
 * so existing consumers compile without changes.
 */

export type IDFAStatus = 'authorized' | 'denied' | 'restricted' | 'not-determined' | 'unavailable';

export interface IDFASyncResult {
  success: boolean;
  status: IDFAStatus;
  idfa: string | null;
  error?: string;
}

export interface IDFABackfillResult {
  success: boolean;
  missionsUpdated: number;
  scansUpdated: number;
  healthUpdated: number;
  localMissionsUpdated: number;
  error?: string;
}

export const getCachedIDFA = (): string | null => null;
export const getCachedIDFAStatus = (): IDFAStatus | null => 'unavailable';
export const isIDFACacheWarmed = (): boolean => true;

export const warmIDFACache = async (): Promise<string | null> => null;
export const clearIDFACache = async (): Promise<void> => {};
export const clearBackfillState = async (): Promise<void> => {};

export const getIDFAStatus = async (): Promise<IDFASyncResult> => ({
  success: true,
  status: 'unavailable',
  idfa: null,
});

export const syncIDFAToProfile = async (_userId: string): Promise<IDFASyncResult> => ({
  success: true,
  status: 'unavailable',
  idfa: null,
});

export const backfillRecordsWithIDFA = async (_idfa: string): Promise<IDFABackfillResult> => ({
  success: true,
  missionsUpdated: 0,
  scansUpdated: 0,
  healthUpdated: 0,
  localMissionsUpdated: 0,
});

export const requestAndSyncIDFA = async (_userId: string): Promise<IDFASyncResult> => ({
  success: true,
  status: 'unavailable',
  idfa: null,
});

export const onIDFAAuthorized = async (_idfa: string): Promise<IDFABackfillResult> => ({
  success: true,
  missionsUpdated: 0,
  scansUpdated: 0,
  healthUpdated: 0,
  localMissionsUpdated: 0,
});

export const shouldSyncIDFA = async (_userId: string): Promise<boolean> => false;

export default {
  getIDFAStatus,
  syncIDFAToProfile,
  requestAndSyncIDFA,
  shouldSyncIDFA,
  getCachedIDFA,
  getCachedIDFAStatus,
  warmIDFACache,
  clearIDFACache,
  clearBackfillState,
  backfillRecordsWithIDFA,
  onIDFAAuthorized,
  isIDFACacheWarmed,
};
