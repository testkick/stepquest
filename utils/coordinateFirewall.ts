/**
 * ============================================================================
 * 🚨 COORDINATE FIREWALL - Final Defense Layer
 * ============================================================================
 *
 * This module provides the LAST LINE OF DEFENSE against (0,0) / Null Island
 * coordinates. It wraps the Coordinate Sanity System for direct component use.
 *
 * INTEGRATION:
 * - Uses coordinateSanitySystem for core validation logic
 * - Uses trustedCoordinateCache for fallback coordinates
 *
 * PERFORMANCE:
 * - Zero allocation in hot paths (uses inline validation)
 * - Minimal logging in production
 */

import {
  isValidInline,
  isCoordinateValid,
  isCoordinateValidStrict,
  getMarkerSafeCoordinate,
  sanitizeCoordinateArray,
  CoordinateLock as SanityCoordinateLock,
  EPSILON_TIGHT,
  EPSILON_LOOSE,
  EPSILON_STRICT,
} from '@/utils/coordinateSanitySystem';
import { userLocationCache, destinationCache } from '@/services/trustedCoordinateCache';

// ============================================================================
// TYPES
// ============================================================================

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface MapRegion extends LatLng {
  latitudeDelta: number;
  longitudeDelta: number;
}

// ============================================================================
// Re-export constants for compatibility
// ============================================================================
export const EPSILON = EPSILON_TIGHT;

// ============================================================================
// 🚨 FAST COORDINATE VALIDATION - Zero allocation, no logging
// ============================================================================

/**
 * Ultra-fast validation for use in render loops and animations.
 * Returns boolean to avoid object allocation.
 */
export function isCoordinateSafe(coord: LatLng | null | undefined): boolean {
  if (!coord) return false;
  return isValidInline(coord.latitude, coord.longitude);
}

// ============================================================================
// 🚨 COORDINATE FIREWALL: Returns validated coordinate or null
// ============================================================================

/**
 * Use this when you need the actual coordinate value.
 * Returns null for invalid coordinates.
 */
export function validateCoordinateFirewall(
  coord: LatLng | null | undefined,
  _context: string = 'unknown'
): LatLng | null {
  if (!isCoordinateSafe(coord)) {
    return null;
  }
  // Return a frozen copy to prevent mutations
  return { latitude: coord!.latitude, longitude: coord!.longitude };
}

// ============================================================================
// 🛡️ SAFE COORDINATE GETTER: Never returns invalid coordinates
// ============================================================================

/**
 * Use this when you MUST have a coordinate.
 * Tries primary, then lastValid, then returns null.
 */
export function getSafeCoordinate(
  coord: LatLng | null | undefined,
  lastValid: LatLng | null | undefined,
  _context: string = 'unknown'
): LatLng | null {
  // Try the provided coordinate first
  if (isCoordinateSafe(coord)) {
    return { latitude: coord!.latitude, longitude: coord!.longitude };
  }

  // Try last valid coordinate
  if (isCoordinateSafe(lastValid)) {
    return { latitude: lastValid!.latitude, longitude: lastValid!.longitude };
  }

  // Return null - caller must handle this case
  return null;
}

// ============================================================================
// 📍 MARKER COORDINATE VALIDATOR: Specialized for marker components
// ============================================================================

/**
 * Returns validated coordinate or null if invalid.
 * Markers should NOT render if this returns null.
 */
export function getMarkerCoordinate(
  coord: LatLng | null | undefined,
  _markerType: string = 'unknown'
): LatLng | null {
  if (!isCoordinateSafe(coord)) {
    return null;
  }
  return { latitude: coord!.latitude, longitude: coord!.longitude };
}

// ============================================================================
// 🗺️ MAP REGION VALIDATOR: Ensures map regions are always valid
// ============================================================================

export function validateMapRegion(
  region: MapRegion | null | undefined,
  lastValid: MapRegion | null | undefined,
  _context: string = 'unknown'
): MapRegion | null {
  if (!region) {
    return lastValid || null;
  }

  // Validate center coordinate
  if (!isCoordinateSafe({ latitude: region.latitude, longitude: region.longitude })) {
    return lastValid || null;
  }

  // Validate deltas
  if (
    !Number.isFinite(region.latitudeDelta) ||
    !Number.isFinite(region.longitudeDelta) ||
    region.latitudeDelta <= 0 ||
    region.longitudeDelta <= 0
  ) {
    return lastValid || null;
  }

  return region;
}

// ============================================================================
// 🔒 COORDINATE LOCK: Immutable coordinate during transitions
// ============================================================================

export class CoordinateLock {
  private lockedCoordinate: LatLng | null = null;
  private isLocked: boolean = false;
  private lockTimestamp: number = 0;

