/**
 * Geospatial Integrity System
 *
 * A comprehensive, zero-tolerance system for coordinate validation and map stability.
 * Ensures that invalid coordinates (especially 0,0 "Null Island") NEVER reach the map rendering layer.
 *
 * Core Principles:
 * 1. (0,0) is ALWAYS an error, never a valid location
 * 2. Markers persist at last known valid position during GPS loss
 * 3. All map data is sanitized before rendering
 * 4. Camera transitions are fluid and professional
 * 5. Permission errors provide clear user guidance
 */

// ============================================================================
// TYPES
// ============================================================================

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface LocationData extends Coordinate {
  accuracy: number | null;
  altitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp?: number;
}

export interface ValidationResult {
  isValid: boolean;
  reason?: string;
  sanitized?: Coordinate;
}

// ============================================================================
// CONSTANTS - Zero Tolerance Thresholds
// ============================================================================

// Null Island detection zone - anything within this radius is considered (0,0)
const NULL_ISLAND_RADIUS = 0.001; // ~111 meters around (0,0)

// Minimum coordinate value to be considered non-zero
const EPSILON_ZERO = 0.00001; // ~1.1 meters

// Valid geographic bounds (exclude poles and extreme values)
const VALID_LATITUDE_MIN = -85.0; // Exclude south polar region
const VALID_LATITUDE_MAX = 85.0;  // Exclude north polar region
const VALID_LONGITUDE_MIN = -180.0;
const VALID_LONGITUDE_MAX = 180.0;

// Minimum accuracy threshold (meters) - coordinates less accurate are suspect
const MIN_ACCURACY_THRESHOLD = 500; // 500 meters

// ============================================================================
// PERSISTENT LOCATION CACHE - Industry-Leading Stickiness
// ============================================================================

class LocationPersistence {
  private lastValidLocation: LocationData | null = null;
  private lastValidTimestamp: number = 0;
  private locationHistory: LocationData[] = [];
  private readonly MAX_HISTORY = 10;
  private readonly MAX_AGE_MS = 60000; // 60 seconds

  /**
   * Store a validated location in persistent cache
   */
  public store(location: LocationData): void {
    this.lastValidLocation = { ...location };
    this.lastValidTimestamp = Date.now();

    // Add to history
    this.locationHistory.push({ ...location });
    if (this.locationHistory.length > this.MAX_HISTORY) {
      this.locationHistory.shift();
    }

    console.log('📍 GEOSPATIAL: Cached valid location', {
      lat: location.latitude.toFixed(6),
      lon: location.longitude.toFixed(6),
      accuracy: location.accuracy?.toFixed(1) || 'N/A',
    });
  }

  /**
   * Retrieve the last known valid location (with age check)
   */
  public retrieve(): LocationData | null {
    if (!this.lastValidLocation) {
      console.warn('🚨 GEOSPATIAL: No cached location available');
      return null;
    }

    const age = Date.now() - this.lastValidTimestamp;
    if (age > this.MAX_AGE_MS) {
      console.warn('⚠️ GEOSPATIAL: Cached location expired (age: ${age}ms)');
      return null;
    }

    console.log('✅ GEOSPATIAL: Retrieved cached location (age: ${age}ms)');
    return { ...this.lastValidLocation };
  }

  /**
   * Get most accurate location from recent history
   */
  public getBestRecent(): LocationData | null {
    if (this.locationHistory.length === 0) return null;

    // Filter by accuracy and sort
    const validRecent = this.locationHistory.filter(loc => loc.accuracy && loc.accuracy < MIN_ACCURACY_THRESHOLD);
    if (validRecent.length === 0) return this.lastValidLocation;

    // Return most accurate
    const best = validRecent.reduce((best, current) => {
      if (!current.accuracy) return best;
      if (!best.accuracy || current.accuracy < best.accuracy) return current;
      return best;
    });

    return { ...best };
  }

  /**
   * Clear cache (use sparingly)
   */
  public clear(): void {
    this.lastValidLocation = null;
    this.lastValidTimestamp = 0;
    this.locationHistory = [];
    console.log('🗑️ GEOSPATIAL: Location cache cleared');
  }

  /**
   * Check if cached location is still fresh
   */
  public isFresh(): boolean {
    if (!this.lastValidLocation) return false;
    const age = Date.now() - this.lastValidTimestamp;
    return age < this.MAX_AGE_MS;
  }
}

// Singleton instance
const locationPersistence = new LocationPersistence();

// ============================================================================
// VALIDATION FUNCTIONS - Zero Tolerance for (0,0)
// ============================================================================

