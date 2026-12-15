/**
 * Map Region Utilities
 * Calculate optimal map regions to frame multiple coordinates
 *
 * ENHANCED: All region calculations now include strict coordinate validation
 * and return validated regions that are guaranteed safe for rendering.
 */

import { Region } from 'react-native-maps';
import { isValidCoordinate } from './coordinateValidation';
import { validateRegion, PREMIUM_FALLBACK_REGION } from './regionValidator';

export interface Coordinate {
  latitude: number;
  longitude: number;
}

/**
 * Calculate a map region that perfectly frames two coordinates
 * Adds padding to ensure both points are visible with spacing
 *
 * COORDINATE SANITY GUARD: Validates both coordinates before calculation
 * ENHANCED: Smart Padding for generous breathing room
 */
export function calculateRegionForTwoPoints(
  point1: Coordinate,
  point2: Coordinate,
  paddingFactor: number = 1.8 // ENHANCED: More generous default padding
): Region {
  // COORDINATE SANITY GUARD: Validate both input coordinates
  if (!isValidCoordinate(point1) || !isValidCoordinate(point2)) {
    if (__DEV__) {
      console.error('COORDINATE SANITY GUARD: Invalid coordinates passed to calculateRegionForTwoPoints', { point1, point2 });
    }
    throw new Error('Cannot calculate region with invalid coordinates');
  }

  // Calculate center point
  const centerLat = (point1.latitude + point2.latitude) / 2;
  const centerLng = (point1.longitude + point2.longitude) / 2;

  // Calculate deltas (differences)
  const latDelta = Math.abs(point1.latitude - point2.latitude);
  const lngDelta = Math.abs(point1.longitude - point2.longitude);

  // ========================================================================
  // 🎨 SMART PADDING: Generous breathing room
  // ========================================================================
  // Apply padding to ensure points aren't at the edge
  let paddedLatDelta = latDelta * paddingFactor;
  let paddedLngDelta = lngDelta * paddingFactor;

  // ENHANCED: Minimum zoom level - more generous than before
  const MIN_DELTA = 0.008; // ~880m at equator
  paddedLatDelta = Math.max(paddedLatDelta, MIN_DELTA);
  paddedLngDelta = Math.max(paddedLngDelta, MIN_DELTA);

  // RELEASE POLISH: Increased edge padding to ensure markers never touch overlay boundaries
  const EDGE_PADDING_MULTIPLIER = 1.25; // 25% extra margin on all sides
  paddedLatDelta *= EDGE_PADDING_MULTIPLIER;
  paddedLngDelta *= EDGE_PADDING_MULTIPLIER;

  const region: Region = {
    latitude: centerLat,
    longitude: centerLng,
    latitudeDelta: paddedLatDelta,
    longitudeDelta: paddedLngDelta,
  };

  // MASTER VALIDATOR: Ensure region is absolutely safe before returning
  return validateRegion(region, PREMIUM_FALLBACK_REGION, true);
}

/**
 * Calculate a map region that frames multiple coordinates
 *
 * COORDINATE SANITY GUARD: Validates all coordinates and filters out invalid ones
 */
