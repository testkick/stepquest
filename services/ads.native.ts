/**
 * AdMob (Google Mobile Ads) — consent + SDK start.
 *
 * Order matters:
 *   1. Google consent form (UMP) — shown only to users where it's required
 *      (EEA, UK, Switzerland) and only until they've answered.
 *   2. Apple ATT prompt — asked on onboarding step 3 (app/tracking.tsx).
 *   3. SDK start, then banners may load.
 * The SDK reads ATT itself: if the user declined tracking, ads are served
 * without the advertising identifier. HealthKit data is never passed to ads.
 */

import mobileAds, { AdsConsent, TestIds } from 'react-native-google-mobile-ads';
import { getEnvVar } from '@/utils/envConfig';

const PROD_BANNER_ID = (getEnvVar('EXPO_PUBLIC_ADMOB_BANNER_IOS') || '').trim();

/** Banner unit: Google's test unit in development; null in production until configured. */
export const BANNER_UNIT_ID: string | null = __DEV__ ? TestIds.ADAPTIVE_BANNER : PROD_BANNER_ID || null;

/** Show the Google consent form if this user needs one. Safe to call repeatedly. */
export async function gatherAdsConsent(): Promise<void> {
  try {
    await AdsConsent.gatherConsent();
  } catch (err) {
    console.warn('[Ads] consent gathering failed (ads stay off until next launch):', err);
  }
}

let initPromise: Promise<boolean> | null = null;

/** Consent check + SDK start, once per app run. Resolves true when ads may be requested. */
export function initAds(): Promise<boolean> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await gatherAdsConsent();
        const info = await AdsConsent.getConsentInfo();
        if (!info.canRequestAds) return false;
        await mobileAds().initialize();
        return true;
      } catch (err) {
        console.warn('[Ads] SDK start failed:', err);
        initPromise = null; // allow a retry later
        return false;
      }
    })();
  }
  return initPromise;
}
