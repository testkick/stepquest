/**
 * Google Geocoding API Service
 * Provides reverse geocoding using Google's API for consistent, POI-aware location names
 */

import { LocationContext } from '@/types/mission';
import { apiPost } from '@/lib/api';
import { memoizeAsync } from '@/lib/memo';

export interface GeocodingResult {
  success: boolean;
  formattedAddress?: string;
  neighborhood?: string;
  street?: string;
  city?: string;
  region?: string;
  landmark?: string;
  postalCode?: string;
  placeId?: string;
  types?: string[];
  error?: string;
}

/**
 * Reverse geocode via the StepQuest API (Google Geocoding on the server).
 * Memoized by ~11m grid cell for 10 minutes, so the several lookups a scan
 * makes for the same spot cost one request.
 */
export const reverseGeocode = memoizeAsync(
  async (coords: LocationContext): Promise<GeocodingResult> => {
    try {
      return await apiPost<GeocodingResult>('/v1/geocode/reverse', {
        latitude: coords.latitude,
        longitude: coords.longitude,
      });
    } catch (error) {
      console.error('Reverse geocoding failed:', error instanceof Error ? error.message : error);
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  },
  (coords) => `${coords.latitude.toFixed(4)},${coords.longitude.toFixed(4)}`,
  { ttlMs: 10 * 60 * 1000, shouldCache: (r) => r.success }
);

/**
 * Get a human-readable display name from geocoding results
 * Prioritizes landmarks, then neighborhoods, then streets, then cities
 */
export function getDisplayName(result: GeocodingResult): string {
  if (result.landmark) {
    return result.landmark;
  }

  if (result.neighborhood) {
    return result.city ? `${result.neighborhood}, ${result.city}` : result.neighborhood;
  }

  if (result.street) {
    return result.city ? `${result.street}, ${result.city}` : result.street;
  }

  if (result.city) {
    return result.region ? `${result.city}, ${result.region}` : result.city;
  }

  return result.formattedAddress || 'Unknown Location';
}
