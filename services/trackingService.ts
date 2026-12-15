/**
 * Tracking Service — STUB (IDFA/ATT removed)
 *
 * All App Tracking Transparency and IDFA logic has been removed to comply
 * with App Store review requirements. These exports remain as no-op stubs.
 */

export type TrackingStatus = 'authorized' | 'denied' | 'restricted' | 'unavailable';

export interface TrackingResult {
  status: TrackingStatus;
  idfa: string | null;
  error?: string;
}

const UNAVAILABLE_RESULT: TrackingResult = { status: 'unavailable', idfa: null };

export const requestTracking = async (): Promise<TrackingResult> => UNAVAILABLE_RESULT;
export const getTrackingStatus = async (): Promise<TrackingResult> => UNAVAILABLE_RESULT;
export const isTrackingAvailable = async (): Promise<boolean> => false;
export const syncTrackingToProfile = async (_result: TrackingResult): Promise<boolean> => true;
export const requestAndSyncTracking = async (): Promise<TrackingResult> => UNAVAILABLE_RESULT;
