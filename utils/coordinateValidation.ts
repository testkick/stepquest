/**
 * Coordinate Validation Utilities
 * Ensures GPS coordinates are valid, accurate, and ready for display
 * Prevents marker "jumping" to invalid positions like (0,0) or screen corners
 */

interface Coordinate {
  latitude: number;
  longitude: number;
}

interface ValidatedLocation extends Coordinate {
  accuracy: number | null;
}

/**
 * ⚡ PERFORMANCE: Epsilon constant for reuse
 * Avoids recreating constant in hot paths
 */
const EPSILON = 0.00001;

/**
 * ⚡ ULTRA-FAST: Lightweight coordinate validation for hot paths
 * Use this for carousel preview computations where performance is critical
 * Only checks essential conditions - skips expensive Math operations
 * @param coord - The coordinate to validate
 * @returns true if coordinate passes basic validity checks
 */
export function isValidCoordinateFast(coord: Coordinate | null | undefined): coord is Coordinate {
  // ⚡ Fast rejection path
  if (!coord) return false;

  const { latitude, longitude } = coord;

  // Quick null check
  if (latitude == null || longitude == null) return false;

  // Check for exact (0,0) - most common error
  if (latitude === 0 && longitude === 0) return false;

  // Simple range checks (no Math operations)
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;

  // Skip expensive isFinite, isNaN, and Math.abs checks for hot paths
  // These are only needed for edge cases

  return true;
}

/**
 * ⚡ OPTIMIZED: Fast coordinate validation with early returns
 * Moved expensive checks later in chain for better average performance
 * @param coord - The coordinate to validate
 * @returns true if the coordinate is valid and usable
 */
export function isValidCoordinate(coord: Coordinate | null | undefined): coord is Coordinate {
  // ⚡ FAST PATH: Early rejection for null/undefined
  if (!coord) return false;

  const { latitude, longitude } = coord;

  // ⚡ FAST PATH: Check for exact (0,0) first - cheapest check
  // This is the most common error case (Null Island problem)
  if (latitude === 0 && longitude === 0) {
    // Only log in development - remove console.warn for production performance
    if (__DEV__) {
      console.warn('🚫 Invalid coordinate: (0,0) detected - "Null Island" problem');
    }
    return false;
  }

  // ⚡ FAST PATH: Simple null checks before expensive operations
  if (latitude == null || longitude == null) {
    if (__DEV__) {
      console.warn('🚫 Invalid coordinate: null or undefined detected');
    }
    return false;
  }

  // ⚡ MEDIUM COST: Range validation (simple comparison)
  // Validate latitude range: -90 to +90
  if (latitude < -90 || latitude > 90) {
    if (__DEV__) {
      console.warn(`🚫 Invalid latitude: ${latitude} (must be between -90 and +90)`);
    }
    return false;
  }

  // Validate longitude range: -180 to +180
  if (longitude < -180 || longitude > 180) {
    if (__DEV__) {
      console.warn(`🚫 Invalid longitude: ${longitude} (must be between -180 and +180)`);
    }
    return false;
  }

  // ⚡ EXPENSIVE: Math operations - do these last
  // Check for NaN and infinity
  if (
    !isFinite(latitude) ||
    !isFinite(longitude) ||
    isNaN(latitude) ||
    isNaN(longitude)
  ) {
    if (__DEV__) {
      console.warn('🚫 Invalid coordinate: NaN or Infinity detected');
    }
    return false;
  }

  // ⚡ EXPENSIVE: Epsilon check with Math.abs - only for coordinates near origin
  // Only do this if we haven't already rejected the coordinate
  // This check is less common in practice
  if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) {
    if (__DEV__) {
      console.warn('🚫 Invalid coordinate: Near-zero coordinates detected:', {
        lat: latitude,
        lon: longitude,
      });
    }
    return false;
  }

  return true;
}

/**
 * Check if a location has acceptable GPS accuracy for display
 * @param location - The location with accuracy data
 * @param maxAccuracyMeters - Maximum acceptable accuracy in meters (default: 100m)
 * @returns true if accuracy is acceptable
 */
