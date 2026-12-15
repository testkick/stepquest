/**
 * Google Directions API Service
 * Fetches street-following walking routes between two points
 */

import { RouteCoordinate } from '@/types/mission';
import { isValidCoordinate, sanitizeCoordinateArray } from '@/utils/coordinateValidation';
import { apiPost } from '@/lib/api';
import { memoizeAsync } from '@/lib/memo';

export interface DirectionsResult {
  success: boolean;
  path?: RouteCoordinate[];
  distance?: number; // Distance in meters
  duration?: number; // Duration in seconds
  error?: string;
}

/**
 * Decode Google polyline string into array of coordinates
 * https://developers.google.com/maps/documentation/utilities/polylinealgorithm
 */
function decodePolyline(encoded: string): RouteCoordinate[] {
  const coordinates: RouteCoordinate[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const timestamp = Date.now();

  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    const decodedCoord = {
      latitude: lat / 1e5,
      longitude: lng / 1e5,
      timestamp,
    };

    // COORDINATE SANITY GUARD: Only add valid coordinates to the path
    // This prevents (0,0) or other invalid coordinates from being included
    if (isValidCoordinate(decodedCoord)) {
      coordinates.push(decodedCoord);
    } else {
      if (__DEV__) { console.warn('Polyline decoder: Skipping invalid coordinate:', decodedCoord); }
    }
  }

  return coordinates;
}

/**
 * Walking directions via the StepQuest API (Google Directions on the server).
 * Memoized for 10 minutes by origin (~11m) + destination, so starting a quest
 * reuses the route already fetched for its preview instead of paying again.
 */
export const getWalkingDirections = memoizeAsync(
  async (
    origin: { latitude: number; longitude: number },
    destination: { latitude: number; longitude: number }
  ): Promise<DirectionsResult> => {
    try {
      const data = await apiPost<{ success: boolean; polyline?: string; distance?: number; duration?: number; error?: string }>(
        '/v1/directions/walking',
        { origin, destination }
      );
      if (!data.success || !data.polyline) {
        return { success: false, error: data.error || 'No route found' };
      }

      const rawPath = decodePolyline(data.polyline);
      // COORDINATE SANITY GUARD: never let invalid coordinates into the path
      const sanitizedPath = sanitizeCoordinateArray(rawPath, true);
      if (sanitizedPath.length === 0) {
        console.error('CRITICAL: All coordinates in path were invalid after sanitization!');
        return { success: false, error: 'All coordinates in path were invalid' };
      }
      if (__DEV__) { console.log(`Route: ${data.distance}m, ${sanitizedPath.length} points`); }

      return { success: true, path: sanitizedPath, distance: data.distance, duration: data.duration };
    } catch (error) {
      console.error('Exception fetching walking directions:', error instanceof Error ? error.message : error);
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  },
  (o, d) => `${o.latitude.toFixed(4)},${o.longitude.toFixed(4)}>${d.latitude.toFixed(5)},${d.longitude.toFixed(5)}`,
  { ttlMs: 10 * 60 * 1000, maxEntries: 30, shouldCache: (r) => r.success }
);

/**
 * Check if two coordinates are close enough that we don't need to re-fetch directions
 * Threshold: 50 meters
 */
export function shouldRefetchDirections(
  oldOrigin: { latitude: number; longitude: number },
  newOrigin: { latitude: number; longitude: number }
): boolean {
  const R = 6371000; // Earth's radius in meters
  const dLat = ((newOrigin.latitude - oldOrigin.latitude) * Math.PI) / 180;
  const dLon = ((newOrigin.longitude - oldOrigin.longitude) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((oldOrigin.latitude * Math.PI) / 180) *
      Math.cos((newOrigin.latitude * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  // Refetch if user has moved more than 50 meters
  return distance > 50;
}