  lock(coordinate: LatLng): boolean {
    if (!isCoordinateSafe(coordinate)) {
      if (__DEV__) {
        console.error('🔒 CoordinateLock: Cannot lock invalid coordinate');
      }
      return false;
    }
    this.lockedCoordinate = Object.freeze({
      latitude: coordinate.latitude,
      longitude: coordinate.longitude
    });
    this.isLocked = true;
    this.lockTimestamp = Date.now();

    if (__DEV__) {
      console.log('🔒 CoordinateLock: Locked at', {
        lat: coordinate.latitude.toFixed(6),
        lon: coordinate.longitude.toFixed(6),
      });
    }
    return true;
  }

  unlock(): void {
    if (__DEV__ && this.isLocked) {
      const duration = Date.now() - this.lockTimestamp;
      console.log(`🔓 CoordinateLock: Unlocked after ${duration}ms`);
    }
    this.isLocked = false;
  }

  get(): LatLng | null {
    if (this.isLocked && this.lockedCoordinate) {
      return this.lockedCoordinate;
    }
    return null;
  }

  isActive(): boolean {
    return this.isLocked;
  }

  /**
   * Get locked coordinate or fallback to provided coordinate
   */
  getOrFallback(fallback: LatLng | null | undefined): LatLng | null {
    if (this.isLocked && this.lockedCoordinate) {
      return this.lockedCoordinate;
    }
    if (fallback && isCoordinateSafe(fallback)) {
      return { latitude: fallback.latitude, longitude: fallback.longitude };
    }
    return null;
  }
}

// ============================================================================
// 🎯 POLYLINE COORDINATE FILTER: Remove invalid coords from path
// ============================================================================

export function filterValidCoordinates(coords: LatLng[]): LatLng[] {
  return coords.filter(isCoordinateSafe);
}

// ============================================================================
// 🚨 ABSOLUTE MARKER GATE: Bulletproof coordinate validation
// ============================================================================

/**
 * FINAL ABSOLUTE CHECK before rendering a map Marker.
 * Returns a frozen, immutable coordinate or null.
 *
 * CRITICAL: Use this function DIRECTLY in JSX to guard Marker rendering.
 * If this returns null, DO NOT RENDER THE MARKER.
 *
 * @example
 * const safeCoord = getAbsoluteSafeMarkerCoordinate(coord, lastValid);
 * return safeCoord ? <Marker coordinate={safeCoord} /> : null;
 */
export function getAbsoluteSafeMarkerCoordinate(
  primary: LatLng | null | undefined,
  fallback?: LatLng | null | undefined
): LatLng | null {
  // Try primary first
  if (primary && isCoordinateSafe(primary)) {
    // Return a NEW frozen object to prevent any mutations
    return Object.freeze({
      latitude: primary.latitude,
      longitude: primary.longitude,
    });
  }

  // Try fallback
  if (fallback && isCoordinateSafe(fallback)) {
    return Object.freeze({
      latitude: fallback.latitude,
      longitude: fallback.longitude,
    });
  }

  // No safe coordinate available - DO NOT RENDER MARKER
  return null;
}

// ============================================================================
// 🔒 STRICT NULL ISLAND CHECK: Fast boolean check for (0,0) vicinity
// ============================================================================

/**
 * Returns TRUE if coordinate is DANGEROUS (near Null Island).
 * Use this for quick pre-validation before expensive operations.
 *
 * EXTREMELY STRICT: Returns true (dangerous) for:
 * - null/undefined
 * - NaN or Infinity values
 * - Exact (0,0)
 * - Near (0,0) within configurable epsilon
 * - Either coordinate being exactly 0
 * - Coordinates outside valid geographic bounds
 *
 * @param coord - The coordinate to check
 * @param epsilon - The threshold for "near zero" detection (default: 0.001 ~111 meters)
 */
export function isNearNullIsland(
  coord: LatLng | null | undefined,
  epsilon: number = EPSILON_LOOSE
): boolean {
  // Null/undefined check - treat as dangerous
  if (!coord) return true;

  const { latitude, longitude } = coord;

  // Type check - must be numbers
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return true;

  // NaN/Infinity check - treat as dangerous
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return true;

  // Exact (0,0) - THE NULL ISLAND BLOCKER
  if (latitude === 0 && longitude === 0) return true;

  // Near (0,0) - within epsilon
  if (Math.abs(latitude) < epsilon && Math.abs(longitude) < epsilon) return true;

  // Either coordinate is exactly 0 (suspicious for real-world locations)
  if (latitude === 0 || longitude === 0) return true;

  // Out of geographic bounds - invalid coordinate
  if (latitude < -90 || latitude > 90) return true;
  if (longitude < -180 || longitude > 180) return true;

  // Coordinate is safe
  return false;
}

