/**
 * Sticky Map Persistence System
 *
 * Ensures the user's position and map view NEVER jump to Null Island (0,0).
 * Maintains a permanent reference to the last valid coordinate with:
 * - Persistent storage across app restarts
 * - Default fallback city coordinates
 * - Strict logic gate for location updates
 * - Zero-tolerance for invalid coordinates
 *
 * The map is "glued" to the real world with rock-solid stability.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { GeospatialIntegrity, type Coordinate, type LocationData } from './geospatialIntegrity';

// ============================================================================
// STORAGE KEYS
// ============================================================================

const STORAGE_KEY_LAST_VALID = '@stepquest:last_valid_position';
const STORAGE_KEY_MAP_REGION = '@stepquest:last_map_region';

// ============================================================================
// DEFAULT CITY COORDINATES
// ============================================================================

/**
 * Default fallback coordinates for major cities
 * These are used when:
 * 1. App launches for the first time (no cached position)
 * 2. All location services fail
 * 3. User has never granted location permission
 */
export const DEFAULT_CITY_COORDINATES: Record<string, Coordinate> = {
  // Vancouver, Canada (default for this app)
  vancouver: {
    latitude: 49.2827,
    longitude: -123.1207,
  },
  // San Francisco, USA
  sanFrancisco: {
    latitude: 37.7749,
    longitude: -122.4194,
  },
  // New York, USA
  newYork: {
    latitude: 40.7128,
    longitude: -74.0060,
  },
  // London, UK
  london: {
    latitude: 51.5074,
    longitude: -0.1278,
  },
  // Tokyo, Japan
  tokyo: {
    latitude: 35.6762,
    longitude: 139.6503,
  },
  // Sydney, Australia
  sydney: {
    latitude: -33.8688,
    longitude: 151.2093,
  },
};

// The primary default city (change this for your target market)
const PRIMARY_DEFAULT_CITY = 'vancouver';

// ============================================================================
// TYPES
// ============================================================================

export interface StickyPosition extends LocationData {
  timestamp: number;
  source: 'gps' | 'cached' | 'default';
  isSticky: true; // Marker to distinguish from regular locations
}

export interface MapRegion extends Coordinate {
  latitudeDelta: number;
  longitudeDelta: number;
}

// ============================================================================
// STICKY MAP PERSISTENCE CLASS
// ============================================================================

class StickyMapPersistenceService {
  // In-memory cache for immediate access
  private currentStickyPosition: StickyPosition | null = null;
  private currentMapRegion: MapRegion | null = null;
  private isInitialized: boolean = false;
  private initializationPromise: Promise<void> | null = null;

  /**
   * Initialize the persistence system
   * Loads last valid position from storage or sets default
   */
  public async initialize(): Promise<void> {
    // If already initializing, wait for that to complete
    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    // If already initialized, return immediately
    if (this.isInitialized) {
      return;
    }

    // Create initialization promise
    this.initializationPromise = this._performInitialization();

    try {
      await this.initializationPromise;
    } finally {
      this.initializationPromise = null;
    }
  }

