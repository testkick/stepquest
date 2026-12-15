/**
 * MASTER REGION VALIDATOR - Absolute Firewall
 *
 * This is the FINAL, UNBREAKABLE defense against invalid map coordinates.
 * No region with (0,0) or invalid coordinates will ever pass through.
 *
 * Use this validator at the HIGHEST LEVEL before ANY map state changes.
 */

import { Region } from 'react-native-maps';
import { isValidCoordinate, isValidCoordinateFast } from './coordinateValidation';

/**
 * Vancouver default - High quality fallback
 */
export const PREMIUM_FALLBACK_REGION: Region = {
  latitude: 49.2827,
  longitude: -123.1207,
  latitudeDelta: 0.01,
  longitudeDelta: 0.01,
};

/**
 * MASTER VALIDATOR - Validates a region with ZERO tolerance
 *
 * This function will NEVER allow (0,0) or any invalid coordinates.
 * If validation fails, it returns the premium fallback region.
 *
 * @param region - Region to validate
 * @param fallback - Fallback region if validation fails (defaults to Vancouver)
 * @param fast - Use fast validation (skips expensive checks) - default false
 * @returns Validated region (original if valid, fallback if invalid)
 */
export function validateRegion(
  region: Region | null | undefined,
  fallback: Region = PREMIUM_FALLBACK_REGION,
  fast: boolean = false
): Region {
  // Guard: Null/undefined check
  if (!region) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: NULL/UNDEFINED region provided - Using fallback');
    }
    return fallback;
  }

  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;

  // Guard: Check for undefined/null properties
  if (
    latitude === undefined || latitude === null ||
    longitude === undefined || longitude === null ||
    latitudeDelta === undefined || latitudeDelta === null ||
    longitudeDelta === undefined || longitudeDelta === null
  ) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Region has null/undefined properties', region);
    }
    return fallback;
  }

  // Guard: ABSOLUTE (0,0) BLOCKADE - First line of defense
  if (latitude === 0 && longitude === 0) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: NULL ISLAND (0,0) BLOCKED - Using fallback');
    }
    return fallback;
  }

  // Guard: Near-zero check (epsilon check)
  const EPSILON = 0.00001;
  if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Near-zero coordinates blocked', { latitude, longitude });
    }
    return fallback;
  }

  // Guard: Validate using coordinate validators
  const coordToValidate = { latitude, longitude };
  const validatorFn = fast ? isValidCoordinateFast : isValidCoordinate;

  if (!validatorFn(coordToValidate)) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Invalid coordinates detected', region);
    }
    return fallback;
  }

  // Guard: Check deltas are reasonable
  if (latitudeDelta <= 0 || longitudeDelta <= 0) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Invalid deltas (must be positive)', { latitudeDelta, longitudeDelta });
    }
    return fallback;
  }

  if (latitudeDelta > 180 || longitudeDelta > 180) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Deltas too large (world zoom)', { latitudeDelta, longitudeDelta });
    }
    return fallback;
  }

  // Guard: Check for NaN/Infinity in deltas
  if (
    !isFinite(latitudeDelta) || isNaN(latitudeDelta) ||
    !isFinite(longitudeDelta) || isNaN(longitudeDelta)
  ) {
    if (__DEV__) {
      console.error('REGION VALIDATOR: Invalid deltas (NaN or Infinity)', { latitudeDelta, longitudeDelta });
    }
    return fallback;
  }

  // ALL CHECKS PASSED - Region is valid
  return region;
}

/**
 * STRICT VALIDATION - Will throw if region is invalid
 * Use this when you absolutely need to know if a region is invalid
 * and want to handle the error explicitly
 */
export function validateRegionStrict(region: Region | null | undefined): Region {
  if (!region) {
    throw new Error('REGION VALIDATOR: Region is null or undefined');
  }

  const validatedRegion = validateRegion(region, PREMIUM_FALLBACK_REGION);

  // If validation returned the fallback, the original was invalid
  if (validatedRegion === PREMIUM_FALLBACK_REGION) {
    throw new Error('REGION VALIDATOR: Region failed validation');
  }

  return validatedRegion;
}

/**
 * Check if a region is valid WITHOUT modifying it
 * Returns boolean only, no fallback
 */
export function isRegionValid(region: Region | null | undefined, fast: boolean = false): boolean {
  if (!region) return false;

  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;

  // Check for null/undefined
  if (
    latitude === undefined || latitude === null ||
    longitude === undefined || longitude === null ||
    latitudeDelta === undefined || latitudeDelta === null ||
    longitudeDelta === undefined || longitudeDelta === null
  ) {
    return false;
  }

  // Check for (0,0)
  if (latitude === 0 && longitude === 0) {
    return false;
  }

  // Near-zero check
  const EPSILON = 0.00001;
  if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) {
    return false;
  }

  // Validate coordinate
  const validatorFn = fast ? isValidCoordinateFast : isValidCoordinate;
  if (!validatorFn({ latitude, longitude })) {
    return false;
  }

  // Check deltas
  if (latitudeDelta <= 0 || longitudeDelta <= 0 || latitudeDelta > 180 || longitudeDelta > 180) {
    return false;
  }

  // Check for NaN/Infinity in deltas
  if (
    !isFinite(latitudeDelta) || isNaN(latitudeDelta) ||
    !isFinite(longitudeDelta) || isNaN(longitudeDelta)
  ) {
    return false;
  }

  return true;
}

/**
 * Create a safe region from a coordinate
 * Useful for creating initial regions or fallbacks
 */
export function createSafeRegion(
  coord: { latitude: number; longitude: number },
  latitudeDelta: number = 0.01,
  longitudeDelta: number = 0.01
): Region {
  // Validate the coordinate first
  if (!isValidCoordinate(coord)) {
    if (__DEV__) {
      console.error('REGION CREATOR: Invalid coordinate provided, using fallback');
    }
    return PREMIUM_FALLBACK_REGION;
  }

  // Validate deltas
  if (latitudeDelta <= 0 || longitudeDelta <= 0 || latitudeDelta > 180 || longitudeDelta > 180) {
    if (__DEV__) {
      console.error('REGION CREATOR: Invalid deltas, using defaults');
    }
    latitudeDelta = 0.01;
    longitudeDelta = 0.01;
  }

  return {
    latitude: coord.latitude,
    longitude: coord.longitude,
    latitudeDelta,
    longitudeDelta,
  };
}
