/**
 * ============================================================================
 * 🗄️ TRUSTED COORDINATE CACHE - Last Known Good Location Persistence
 * ============================================================================
 *
 * This service maintains a "Trusted Cache" of the last confirmed valid location.
 * If a new GPS fix or API result returns null, zero, or invalid coordinates,
 * the UI will NOT update - it will "stick" to the last known good location.
 *
 * KEY BEHAVIORS:
 * - Persists across state transitions (Scanning, Carousel Swiping, Active Mission)
 * - Never accepts (0,0) or invalid coordinates
 * - Provides configurable staleness detection
 * - Supports both user location and destination caching
 *
 * CRITICAL: This cache is the SINGLE SOURCE OF TRUTH for marker positions.
 */

import {
  SanityCoordinate,
  SanityLocation,
  isCoordinateValid,
  isCoordinateValidStrict,
  calculateFusionScore,
  meetsDisplayThreshold,
  calculateDistanceMeters,
} from '@/utils/coordinateSanitySystem';

// ============================================================================
// TYPES
// ============================================================================

export interface CachedLocation extends SanityLocation {
  /** When this coordinate was cached */
  cachedAt: number;
  /** The fusion confidence score when cached */
  confidence: number;
  /** Source of this coordinate */
  source: 'gps' | 'api' | 'fallback' | 'manual';
}

export interface CacheUpdateResult {
  /** Whether the cache was updated */
  updated: boolean;
  /** The current cached coordinate */
  coordinate: SanityCoordinate | null;
  /** Reason for update/rejection */
  reason: string;
  /** Current confidence score */
  confidence: number;
}

export interface CacheConfig {
  /** Maximum age in ms before cache is considered stale (default: 5 minutes) */
  maxAgeMs: number;
  /** Minimum confidence required to accept new coordinate (default: 60) */
  minConfidence: number;
  /** Minimum distance in meters for significant update (default: 2) */
  minDistanceMeters: number;
  /** Whether to log updates (default: __DEV__) */
  enableLogging: boolean;
}

// ============================================================================
// DEFAULT CONFIG
// ============================================================================

const DEFAULT_CONFIG: CacheConfig = {
  maxAgeMs: 5 * 60 * 1000, // 5 minutes
  minConfidence: 60,
  minDistanceMeters: 2,
  enableLogging: __DEV__,
};

// ============================================================================
// TRUSTED COORDINATE CACHE CLASS
// ============================================================================

export class TrustedCoordinateCache {
  private cache: CachedLocation | null = null;
  private config: CacheConfig;
  private readonly name: string;
  private previousLocation: SanityLocation | null = null;
  private lastUpdateTime: number = 0;

