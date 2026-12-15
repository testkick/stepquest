/**
 * Geospatial Validation Utilities
 * Strict validation to prevent (0,0) "Null Island" errors and ensure coordinate integrity
 */

import { RouteCoordinate } from '@/types/mission';

/**
 * Coordinate validation result
 */
export interface CoordinateValidation {
  isValid: boolean;
  error?: string;
  coordinate?: { latitude: number; longitude: number };
}

/**
 * Route validation result
 */
export interface RouteValidation {
  isValid: boolean;
  error?: string;
  validCoordinates?: RouteCoordinate[];
  invalidCount?: number;
}

/**
 * CRITICAL: Validate a single coordinate
 * Treats (0,0) as FATAL ERROR, never as fallback
 */
export function validateCoordinate(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  context: string = 'coordinate'
): CoordinateValidation {
  // Check for null/undefined
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
    return {
      isValid: false,
      error: `${context}: null or undefined coordinate`,
    };
  }

  // Check for NaN
  if (isNaN(latitude) || isNaN(longitude)) {
    return {
      isValid: false,
      error: `${context}: NaN coordinate`,
    };
  }

  // CRITICAL: Check for (0,0) - NULL ISLAND
  if (latitude === 0 && longitude === 0) {
    return {
      isValid: false,
      error: `${context}: FATAL - Null Island (0,0) detected`,
    };
  }

  // Check for valid latitude range
  if (latitude < -90 || latitude > 90) {
    return {
      isValid: false,
      error: `${context}: Invalid latitude ${latitude} (must be -90 to 90)`,
    };
  }

  // Check for valid longitude range
  if (longitude < -180 || longitude > 180) {
    return {
      isValid: false,
      error: `${context}: Invalid longitude ${longitude} (must be -180 to 180)`,
    };
  }

  return {
    isValid: true,
    coordinate: { latitude, longitude },
  };
}

/**
 * Validate an array of route coordinates
 * Filters out invalid coordinates and ensures minimum viable route
 */
export function validateRoute(
  coordinates: RouteCoordinate[],
  minPoints: number = 2
): RouteValidation {
  if (!coordinates || coordinates.length === 0) {
    return {
      isValid: false,
      error: 'Route is empty',
    };
  }

  const validCoordinates: RouteCoordinate[] = [];
  let invalidCount = 0;

  for (let i = 0; i < coordinates.length; i++) {
    const coord = coordinates[i];
    const validation = validateCoordinate(coord.latitude, coord.longitude, `Route point ${i}`);

    if (validation.isValid && validation.coordinate) {
      validCoordinates.push({
        latitude: validation.coordinate.latitude,
        longitude: validation.coordinate.longitude,
        timestamp: coord.timestamp,
      });
    } else {
      invalidCount++;
      console.warn(`⚠️ Invalid coordinate at index ${i}:`, validation.error);
    }
  }

  if (validCoordinates.length < minPoints) {
    return {
      isValid: false,
      error: `Route has insufficient valid points (${validCoordinates.length}/${minPoints} required)`,
      invalidCount,
    };
  }

  return {
    isValid: true,
    validCoordinates,
    invalidCount,
  };
}

/**
 * Validate GeoJSON LineString coordinates
 * Ensures proper [longitude, latitude] ordering and validates all points
 */
export function validateGeoJSONLineString(
  coordinates: number[][]
): { isValid: boolean; error?: string } {
  if (!coordinates || !Array.isArray(coordinates)) {
    return { isValid: false, error: 'GeoJSON coordinates must be an array' };
  }

  if (coordinates.length < 2) {
    return { isValid: false, error: 'GeoJSON LineString must have at least 2 points' };
  }

  for (let i = 0; i < coordinates.length; i++) {
    const point = coordinates[i];

    if (!Array.isArray(point) || point.length < 2) {
      return { isValid: false, error: `Point ${i} must be [longitude, latitude]` };
    }

    const [longitude, latitude] = point;

    // Validate using standard coordinate validation
    // Note: GeoJSON uses [lng, lat] ordering!
    const validation = validateCoordinate(latitude, longitude, `GeoJSON point ${i}`);

    if (!validation.isValid) {
      return { isValid: false, error: validation.error };
    }
  }

  return { isValid: true };
}

