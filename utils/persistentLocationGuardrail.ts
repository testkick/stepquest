/**
 * ============================================================================
 * 🛡️ PERSISTENT LOCATION GUARDRAIL
 * ============================================================================
 *
 * This module provides an ultra-robust safety system that prevents the MapView
 * from EVER jumping to invalid coordinates like (0,0) or Null Island, even
 * during GPS instability, mission transitions, or data loading states.
 *
 * KEY FEATURES:
 * - Multi-layer sticky coordinate system with prioritized fallbacks
 * - Time-based coordinate staleness detection
 * - Automatic last-known-good coordinate caching
 * - Geographic bounds validation with velocity checks
 * - Prevents momentary flickers during state transitions
 *
 * ARCHITECTURE:
 * - Primary: Current GPS location (if valid and fresh)
 * - Secondary: Last valid GPS location (within 30 seconds)
 * - Tertiary: Mission destination (if active and valid)
 * - Quaternary: Regional fallback (city/region center)
 * - Never returns (0,0) or any invalid coordinate
 */

import { LatLng } from './coordinateFirewall';
import { isCoordinateSafe } from './coordinateFirewall';

// ============================================================================
// CONSTANTS
// ============================================================================

/** Maximum age for a coordinate to be considered "fresh" (30 seconds) */
const MAX_COORDINATE_AGE_MS = 30000;

/** Maximum realistic speed for walking/running (15 m/s = 54 km/h) */
const MAX_REALISTIC_VELOCITY_MPS = 15;

/** Minimum distance between coordinates to trigger velocity check (meters) */
const MIN_DISTANCE_FOR_VELOCITY_CHECK = 50;

/** Ultra-tight epsilon for (0,0) detection (1 meter) */
const EPSILON_PARANOID = 0.00001;

// ============================================================================
// TYPES
// ============================================================================

interface TimestampedCoordinate {
  coordinate: LatLng;
  timestamp: number;
  source: 'gps' | 'destination' | 'fallback' | 'regional';
  confidence: number; // 0-1, higher = more reliable
}

interface GuardrailState {
  primary: TimestampedCoordinate | null;
  secondary: TimestampedCoordinate | null;
  tertiary: TimestampedCoordinate | null;
  quaternary: TimestampedCoordinate | null;
}

// ============================================================================
// PERSISTENT LOCATION GUARDRAIL CLASS
// ============================================================================

export class PersistentLocationGuardrail {
  private state: GuardrailState = {
    primary: null,
    secondary: null,
    tertiary: null,
    quaternary: null,
  };

  private lastValidCoordinate: TimestampedCoordinate | null = null;
  private validationFailureCount: number = 0;
  private lastLogTimestamp: number = 0;
  private LOG_THROTTLE_MS = 5000; // Log at most once per 5 seconds

  /**
   * 🚨 PRIMARY VALIDATION: Ultra-strict coordinate safety check
   */
  private isAbsolutelySafe(coord: LatLng | null | undefined): boolean {
    if (!coord) return false;
    if (!isCoordinateSafe(coord)) return false;

    const { latitude, longitude } = coord;

    // PARANOID CHECK: Catch near-zero coordinates (within 1 meter of 0,0)
    if (Math.abs(latitude) < EPSILON_PARANOID && Math.abs(longitude) < EPSILON_PARANOID) {
      return false;
    }

    // Single-axis zero check (suspicious for real-world locations)
    if (latitude === 0 || longitude === 0) return false;

    // All checks passed
    return true;
  }

