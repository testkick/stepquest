/**
 * Geospatial Integrity Integration Layer
 *
 * This module provides backward-compatible wrappers for existing validation functions,
 * ensuring all coordinate handling uses the new Geospatial Integrity System.
 *
 * All existing code can continue using familiar function names while benefiting from
 * industry-leading coordinate validation and persistence.
 */

import { GeospatialIntegrity, type Coordinate, type LocationData } from '@/services/geospatialIntegrity';

// ============================================================================
// BACKWARD-COMPATIBLE VALIDATION WRAPPERS
// ============================================================================

/**
 * Enhanced coordinate validation (replaces isValidCoordinate)
 */
export function isValidCoordinate(
  coord: Coordinate | null | undefined
): boolean {
  const validation = GeospatialIntegrity.validateCoordinate(coord);
  return validation.isValid;
}

/**
 * Fast coordinate validation (replaces isValidCoordinateFast)
 */
export function isValidCoordinateFast(
  coord: Coordinate | null | undefined
): boolean {
  // Same as regular validation - the GeospatialIntegrity system is already optimized
  return isValidCoordinate(coord);
}

/**
 * Enhanced location validation (replaces validateLocation)
 */
export function validateLocation(
  location: LocationData | null | undefined,
  requireHighAccuracy: boolean = false
): Coordinate | null {
  const validation = GeospatialIntegrity.validateLocation(location);

  if (!validation.isValid) {
    return null;
  }

  // High accuracy check if required
  if (requireHighAccuracy && location?.accuracy) {
    const HIGH_ACCURACY_THRESHOLD = 50; // meters
    if (location.accuracy > HIGH_ACCURACY_THRESHOLD) {
      console.warn(`⚠️ Location accuracy too low: ${location.accuracy.toFixed(1)}m`);
      // Still return the coordinate, but log warning
    }
  }

  return validation.sanitized || null;
}

// ============================================================================
// SANITIZATION WRAPPERS
// ============================================================================

/**
 * Sanitize array of coordinates for path rendering (replaces sanitizeCoordinateArray)
 */
export function sanitizeCoordinateArray(
  path: (Coordinate | null | undefined)[],
  removeInvalid: boolean = true
): Coordinate[] {
  return GeospatialIntegrity.sanitizePath(path, {
    removeInvalid,
    logRemovals: true,
  });
}

/**
 * Check if coordinate is near Null Island
 */
export function isNearNullIsland(coord: Coordinate | null | undefined): boolean {
  if (!coord) return false;

  const NULL_ISLAND_RADIUS = GeospatialIntegrity.constants.NULL_ISLAND_RADIUS;
  const distance = Math.sqrt(coord.latitude * coord.latitude + coord.longitude * coord.longitude);

  return distance < NULL_ISLAND_RADIUS;
}

// ============================================================================
// SAFE COORDINATE RETRIEVAL
// ============================================================================

/**
 * Get absolutely safe marker coordinate with fallback chain
 * (replaces getAbsoluteSafeMarkerCoordinate)
 */
export function getAbsoluteSafeMarkerCoordinate(
  primary: Coordinate | null | undefined,
  fallback: Coordinate | null | undefined
): Coordinate | null {
  // Try primary first
  const resolved = GeospatialIntegrity.resolve(primary, {
    useCached: false,
    errorOnFailure: false,
  });

  if (resolved) {
    return resolved;
  }

  // Try fallback
  if (fallback) {
    const fallbackResolved = GeospatialIntegrity.resolve(fallback, {
      useCached: false,
      errorOnFailure: false,
    });

    if (fallbackResolved) {
      return fallbackResolved;
    }
  }

  // Try cached as last resort
  const cached = GeospatialIntegrity.getLastValid();
  if (cached) {
    const validation = GeospatialIntegrity.validateCoordinate(cached);
    if (validation.isValid && validation.sanitized) {
      return validation.sanitized;
    }
  }

  return null;
}

/**
 * Get safe coordinate with fallback (replaces getSafeCoordinate)
 */
export function getSafeCoordinate(
  primary: Coordinate | null | undefined,
  fallback: Coordinate | null | undefined,
  context: string = 'unknown'
): Coordinate | null {
  console.log(`🛡️ GEOSPATIAL FIREWALL [${context}]: Validating coordinate...`);

  const resolved = getAbsoluteSafeMarkerCoordinate(primary, fallback);

  if (resolved) {
    console.log(`✅ GEOSPATIAL FIREWALL [${context}]: Safe coordinate provided`);
    return resolved;
  }

  console.error(`🚫 GEOSPATIAL FIREWALL [${context}]: No safe coordinate available`);
  return null;
}

// ============================================================================
// LOCATION CACHING
// ============================================================================

/**
 * Cache a valid location for persistence
 */
export function cacheValidLocation(location: LocationData): boolean {
  try {
    GeospatialIntegrity.cache(location);
    return true;
  } catch (error) {
    console.error('Failed to cache location:', error);
    return false;
  }
}

/**
 * Get last cached valid location
 */
export function getLastCachedLocation(): LocationData | null {
  return GeospatialIntegrity.getLastValid();
}

/**
 * Check if cached location is fresh
 */
export function isCachedLocationFresh(): boolean {
  return GeospatialIntegrity.isCacheFresh();
}

// ============================================================================
// DIAGNOSTICS
// ============================================================================

/**
 * Generate diagnostic report for geospatial system
 */
export function generateGeospatialDiagnostic(): string {
  return require('@/services/geospatialIntegrity').generateDiagnosticReport();
}

// ============================================================================
// RE-EXPORTS
// ============================================================================

// Export types for external use
export type { Coordinate, LocationData };

// Export the integrity system for direct access
export { GeospatialIntegrity };