export function hasAcceptableAccuracy(
  location: ValidatedLocation | null | undefined,
  maxAccuracyMeters: number = 100
): boolean {
  if (!location) return false;
  if (!location.accuracy) return true; // If accuracy is null, we can't filter - accept it

  // Reject coordinates with poor accuracy (likely GPS initialization or signal loss)
  if (location.accuracy > maxAccuracyMeters) {
    console.warn(
      `⚠️ Low GPS accuracy: ${location.accuracy.toFixed(1)}m (threshold: ${maxAccuracyMeters}m)`
    );
    return false;
  }

  return true;
}

/**
 * Validate and sanitize a location for safe use in map markers
 * @param location - The location to validate
 * @param requireHighAccuracy - If true, reject locations with poor accuracy
 * @returns The validated location, or null if invalid
 */
export function validateLocation(
  location: ValidatedLocation | null | undefined,
  requireHighAccuracy: boolean = false
): ValidatedLocation | null {
  // First check coordinate validity
  if (!isValidCoordinate(location)) {
    return null;
  }

  // Optionally check accuracy
  if (requireHighAccuracy && !hasAcceptableAccuracy(location, 50)) {
    return null;
  }

  // Location is valid
  return location;
}

/**
 * Calculate distance between two coordinates in meters using Haversine formula
 * Useful for determining if a coordinate has changed significantly
 */
export function calculateDistance(
  coord1: Coordinate,
  coord2: Coordinate
): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = (coord1.latitude * Math.PI) / 180;
  const φ2 = (coord2.latitude * Math.PI) / 180;
  const Δφ = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const Δλ = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Check if a coordinate update represents a significant change
 * Helps prevent unnecessary marker updates for tiny GPS jitter
 */
export function isSignificantChange(
  oldCoord: Coordinate | null,
  newCoord: Coordinate | null,
  thresholdMeters: number = 3
): boolean {
  if (!oldCoord || !newCoord) return true; // First update is always significant
  if (!isValidCoordinate(oldCoord) || !isValidCoordinate(newCoord)) return true;

  const distance = calculateDistance(oldCoord, newCoord);
  return distance > thresholdMeters;
}

/**
 * COORDINATE SANITY GUARD: Sanitize an array of coordinates by filtering out invalid ones
 * This is critical for Polyline components that render paths on the map
 *
 * @param coordinates - Array of coordinates to sanitize
 * @param logInvalid - Whether to log invalid coordinates (default: true)
 * @returns Filtered array with only valid coordinates
 */
export function sanitizeCoordinateArray<T extends Coordinate>(
  coordinates: T[],
  logInvalid: boolean = true
): T[] {
  const validCoordinates: T[] = [];

  coordinates.forEach((coord, index) => {
    if (isValidCoordinate(coord)) {
      validCoordinates.push(coord);
    } else if (logInvalid) {
      // Safe logging - check if coordinate has properties before accessing
      const logData = coord && typeof coord === 'object'
        ? { lat: (coord as any).latitude, lon: (coord as any).longitude }
        : { value: coord };
      console.warn(`🚫 COORDINATE SANITY GUARD: Filtered invalid coordinate at index ${index}:`, logData);
    }
  });

  if (validCoordinates.length < coordinates.length && logInvalid) {
    console.warn(
      `🚫 COORDINATE SANITY GUARD: Filtered ${coordinates.length - validCoordinates.length} invalid coordinate(s) from array of ${coordinates.length}`
    );
  }

  return validCoordinates;
}

/**
 * COORDINATE SANITY GUARD: Check if all coordinates in an array are valid
 * Returns true only if ALL coordinates pass validation
 *
 * @param coordinates - Array of coordinates to check
 * @returns true if all coordinates are valid, false otherwise
 */
export function areAllCoordinatesValid<T extends Coordinate>(
  coordinates: T[]
): boolean {
  if (coordinates.length === 0) return false;
  return coordinates.every(coord => isValidCoordinate(coord));
}