  /**
   * 🏃 VELOCITY CHECK: Detect impossible jumps between coordinates
   */
  private isRealisticVelocity(
    from: LatLng,
    to: LatLng,
    timeDeltaMs: number
  ): boolean {
    if (timeDeltaMs <= 0) return false;

    // Calculate distance using Haversine formula
    const R = 6371000; // Earth's radius in meters
    const φ1 = (from.latitude * Math.PI) / 180;
    const φ2 = (to.latitude * Math.PI) / 180;
    const Δφ = ((to.latitude - from.latitude) * Math.PI) / 180;
    const Δλ = ((to.longitude - from.longitude) * Math.PI) / 180;

    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;

    // Skip velocity check for small movements
    if (distance < MIN_DISTANCE_FOR_VELOCITY_CHECK) return true;

    // Calculate velocity (meters per second)
    const timeDeltaSec = timeDeltaMs / 1000;
    const velocity = distance / timeDeltaSec;

    const isRealistic = velocity <= MAX_REALISTIC_VELOCITY_MPS;

    if (!isRealistic && __DEV__) {
      this.throttledLog(`🚨 VELOCITY CHECK FAILED: ${velocity.toFixed(1)} m/s (max: ${MAX_REALISTIC_VELOCITY_MPS} m/s)`);
    }

    return isRealistic;
  }

  /**
   * 🕐 CHECK STALENESS: Is coordinate too old to trust?
   */
  private isStale(timestamped: TimestampedCoordinate | null): boolean {
    if (!timestamped) return true;
    const age = Date.now() - timestamped.timestamp;
    return age > MAX_COORDINATE_AGE_MS;
  }

  /**
   * 📝 THROTTLED LOGGING: Prevent console spam
   */
  private throttledLog(message: string): void {
    const now = Date.now();
    if (now - this.lastLogTimestamp >= this.LOG_THROTTLE_MS) {
      console.log(message);
      this.lastLogTimestamp = now;
    }
  }

  /**
   * 🔄 UPDATE GPS LOCATION: Primary coordinate source
   */
  updateGPSLocation(coordinate: LatLng | null | undefined): void {
    if (!coordinate || !this.isAbsolutelySafe(coordinate)) {
      this.validationFailureCount++;
      if (__DEV__) {
        this.throttledLog(`🚫 GUARDRAIL: Invalid GPS coordinate rejected (${this.validationFailureCount} failures)`);
      }
      return;
    }

    const now = Date.now();

    // Velocity check against last valid coordinate
    if (this.lastValidCoordinate) {
      const timeDelta = now - this.lastValidCoordinate.timestamp;
      if (!this.isRealisticVelocity(this.lastValidCoordinate.coordinate, coordinate, timeDelta)) {
        if (__DEV__) {
          this.throttledLog('🚫 GUARDRAIL: GPS coordinate rejected due to unrealistic velocity');
        }
        return;
      }
    }

    // Move old primary to secondary (history)
    if (this.state.primary && !this.isStale(this.state.primary)) {
      this.state.secondary = this.state.primary;
    }

    // Update primary with new GPS location
    this.state.primary = {
      coordinate,
      timestamp: now,
      source: 'gps',
      confidence: 1.0,
    };

    // Update last valid coordinate
    this.lastValidCoordinate = this.state.primary;
    this.validationFailureCount = 0;

    if (__DEV__) {
      this.throttledLog(`✅ GUARDRAIL: GPS location updated (${coordinate.latitude.toFixed(6)}, ${coordinate.longitude.toFixed(6)})`);
    }
  }

  /**
   * 🎯 UPDATE DESTINATION: Mission/quest destination
   */
  updateDestination(coordinate: LatLng | null | undefined): void {
    if (!coordinate || !this.isAbsolutelySafe(coordinate)) {
      this.state.tertiary = null;
      return;
    }

    this.state.tertiary = {
      coordinate,
      timestamp: Date.now(),
      source: 'destination',
      confidence: 0.8,
    };
  }

  /**
   * 🌍 UPDATE REGIONAL FALLBACK: City/region center
   */
  updateRegionalFallback(coordinate: LatLng | null | undefined): void {
    if (!coordinate || !this.isAbsolutelySafe(coordinate)) {
      return;
    }

    this.state.quaternary = {
      coordinate,
      timestamp: Date.now(),
      source: 'regional',
      confidence: 0.5,
    };
  }