export function calculateRegionForPoints(
  points: Coordinate[],
  paddingFactor: number = 1.3
): Region {
  if (points.length === 0) {
    throw new Error('Cannot calculate region for empty points array');
  }

  // COORDINATE SANITY GUARD: Filter out any invalid coordinates
  const validPoints = points.filter(point => {
    const valid = isValidCoordinate(point);
    if (!valid && __DEV__) {
      console.warn('COORDINATE SANITY GUARD: Filtering invalid coordinate from region calculation:', point);
    }
    return valid;
  });

  if (validPoints.length === 0) {
    throw new Error('Cannot calculate region: all coordinates are invalid');
  }

  if (validPoints.length === 1) {
    // Validate the single point before using it
    if (!isValidCoordinate(validPoints[0])) {
      throw new Error('Cannot calculate region: single coordinate is invalid');
    }
    return {
      latitude: validPoints[0].latitude,
      longitude: validPoints[0].longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
  }

  // Find bounding box
  let minLat = validPoints[0].latitude;
  let maxLat = validPoints[0].latitude;
  let minLng = validPoints[0].longitude;
  let maxLng = validPoints[0].longitude;

  validPoints.forEach((point) => {
    minLat = Math.min(minLat, point.latitude);
    maxLat = Math.max(maxLat, point.latitude);
    minLng = Math.min(minLng, point.longitude);
    maxLng = Math.max(maxLng, point.longitude);
  });

  // Calculate center
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  // Calculate deltas with padding
  const latDelta = Math.max((maxLat - minLat) * paddingFactor, 0.005);
  const lngDelta = Math.max((maxLng - minLng) * paddingFactor, 0.005);

  const region: Region = {
    latitude: centerLat,
    longitude: centerLng,
    latitudeDelta: latDelta,
    longitudeDelta: lngDelta,
  };

  // MASTER VALIDATOR: Ensure region is absolutely safe before returning
  return validateRegion(region, PREMIUM_FALLBACK_REGION, true);
}

/**
 * Calculate a map region that frames a route with viewport offset
 * This is designed for the quest carousel where cards sit at the bottom
 * The route is centered in the upper "action area" to avoid being obscured
 *
 * ENHANCED: Smart Padding System
 * - Generous margins to prevent routes from cramping against screen edges
 * - Additional edge padding to ensure markers never touch UI boundaries
 * - Minimum padding thresholds for very short routes
 *
 * ENHANCED: Premium Viewport Centering
 * - Centers routes in the visible area ABOVE the bottom HUD
 * - Calculates the exact visible viewport by subtracting bottom UI height
 * - The route center is shifted UP so it's perfectly framed in the gap
 *   between the top header and the bottom overlay
 * - Maintains cinematic, high-end feel during all transitions
 *
 * @param points - Array of route coordinates
 * @param viewportBottomRatio - Ratio of screen height occupied by bottom UI (0-1)
 * @param paddingFactor - Additional padding around the route (default: 2.5)
 * @param topOffsetRatio - Ratio of screen height occupied by top UI (0-1, default: 0.12 for header)
 * @returns Region that frames the route in the visible upper area
 */
export function calculateRegionForRoute(
  points: Coordinate[],
  viewportBottomRatio: number = 0.60, // Bottom 60% occupied by carousel — route in TOP 40%
  paddingFactor: number = 2.5,
  topOffsetRatio: number = 0.12, // Top 12% occupied by header/status bar
): Region {
  if (points.length === 0) {
    throw new Error('Cannot calculate region for empty route');
  }

  // COORDINATE SANITY GUARD: Filter out any invalid coordinates
  const validPoints = points.filter(point => {
    const valid = isValidCoordinate(point);
    if (!valid && __DEV__) {
      console.warn('COORDINATE SANITY GUARD: Filtering invalid coordinate from route region:', point);
    }
    return valid;
  });

  if (validPoints.length === 0) {
    throw new Error('Cannot calculate region: all route coordinates are invalid');
  }

  if (validPoints.length === 1) {
    // Single point route - use default zoom
    return {
      latitude: validPoints[0].latitude,
      longitude: validPoints[0].longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
  }

  // Find bounding box of the route
  let minLat = validPoints[0].latitude;
  let maxLat = validPoints[0].latitude;
  let minLng = validPoints[0].longitude;
  let maxLng = validPoints[0].longitude;

  validPoints.forEach((point) => {
    minLat = Math.min(minLat, point.latitude);
    maxLat = Math.max(maxLat, point.latitude);
    minLng = Math.min(minLng, point.longitude);
    maxLng = Math.max(maxLng, point.longitude);
  });

  // Calculate route dimensions
  const routeLatSpan = maxLat - minLat;
  const routeLngSpan = maxLng - minLng;

  // Calculate geometric center of route
  const geometricCenterLat = (minLat + maxLat) / 2;
  const geometricCenterLng = (minLng + maxLng) / 2;

  // ========================================================================
  // 🎯 SMART VIEWPORT FRAMING: Center route in visible gap
  // ========================================================================
  // The visible area of the map is between the top header and the bottom HUD.
  // We need to:
  //   1. Calculate the visible fraction of the screen
  //   2. Determine where the center of that visible gap is
  //   3. Set the map's latitudeDelta so the route fits within the visible gap
  //   4. Offset the map center so the route sits in the visible area

  // Visible fraction of the screen (between top header and bottom HUD)
  const visibleFraction = Math.max(1 - viewportBottomRatio - topOffsetRatio, 0.2);

  // The center of the visible gap, expressed as a fraction from the top of the screen:
  //   top edge of gap = topOffsetRatio
  //   bottom edge of gap = 1 - viewportBottomRatio
  //   center of gap = (topOffsetRatio + (1 - viewportBottomRatio)) / 2
  const visibleGapCenter = (topOffsetRatio + (1 - viewportBottomRatio)) / 2;

  // How far the visible center is shifted from the screen center (0.5):
  //   Positive = shifted toward the top → we need to push the map center UP (increase lat)
  const screenCenterOffset = 0.5 - visibleGapCenter; // positive when gap is in top half

  // ========================================================================
  // 🎨 SMART PADDING: Fit route into the visible gap
  // ========================================================================
  // The route must fit within visibleFraction of the map's latitudeDelta.
  // So: routeLatSpan ≤ visibleFraction × latitudeDelta × safetyMargin
  // Solving: latitudeDelta = routeLatSpan / (visibleFraction × safetyMargin)

  // RELEASE POLISH: Tightened safety margin to give more breathing room
  // Route should use at most 55% of the visible gap height, ensuring
  // destination markers and paths never touch the overlay edges.
  const SAFETY_MARGIN = 0.55;
  const MIN_LAT_DELTA = 0.014; // Minimum ~1.5km — slightly increased for better framing
  const MIN_LNG_DELTA = 0.014;

  // Calculate delta needed to fit route in visible gap
  let paddedLatDelta = Math.max(
    routeLatSpan / (visibleFraction * SAFETY_MARGIN),
    routeLatSpan * paddingFactor,
    MIN_LAT_DELTA,
  );

  let paddedLngDelta = Math.max(
    routeLngSpan * paddingFactor,
    MIN_LNG_DELTA,
  );

  // Ensure aspect ratio is reasonable (prevent ultra-wide or ultra-tall views)
  const aspectRatio = paddedLngDelta / paddedLatDelta;
  if (aspectRatio > 2.5) {
    paddedLatDelta = paddedLngDelta / 2.0;
  } else if (aspectRatio < 0.4) {
    paddedLngDelta = paddedLatDelta * 0.5;
  }

  // ========================================================================
  // 🎯 OFFSET: Push map center so route sits in the visible gap
  // ========================================================================
  // screenCenterOffset > 0 means the visible gap is ABOVE screen center.
  //
  // CRITICAL SIGN CONVENTION:
  //   screenPos of point L = 0.5 - (L - centerLat) / paddedLatDelta
  //   → L appears ABOVE center when L > centerLat (higher lat = higher on screen)
  //
  // To place geometricCenterLat at visibleGapCenter fraction from top:
  //   visibleGapCenter = 0.5 - (geometricCenterLat - adjustedCenterLat) / paddedLatDelta
  //   → adjustedCenterLat = geometricCenterLat - (0.5 - visibleGapCenter) * paddedLatDelta
  //   → adjustedCenterLat = geometricCenterLat - screenCenterOffset * paddedLatDelta
  //
  // The camera center is SOUTH of the route (lower lat), so the route appears
  // in the upper portion of the viewport (above the carousel/HUD).
  const latitudeOffset = paddedLatDelta * screenCenterOffset;
  const adjustedCenterLat = geometricCenterLat - latitudeOffset;

  const region: Region = {
    latitude: adjustedCenterLat,
    longitude: geometricCenterLng,
    latitudeDelta: paddedLatDelta,
    longitudeDelta: paddedLngDelta,
  };

  // MASTER VALIDATOR: Ensure region is absolutely safe before returning
  return validateRegion(region, PREMIUM_FALLBACK_REGION, true);
}

/**
 * Check if a region is significantly different from another
 * Used to prevent unnecessary map animations
 */
export function isRegionSignificantlyDifferent(
  region1: Region,
  region2: Region,
  threshold: number = 0.0001
): boolean {
  return (
    Math.abs(region1.latitude - region2.latitude) > threshold ||
    Math.abs(region1.longitude - region2.longitude) > threshold ||
    Math.abs(region1.latitudeDelta - region2.latitudeDelta) > threshold * 10 ||
    Math.abs(region1.longitudeDelta - region2.longitudeDelta) > threshold * 10
  );
}