/**
 * Ultra-strict version for use during scan transitions.
 * Uses a larger epsilon (1km) to catch more suspicious coordinates.
 */
export function isNearNullIslandStrict(coord: LatLng | null | undefined): boolean {
  return isNearNullIsland(coord, EPSILON_STRICT);
}

// ============================================================================
// 🎯 CACHE-BACKED COORDINATE GETTER: Uses trusted cache for fallback
// ============================================================================

/**
 * Get a safe coordinate using the trusted cache as fallback.
 * This is the recommended function for marker rendering.
 *
 * Priority:
 * 1. Primary coordinate (if valid)
 * 2. Explicit fallback coordinate (if valid)
 * 3. User location cache (if valid)
 * 4. null (don't render)
 */
export function getCacheBackedSafeCoordinate(
  primary: LatLng | null | undefined,
  fallback?: LatLng | null | undefined,
  _context: string = 'unknown'
): LatLng | null {
  // Try primary
  if (primary && isCoordinateSafe(primary)) {
    return Object.freeze({
      latitude: primary.latitude,
      longitude: primary.longitude,
    });
  }

  // Try fallback
  if (fallback && isCoordinateSafe(fallback)) {
    return Object.freeze({
      latitude: fallback.latitude,
      longitude: fallback.longitude,
    });
  }

  // Try cache
  const cached = userLocationCache.getMarkerCoordinate();
  if (cached) {
    return cached;
  }

  // No safe coordinate available
  return null;
}

/**
 * Get a safe destination coordinate using the destination cache.
 */
export function getCacheBackedDestinationCoordinate(
  primary: LatLng | null | undefined,
  fallback?: LatLng | null | undefined,
  _context: string = 'unknown'
): LatLng | null {
  // Try primary
  if (primary && isCoordinateSafe(primary)) {
    return Object.freeze({
      latitude: primary.latitude,
      longitude: primary.longitude,
    });
  }

  // Try fallback
  if (fallback && isCoordinateSafe(fallback)) {
    return Object.freeze({
      latitude: fallback.latitude,
      longitude: fallback.longitude,
    });
  }

  // Try destination cache
  const cached = destinationCache.getMarkerCoordinate();
  if (cached) {
    return cached;
  }

  // No safe coordinate available
  return null;
}

// ============================================================================
// 🎯 TRANSITION-SAFE COORDINATE: For scanning and carousel swiping
// ============================================================================

/**
 * Get a coordinate that remains stable during state transitions.
 * Uses coordinate locking to prevent flickering.
 *
 * @param coordinate - Current coordinate
 * @param lock - Coordinate lock instance
 * @param isTransitioning - Whether a transition is in progress
 */
export function getTransitionSafeCoordinate(
  coordinate: LatLng | null | undefined,
  lock: CoordinateLock,
  isTransitioning: boolean
): LatLng | null {
  // If transitioning and locked, use locked coordinate
  if (isTransitioning && lock.isActive()) {
    const locked = lock.get();
    if (locked && isCoordinateSafe(locked)) {
      return locked;
    }
  }

  // Otherwise use normal validation with cache fallback
  return getCacheBackedSafeCoordinate(coordinate);
}

// ============================================================================
// 🚀 BATCH COORDINATE VALIDATION: For polylines and arrays
// ============================================================================

/**
 * Sanitize an array of coordinates, removing all invalid entries.
 * Logs warning if coordinates were filtered (dev only).
 */
export function sanitizePolylineCoordinates(
  coordinates: LatLng[],
  minValidCount: number = 2
): LatLng[] | null {
  const valid = filterValidCoordinates(coordinates);

  if (valid.length < minValidCount) {
    if (__DEV__) {
      console.warn(`🚫 FIREWALL: Polyline has insufficient valid coordinates (${valid.length}/${minValidCount} required)`);
    }
    return null;
  }

  return valid;
}

// ============================================================================
// 🔄 COORDINATE CHANGE DETECTION
// ============================================================================

/**
 * Check if two coordinates are significantly different
 * Returns true if the distance exceeds threshold
 */
export function hasCoordinateChanged(
  old: LatLng | null | undefined,
  current: LatLng | null | undefined,
  thresholdMeters: number = 5
): boolean {
  if (!old && !current) return false;
  if (!old || !current) return true;
  if (!isCoordinateSafe(old) || !isCoordinateSafe(current)) return true;

  // Calculate distance using Haversine formula
  const R = 6371000; // Earth's radius in meters
  const φ1 = (old.latitude * Math.PI) / 180;
  const φ2 = (current.latitude * Math.PI) / 180;
  const Δφ = ((current.latitude - old.latitude) * Math.PI) / 180;
  const Δλ = ((current.longitude - old.longitude) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return distance > thresholdMeters;
}