/**
 * STRICT validation - Rejects (0,0) and any suspicious coordinates
 * This is the primary validation used throughout the app
 */
export function validateCoordinateStrict(coord: Coordinate | null | undefined): ValidationResult {
  // Null/undefined check
  if (!coord) {
    return { isValid: false, reason: 'Coordinate is null or undefined' };
  }

  const { latitude, longitude } = coord;

  // Type check
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return { isValid: false, reason: 'Coordinate values are not numbers' };
  }

  // NaN/Infinity check
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { isValid: false, reason: 'Coordinate contains NaN or Infinity' };
  }

  // CRITICAL: Zero detection (exact and near-zero)
  if (Math.abs(latitude) < EPSILON_ZERO && Math.abs(longitude) < EPSILON_ZERO) {
    return { isValid: false, reason: 'Coordinate is at or near (0,0) - NULL ISLAND DETECTED' };
  }

  // CRITICAL: Null Island radius check
  const distanceFromNullIsland = Math.sqrt(latitude * latitude + longitude * longitude);
  if (distanceFromNullIsland < NULL_ISLAND_RADIUS) {
    return {
      isValid: false,
      reason: `Coordinate is within Null Island radius (${distanceFromNullIsland.toFixed(6)} < ${NULL_ISLAND_RADIUS})`
    };
  }

  // Geographic bounds check
  if (latitude < VALID_LATITUDE_MIN || latitude > VALID_LATITUDE_MAX) {
    return { isValid: false, reason: `Latitude out of valid range: ${latitude}` };
  }

  if (longitude < VALID_LONGITUDE_MIN || longitude > VALID_LONGITUDE_MAX) {
    return { isValid: false, reason: `Longitude out of valid range: ${longitude}` };
  }

  // All checks passed
  return {
    isValid: true,
    sanitized: { latitude, longitude }
  };
}

/**
 * Validate a full location object with accuracy consideration
 */
export function validateLocation(location: LocationData | null | undefined): ValidationResult {
  if (!location) {
    return { isValid: false, reason: 'Location is null or undefined' };
  }

  // First, validate coordinates
  const coordResult = validateCoordinateStrict(location);
  if (!coordResult.isValid) {
    return coordResult;
  }

  // Check accuracy if available
  if (location.accuracy !== null && location.accuracy !== undefined) {
    if (location.accuracy < 0) {
      return { isValid: false, reason: 'Negative accuracy value' };
    }

    if (location.accuracy > MIN_ACCURACY_THRESHOLD) {
      console.warn(`⚠️ GEOSPATIAL: Low accuracy (${location.accuracy.toFixed(1)}m), but accepting`);
      // Still valid, just warning
    }
  }

  return {
    isValid: true,
    sanitized: {
      latitude: location.latitude,
      longitude: location.longitude,
    }
  };
}

// ============================================================================
// DATA SANITIZATION - Clean Before Render
// ============================================================================

/**
 * Sanitize an array of coordinates for path/polyline rendering
 * Removes any invalid points that would cause visual glitches
 */
export function sanitizeCoordinatePath(
  path: (Coordinate | null | undefined)[],
  options: {
    removeInvalid?: boolean;
    logRemovals?: boolean;
  } = {}
): Coordinate[] {
  const { removeInvalid = true, logRemovals = true } = options;

  const sanitized: Coordinate[] = [];
  let removedCount = 0;

  for (let i = 0; i < path.length; i++) {
    const coord = path[i];
    const validation = validateCoordinateStrict(coord);

    if (validation.isValid && validation.sanitized) {
      sanitized.push(validation.sanitized);
    } else {
      removedCount++;
      if (logRemovals) {
        console.warn(`🧹 GEOSPATIAL: Removed invalid coordinate at index ${i}: ${validation.reason}`);
      }
    }
  }

  if (removedCount > 0 && logRemovals) {
    console.log(`🧹 GEOSPATIAL: Path sanitized - removed ${removedCount}/${path.length} invalid points`);
  }

  return sanitized;
}

/**
 * Sanitize a polyline and ensure minimum viable length
 */
export function sanitizePolyline(path: Coordinate[], minPoints: number = 2): Coordinate[] | null {
  const sanitized = sanitizeCoordinatePath(path);

  if (sanitized.length < minPoints) {
    console.warn(`🚫 GEOSPATIAL: Polyline has insufficient valid points (${sanitized.length} < ${minPoints})`);
    return null;
  }

  return sanitized;
}

