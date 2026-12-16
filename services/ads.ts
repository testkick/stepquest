/**
 * Web / non-native stub for services/ads.native.ts (no ads outside iOS/Android).
 * Keep the exported signatures identical.
 */

export const BANNER_UNIT_ID: string | null = null;

export async function gatherAdsConsent(): Promise<void> {}

export function initAds(): Promise<boolean> {
  return Promise.resolve(false);
}