  constructor(name: string, config: Partial<CacheConfig> = {}) {
    this.name = name;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Attempt to update the cache with a new coordinate
   * Will REJECT invalid, (0,0), or low-confidence coordinates
   */
  update(location: SanityLocation | null | undefined, source: CachedLocation['source'] = 'gps'): CacheUpdateResult {
    const now = Date.now();
    const timeDelta = this.lastUpdateTime ? now - this.lastUpdateTime : 1000;

    // ========================================================================
    // VALIDATION GATE 1: Null/undefined check
    // ========================================================================
    if (!location) {
      this.log('Rejected: null/undefined location');
      return this.createResult(false, 'Null/undefined location');
    }

    // ========================================================================
    // VALIDATION GATE 2: Basic coordinate validity
    // ========================================================================
    const { latitude, longitude } = location;
    if (!isCoordinateValid(location)) {
      this.log('Rejected: Invalid coordinate', { lat: latitude, lon: longitude });
      return this.createResult(false, 'Invalid coordinate');
    }

    // ========================================================================
    // VALIDATION GATE 3: Strict (0,0) check
    // ========================================================================
    if (!isCoordinateValidStrict(location)) {
      this.log('Rejected: Failed strict validation (near 0,0)', {
        lat: latitude,
        lon: longitude,
      });
      return this.createResult(false, 'Failed strict validation');
    }

    // ========================================================================
    // VALIDATION GATE 4: Confidence scoring
    // ========================================================================
    const fusionScore = calculateFusionScore(
      location.accuracy,
      this.previousLocation,
      location,
      timeDelta
    );

    if (!meetsDisplayThreshold(fusionScore)) {
      this.log('Rejected: Below confidence threshold', {
        score: fusionScore.overall,
        required: this.config.minConfidence,
      });
      return this.createResult(false, `Low confidence: ${fusionScore.overall}%`);
    }

    // ========================================================================
    // VALIDATION GATE 5: Significant movement check (avoid unnecessary updates)
    // ========================================================================
    if (this.cache && isCoordinateValid(this.cache)) {
      const distance = calculateDistanceMeters(this.cache, location);
      if (distance < this.config.minDistanceMeters) {
        // Not a significant move - but still update timestamp for freshness
        this.previousLocation = location;
        this.lastUpdateTime = now;
        this.log('Skipped: No significant movement', { distance: `${distance.toFixed(1)}m` });
        return this.createResult(false, 'No significant movement', fusionScore.overall);
      }
    }

    // ========================================================================
    // ALL GATES PASSED - Update cache
    // ========================================================================
    this.cache = {
      ...location,
      cachedAt: now,
      confidence: fusionScore.overall,
      source,
    };
    this.previousLocation = location;
    this.lastUpdateTime = now;

    this.log('Updated cache', {
      lat: location.latitude.toFixed(6),
      lon: location.longitude.toFixed(6),
      confidence: `${fusionScore.overall}%`,
      accuracy: location.accuracy ? `${location.accuracy.toFixed(1)}m` : 'N/A',
    });

    return this.createResult(true, 'Cache updated', fusionScore.overall);
  }

  /**
   * Get the current cached coordinate
   * Returns null if cache is empty or stale
   */
  get(): CachedLocation | null {
    if (!this.cache) return null;

    // Check staleness
    const age = Date.now() - this.cache.cachedAt;
    if (age > this.config.maxAgeMs) {
      this.log('Cache is stale', { ageMs: age, maxAgeMs: this.config.maxAgeMs });
      return null;
    }

    return this.cache;
  }

  /**
   * Get coordinate only (no metadata)
   */
  getCoordinate(): SanityCoordinate | null {
    const cached = this.get();
    if (!cached) return null;
    return { latitude: cached.latitude, longitude: cached.longitude };
  }

  /**
   * Get coordinate for marker rendering (frozen)
   */
  getMarkerCoordinate(): Readonly<SanityCoordinate> | null {
    const cached = this.get();
    if (!cached) return null;
    return Object.freeze({
      latitude: cached.latitude,
      longitude: cached.longitude,
    });
  }

  /**
   * Get cached coordinate or provided fallback
   * CRITICAL: Use this in marker rendering to ensure continuous display
   */
  getOrFallback(fallback: SanityCoordinate | null | undefined): SanityCoordinate | null {
    const cached = this.getCoordinate();
    if (cached) return cached;

    if (fallback && isCoordinateValid(fallback)) {
      return { latitude: fallback.latitude, longitude: fallback.longitude };
    }

    return null;
  }

  /**
   * Force set a coordinate (bypasses validation)
   * Use with EXTREME CAUTION - only for manual overrides
   */
  forceSet(location: SanityLocation, source: CachedLocation['source'] = 'manual'): void {
    if (!isCoordinateValid(location)) {
      console.error(`❌ TrustedCache [${this.name}]: Cannot force-set invalid coordinate`);
      return;
    }

    this.cache = {
      ...location,
      cachedAt: Date.now(),
      confidence: 100,
      source,
    };
    this.previousLocation = location;
    this.lastUpdateTime = Date.now();

    this.log('Force-set cache', {
      lat: location.latitude.toFixed(6),
      lon: location.longitude.toFixed(6),
    });
  }

  /**
   * Clear the cache (use during logout or reset)
   */
  clear(): void {
    this.cache = null;
    this.previousLocation = null;
    this.lastUpdateTime = 0;
    this.log('Cache cleared');
  }

  /**
   * Check if cache has a valid coordinate
   */
  hasValidCache(): boolean {
    return this.get() !== null;
  }

  /**
   * Get cache age in milliseconds
   */
  getAge(): number | null {
    if (!this.cache) return null;
    return Date.now() - this.cache.cachedAt;
  }

  /**
   * Get cache confidence score
   */
  getConfidence(): number {
    return this.cache?.confidence ?? 0;
  }

  // ========================================================================
  // PRIVATE HELPERS
  // ========================================================================

  private createResult(
    updated: boolean,
    reason: string,
    confidence: number = this.cache?.confidence ?? 0
  ): CacheUpdateResult {
    return {
      updated,
      coordinate: this.getCoordinate(),
      reason,
      confidence,
    };
  }

  private log(message: string, data?: Record<string, unknown>): void {
    if (!this.config.enableLogging) return;
    if (data) {
      console.log(`🗄️ TrustedCache [${this.name}]: ${message}`, data);
    } else {
      console.log(`🗄️ TrustedCache [${this.name}]: ${message}`);
    }
  }
}

// ============================================================================
// SINGLETON INSTANCES - Global trusted caches
// ============================================================================

/**
 * User location cache - for the green pulsing marker
 * Uses strict settings to ensure rock-solid marker positioning
 */
export const userLocationCache = new TrustedCoordinateCache('UserLocation', {
  maxAgeMs: 10 * 60 * 1000, // 10 minutes for user location
  minConfidence: 50, // More lenient for user location
  minDistanceMeters: 2,
});

/**
 * Destination cache - for goal markers
 * Uses moderate settings as destinations are typically stable
 */
export const destinationCache = new TrustedCoordinateCache('Destination', {
  maxAgeMs: 30 * 60 * 1000, // 30 minutes for destinations
  minConfidence: 40, // More lenient as API coordinates are pre-validated
  minDistanceMeters: 10,
});

/**
 * Preview cache - for carousel preview markers
 * Short-lived cache for preview coordinates
 */
export const previewCache = new TrustedCoordinateCache('Preview', {
  maxAgeMs: 2 * 60 * 1000, // 2 minutes for previews
  minConfidence: 40,
  minDistanceMeters: 5,
});

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Update all caches with a new user location
 * Returns the cached coordinate that should be used for display
 */
export function updateUserLocationGlobal(
  location: SanityLocation | null | undefined
): SanityCoordinate | null {
  const result = userLocationCache.update(location, 'gps');

  if (__DEV__ && result.updated) {
    console.log('📍 Global user location updated:', {
      lat: result.coordinate?.latitude.toFixed(6),
      lon: result.coordinate?.longitude.toFixed(6),
      confidence: `${result.confidence}%`,
    });
  }

  return result.coordinate;
}

/**
 * Get the best available user location
 * Priority: cache > fallback > null
 */
export function getBestUserLocation(
  fallback?: SanityCoordinate | null
): SanityCoordinate | null {
  return userLocationCache.getOrFallback(fallback);
}

/**
 * Clear all coordinate caches (use on logout/reset)
 */
export function clearAllCaches(): void {
  userLocationCache.clear();
  destinationCache.clear();
  previewCache.clear();
  console.log('🗑️ All coordinate caches cleared');
}