/**
 * Convert RouteCoordinate array to GeoJSON LineString
 * WITH VALIDATION - never produces invalid GeoJSON
 */
export function toGeoJSONLineString(coordinates: RouteCoordinate[]): {
  type: 'LineString';
  coordinates: number[][];
} | null {
  const routeValidation = validateRoute(coordinates);

  if (!routeValidation.isValid || !routeValidation.validCoordinates) {
    console.error('❌ Cannot create GeoJSON from invalid route:', routeValidation.error);
    return null;
  }

  // GeoJSON uses [longitude, latitude] ordering!
  const geoJSONCoordinates = routeValidation.validCoordinates.map(coord => [
    coord.longitude,
    coord.latitude,
  ]);

  return {
    type: 'LineString',
    coordinates: geoJSONCoordinates,
  };
}

/**
 * Safe coordinate creation for MapKit
 * NEVER calls new mapkit.Coordinate without validation
 */
export function createSafeMapKitCoordinate(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  context: string = 'map'
): { latitude: number; longitude: number } | null {
  const validation = validateCoordinate(latitude, longitude, context);

  if (!validation.isValid) {
    console.error(`❌ ${context}: Cannot create coordinate -`, validation.error);
    return null;
  }

  return validation.coordinate!;
}

/**
 * Guard for React effects - ensures state is fully loaded before rendering
 */
export function isStateFullyLoaded<T>(
  state: T | null | undefined,
  requiredFields: (keyof T)[]
): boolean {
  if (!state) return false;

  for (const field of requiredFields) {
    const value = state[field];
    if (value === null || value === undefined) {
      return false;
    }
  }

  return true;
}

/**
 * Validate coordinate array for MapKit polyline rendering
 */
export function validateMapKitCoordinates(
  coordinates: { latitude: number; longitude: number }[]
): CoordinateValidation[] {
  return coordinates.map((coord, index) =>
    validateCoordinate(coord.latitude, coord.longitude, `MapKit coord ${index}`)
  );
}

/**
 * Check if two coordinates are effectively the same (within tolerance)
 */
export function areCoordsEqual(
  coord1: { latitude: number; longitude: number },
  coord2: { latitude: number; longitude: number },
  tolerance: number = 0.000001
): boolean {
  const latDiff = Math.abs(coord1.latitude - coord2.latitude);
  const lngDiff = Math.abs(coord1.longitude - coord2.longitude);

  return latDiff < tolerance && lngDiff < tolerance;
}

/**
 * Calculate bounding box from coordinates (for map region)
 */
export function calculateBoundingBox(coordinates: RouteCoordinate[]): {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  center: { latitude: number; longitude: number };
  span: { latitudeDelta: number; longitudeDelta: number };
} | null {
  const routeValidation = validateRoute(coordinates);

  if (!routeValidation.isValid || !routeValidation.validCoordinates) {
    console.error('❌ Cannot calculate bounding box from invalid route');
    return null;
  }

  const coords = routeValidation.validCoordinates;

  const minLat = Math.min(...coords.map(c => c.latitude));
  const maxLat = Math.max(...coords.map(c => c.latitude));
  const minLng = Math.min(...coords.map(c => c.longitude));
  const maxLng = Math.max(...coords.map(c => c.longitude));

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  const latDelta = (maxLat - minLat) * 1.2; // Add 20% padding
  const lngDelta = (maxLng - minLng) * 1.2;

  return {
    minLat,
    maxLat,
    minLng,
    maxLng,
    center: { latitude: centerLat, longitude: centerLng },
    span: {
      latitudeDelta: Math.max(latDelta, 0.01), // Minimum zoom
      longitudeDelta: Math.max(lngDelta, 0.01),
    },
  };
}