  private async _performInitialization(): Promise<void> {
    console.log('🗺️ STICKY MAP: Initializing persistence system...');

    try {
      // Try to load last valid position from storage
      const storedPosition = await AsyncStorage.getItem(STORAGE_KEY_LAST_VALID);
      const storedRegion = await AsyncStorage.getItem(STORAGE_KEY_MAP_REGION);

      if (storedPosition) {
        const parsed: StickyPosition = JSON.parse(storedPosition);

        // Validate stored position
        const validation = GeospatialIntegrity.validateCoordinate(parsed);
        if (validation.isValid) {
          this.currentStickyPosition = parsed;
          console.log('✅ STICKY MAP: Restored last valid position from storage', {
            lat: parsed.latitude.toFixed(6),
            lon: parsed.longitude.toFixed(6),
            age: Date.now() - parsed.timestamp,
          });
        } else {
          console.warn('⚠️ STICKY MAP: Stored position invalid, using default');
          this._setDefaultPosition();
        }
      } else {
        console.log('🆕 STICKY MAP: No stored position, using default city');
        this._setDefaultPosition();
      }

      // Restore map region if available
      if (storedRegion) {
        this.currentMapRegion = JSON.parse(storedRegion);
      } else if (this.currentStickyPosition) {
        // Create default region around sticky position
        this.currentMapRegion = {
          latitude: this.currentStickyPosition.latitude,
          longitude: this.currentStickyPosition.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
      }

      this.isInitialized = true;
      console.log('✅ STICKY MAP: Initialization complete');
    } catch (error) {
      console.error('🚨 STICKY MAP: Initialization error:', error);
      // Fallback to default on any error
      this._setDefaultPosition();
      this.isInitialized = true;
    }
  }

  /**
   * Set default city position
   */
  private _setDefaultPosition(): void {
    const defaultCoord = DEFAULT_CITY_COORDINATES[PRIMARY_DEFAULT_CITY];

    this.currentStickyPosition = {
      latitude: defaultCoord.latitude,
      longitude: defaultCoord.longitude,
      accuracy: null,
      timestamp: Date.now(),
      source: 'default',
      isSticky: true,
    };

    this.currentMapRegion = {
      latitude: defaultCoord.latitude,
      longitude: defaultCoord.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    console.log('🌆 STICKY MAP: Set default city position', {
      city: PRIMARY_DEFAULT_CITY,
      lat: defaultCoord.latitude.toFixed(6),
      lon: defaultCoord.longitude.toFixed(6),
    });
  }

  /**
   * STRICT LOGIC GATE: Update position ONLY if valid
   * This is the critical function that prevents Null Island jumps
   */
  public async updatePosition(newLocation: LocationData | null | undefined): Promise<boolean> {
    // Ensure initialization
    if (!this.isInitialized) {
      await this.initialize();
    }

    // GATE 1: Null/undefined check
    if (!newLocation) {
      console.log('🚫 STICKY MAP GATE: Location is null/undefined - REJECTED');
      return false;
    }

    // GATE 2: Zero coordinate check (critical for Null Island prevention)
    if (newLocation.latitude === 0 || newLocation.longitude === 0) {
      console.error('🚫 STICKY MAP GATE: Zero coordinate detected - REJECTED', {
        lat: newLocation.latitude,
        lon: newLocation.longitude,
      });
      return false;
    }

    // GATE 3: Near-zero check (epsilon)
    const EPSILON = 0.00001; // ~1.1 meters
    if (Math.abs(newLocation.latitude) < EPSILON || Math.abs(newLocation.longitude) < EPSILON) {
      console.error('🚫 STICKY MAP GATE: Near-zero coordinate detected - REJECTED', {
        lat: newLocation.latitude,
        lon: newLocation.longitude,
      });
      return false;
    }

    // GATE 4: Comprehensive validation via Geospatial Integrity
    const validation = GeospatialIntegrity.validateLocation(newLocation);
    if (!validation.isValid) {
      console.error('🚫 STICKY MAP GATE: Validation failed - REJECTED', validation.reason);
      return false;
    }

    // ALL GATES PASSED - Update sticky position
    const previousPosition = this.currentStickyPosition;

    this.currentStickyPosition = {
      latitude: newLocation.latitude,
      longitude: newLocation.longitude,
      accuracy: newLocation.accuracy ?? null,
      altitude: newLocation.altitude ?? null,
      heading: newLocation.heading ?? null,
      speed: newLocation.speed ?? null,
      timestamp: Date.now(),
      source: 'gps',
      isSticky: true,
    };

    // Update map region to center on new position
    this.currentMapRegion = {
      latitude: newLocation.latitude,
      longitude: newLocation.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    // Persist to storage (async, non-blocking)
    this._persistToStorage();

    // Log successful update
    if (previousPosition) {
      const distance = this._calculateDistance(previousPosition, this.currentStickyPosition);
      console.log('✅ STICKY MAP: Position updated', {
        lat: newLocation.latitude.toFixed(6),
        lon: newLocation.longitude.toFixed(6),
        accuracy: newLocation.accuracy?.toFixed(1) || 'N/A',
        distance: distance.toFixed(1) + 'm',
        source: 'GPS',
      });
    } else {
      console.log('✅ STICKY MAP: First valid GPS position acquired', {
        lat: newLocation.latitude.toFixed(6),
        lon: newLocation.longitude.toFixed(6),
      });
    }

    return true;
  }

  /**
   * Get current sticky position (guaranteed to be valid)
   */
  public async getStickyPosition(): Promise<StickyPosition> {
    // Ensure initialization
    if (!this.isInitialized) {
      await this.initialize();
    }

    // Should never be null after initialization, but safety check
    if (!this.currentStickyPosition) {
      console.error('🚨 STICKY MAP: No sticky position available, forcing default');
      this._setDefaultPosition();
    }

    return this.currentStickyPosition!;
  }

  /**
   * Get current sticky position synchronously (for performance-critical code)
   * Returns null if not yet initialized
   */
  public getStickyPositionSync(): StickyPosition | null {
    return this.currentStickyPosition;
  }

  /**
   * Get current map region
   */
  public async getMapRegion(): Promise<MapRegion> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    return this.currentMapRegion!;
  }

  /**
   * Update map region (for manual camera movements)
   */
  public async updateMapRegion(region: MapRegion): Promise<void> {
    // Validate region center
    const validation = GeospatialIntegrity.validateCoordinate({
      latitude: region.latitude,
      longitude: region.longitude,
    });

    if (!validation.isValid) {
      console.error('🚫 STICKY MAP: Invalid map region rejected', validation.reason);
      return;
    }

    this.currentMapRegion = { ...region };

    // Persist to storage (async, non-blocking)
    this._persistRegionToStorage();
  }

  /**
   * Check if sticky position is from default city
   */
  public isUsingDefaultCity(): boolean {
    return this.currentStickyPosition?.source === 'default';
  }

  /**
   * Get age of sticky position in milliseconds
   */
  public getStickyPositionAge(): number {
    if (!this.currentStickyPosition) return Infinity;
    return Date.now() - this.currentStickyPosition.timestamp;
  }

  /**
   * Force reset to default city (use sparingly)
   */
  public async resetToDefault(): Promise<void> {
    console.log('🔄 STICKY MAP: Resetting to default city');
    this._setDefaultPosition();
    await this._persistToStorage();
    await this._persistRegionToStorage();
  }

  /**
   * Persist position to storage (async, non-blocking)
   */
  private async _persistToStorage(): Promise<void> {
    try {
      if (this.currentStickyPosition) {
        await AsyncStorage.setItem(
          STORAGE_KEY_LAST_VALID,
          JSON.stringify(this.currentStickyPosition)
        );
      }
    } catch (error) {
      console.error('Failed to persist position:', error);
    }
  }

  /**
   * Persist region to storage (async, non-blocking)
   */
  private async _persistRegionToStorage(): Promise<void> {
    try {
      if (this.currentMapRegion) {
        await AsyncStorage.setItem(
          STORAGE_KEY_MAP_REGION,
          JSON.stringify(this.currentMapRegion)
        );
      }
    } catch (error) {
      console.error('Failed to persist region:', error);
    }
  }

  /**
   * Calculate distance between two positions (meters)
   */
  private _calculateDistance(pos1: Coordinate, pos2: Coordinate): number {
    const R = 6371e3; // Earth radius in meters
    const φ1 = (pos1.latitude * Math.PI) / 180;
    const φ2 = (pos2.latitude * Math.PI) / 180;
    const Δφ = ((pos2.latitude - pos1.latitude) * Math.PI) / 180;
    const Δλ = ((pos2.longitude - pos1.longitude) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  /**
   * Clear all stored data (for testing)
   */
  public async clearStorage(): Promise<void> {
    console.log('🗑️ STICKY MAP: Clearing storage');
    await AsyncStorage.multiRemove([STORAGE_KEY_LAST_VALID, STORAGE_KEY_MAP_REGION]);
    this.currentStickyPosition = null;
    this.currentMapRegion = null;
    this.isInitialized = false;
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

export const StickyMapPersistence = new StickyMapPersistenceService();

// ============================================================================
// CONVENIENCE FUNCTIONS
// ============================================================================

/**
 * Initialize sticky map persistence on app startup
 * Call this in your root component
 */
export async function initializeStickyMap(): Promise<void> {
  await StickyMapPersistence.initialize();
}

/**
 * Update position with strict gating
 * Returns true if position was accepted and updated
 */
export async function updateStickyPosition(location: LocationData | null | undefined): Promise<boolean> {
  return StickyMapPersistence.updatePosition(location);
}

/**
 * Get current sticky position (guaranteed valid)
 */
export async function getStickyPosition(): Promise<StickyPosition> {
  return StickyMapPersistence.getStickyPosition();
}

/**
 * Get sticky position synchronously (may be null if not initialized)
 */
export function getStickyPositionSync(): StickyPosition | null {
  return StickyMapPersistence.getStickyPositionSync();
}

/**
 * Get current map region
 */
export async function getStickyMapRegion(): Promise<MapRegion> {
  return StickyMapPersistence.getMapRegion();
}