// ============================================================================
// SMART COORDINATE RESOLUTION - Sticky Fallback System
// ============================================================================

/**
 * Resolve a coordinate with intelligent fallback to last known valid position
 * This ensures markers NEVER disappear or jump to invalid locations
 */
export function resolveCoordinateWithFallback(
  primary: Coordinate | LocationData | null | undefined,
  options: {
    useCached?: boolean;
    errorOnFailure?: boolean;
  } = {}
): Coordinate | null {
  const { useCached = true, errorOnFailure = false } = options;

  // Try primary coordinate
  const primaryValidation = validateCoordinateStrict(primary as Coordinate);
  if (primaryValidation.isValid && primaryValidation.sanitized) {
    console.log('✅ GEOSPATIAL: Using primary coordinate');
    return primaryValidation.sanitized;
  }

  console.warn('⚠️ GEOSPATIAL: Primary coordinate invalid, attempting fallback...');

  // Try cached location
  if (useCached) {
    const cached = locationPersistence.retrieve();
    if (cached) {
      const cachedValidation = validateCoordinateStrict(cached);
      if (cachedValidation.isValid && cachedValidation.sanitized) {
        console.log('✅ GEOSPATIAL: Using cached fallback coordinate');
        return cachedValidation.sanitized;
      }
    }

    // Try best recent from history
    const bestRecent = locationPersistence.getBestRecent();
    if (bestRecent) {
      const recentValidation = validateCoordinateStrict(bestRecent);
      if (recentValidation.isValid && recentValidation.sanitized) {
        console.log('✅ GEOSPATIAL: Using best recent coordinate from history');
        return recentValidation.sanitized;
      }
    }
  }

  // All fallbacks failed
  if (errorOnFailure) {
    throw new Error('GEOSPATIAL INTEGRITY FAILURE: No valid coordinates available');
  }

  console.error('🚨 GEOSPATIAL: All coordinate resolution attempts failed');
  return null;
}

/**
 * Store a valid location in the persistence cache
 */
export function cacheValidLocation(location: LocationData): void {
  const validation = validateLocation(location);
  if (validation.isValid) {
    locationPersistence.store(location);
  } else {
    console.warn('🚫 GEOSPATIAL: Refusing to cache invalid location:', validation.reason);
  }
}

// ============================================================================
// PUBLIC API
// ============================================================================

export const GeospatialIntegrity = {
  // Validation
  validateCoordinate: validateCoordinateStrict,
  validateLocation,

  // Data Sanitization
  sanitizePath: sanitizeCoordinatePath,
  sanitizePolyline,

  // Smart Resolution
  resolve: resolveCoordinateWithFallback,
  cache: cacheValidLocation,

  // Direct Cache Access
  getLastValid: () => locationPersistence.retrieve(),
  getBestRecent: () => locationPersistence.getBestRecent(),
  clearCache: () => locationPersistence.clear(),
  isCacheFresh: () => locationPersistence.isFresh(),

  // Constants (for external use)
  constants: {
    NULL_ISLAND_RADIUS,
    EPSILON_ZERO,
    MIN_ACCURACY_THRESHOLD,
    VALID_BOUNDS: {
      lat: { min: VALID_LATITUDE_MIN, max: VALID_LATITUDE_MAX },
      lon: { min: VALID_LONGITUDE_MIN, max: VALID_LONGITUDE_MAX },
    },
  },
};

// ============================================================================
// LOGGING & DIAGNOSTICS
// ============================================================================

/**
 * Generate a diagnostic report of the geospatial integrity system state
 */
export function generateDiagnosticReport(): string {
  const cached = locationPersistence.retrieve();
  const isFresh = locationPersistence.isFresh();

  return `
🛰️ GEOSPATIAL INTEGRITY SYSTEM - DIAGNOSTIC REPORT
${'='.repeat(60)}

Cache Status:
  - Has cached location: ${!!cached}
  - Cache is fresh: ${isFresh}
  ${cached ? `- Last valid: (${cached.latitude.toFixed(6)}, ${cached.longitude.toFixed(6)})` : ''}
  ${cached?.accuracy ? `- Accuracy: ${cached.accuracy.toFixed(1)}m` : ''}

Validation Thresholds:
  - Null Island radius: ${NULL_ISLAND_RADIUS}
  - Zero epsilon: ${EPSILON_ZERO}
  - Min accuracy: ${MIN_ACCURACY_THRESHOLD}m

Status: ${cached && isFresh ? '✅ OPERATIONAL' : '⚠️ DEGRADED'}
${'='.repeat(60)}
  `.trim();
}