  /**
   * 🛡️ GET SAFE COORDINATE: Returns the best available valid coordinate
   *
   * Priority:
   * 1. Fresh GPS location (< 30s old)
   * 2. Recent GPS location (last valid within 30s)
   * 3. Mission destination (if available)
   * 4. Regional fallback (if available)
   * 5. Last known coordinate (emergency fallback)
   */
  getSafeCoordinate(): LatLng | null {
    // Priority 1: Fresh GPS location
    if (this.state.primary && !this.isStale(this.state.primary)) {
      return this.state.primary.coordinate;
    }

    // Priority 2: Recent GPS location (within 30s)
    if (this.state.secondary && !this.isStale(this.state.secondary)) {
      if (__DEV__) {
        this.throttledLog('⚠️ GUARDRAIL: Using recent GPS location (primary stale)');
      }
      return this.state.secondary.coordinate;
    }

    // Priority 3: Mission destination
    if (this.state.tertiary && !this.isStale(this.state.tertiary)) {
      if (__DEV__) {
        this.throttledLog('⚠️ GUARDRAIL: Using destination coordinate (GPS unavailable)');
      }
      return this.state.tertiary.coordinate;
    }

    // Priority 4: Regional fallback
    if (this.state.quaternary) {
      if (__DEV__) {
        this.throttledLog('⚠️ GUARDRAIL: Using regional fallback (all other sources unavailable)');
      }
      return this.state.quaternary.coordinate;
    }

    // Emergency: Last known coordinate (even if stale)
    if (this.lastValidCoordinate) {
      if (__DEV__) {
        const age = Date.now() - this.lastValidCoordinate.timestamp;
        this.throttledLog(`⚠️ GUARDRAIL: Using stale last-known coordinate (${Math.floor(age / 1000)}s old)`);
      }
      return this.lastValidCoordinate.coordinate;
    }

    // Absolute fallback: No valid coordinate available
    if (__DEV__) {
      this.throttledLog('🚨 GUARDRAIL: NO VALID COORDINATE AVAILABLE');
    }
    return null;
  }

  /**
   * 📊 GET GUARDRAIL STATUS: For debugging and diagnostics
   */
  getStatus(): {
    hasPrimary: boolean;
    hasSecondary: boolean;
    hasTertiary: boolean;
    hasQuaternary: boolean;
    hasLastValid: boolean;
    validationFailures: number;
    primaryAge: number | null;
  } {
    return {
      hasPrimary: this.state.primary !== null && !this.isStale(this.state.primary),
      hasSecondary: this.state.secondary !== null && !this.isStale(this.state.secondary),
      hasTertiary: this.state.tertiary !== null && !this.isStale(this.state.tertiary),
      hasQuaternary: this.state.quaternary !== null,
      hasLastValid: this.lastValidCoordinate !== null,
      validationFailures: this.validationFailureCount,
      primaryAge: this.state.primary ? Date.now() - this.state.primary.timestamp : null,
    };
  }

  /**
   * 🔒 GET IMMUTABLE COORDINATE: Returns a frozen coordinate for safety
   */
  getImmutableCoordinate(): Readonly<LatLng> | null {
    const coord = this.getSafeCoordinate();
    if (!coord) return null;

    return Object.freeze({
      latitude: coord.latitude,
      longitude: coord.longitude,
    });
  }

  /**
   * 🧹 RESET: Clear all state (use when changing location contexts)
   */
  reset(): void {
    this.state = {
      primary: null,
      secondary: null,
      tertiary: null,
      quaternary: null,
    };
    this.validationFailureCount = 0;
    if (__DEV__) {
      console.log('🧹 GUARDRAIL: State reset');
    }
  }

  /**
   * 🔍 HAS VALID COORDINATE: Quick check if any valid coordinate exists
   */
  hasValidCoordinate(): boolean {
    return this.getSafeCoordinate() !== null;
  }
}

// ============================================================================
// SINGLETON INSTANCE
// ============================================================================

export const locationGuardrail = new PersistentLocationGuardrail();
