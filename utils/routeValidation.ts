/**
 * Route Validation Utility
 *
 * Provides strict validation for route data before rendering to eliminate
 * visual popping and ensure no invalid routes (including (0,0) coordinates)
 * are ever displayed on the map.
 *
 * This is the FINAL GUARD that prevents any invalid route from reaching
 * the rendering layer.
 */

export interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface RouteValidationResult {
  isValid: boolean;
  reason?: string;
  validCoordinates?: RouteCoordinate[];
}

/**
 * Validates a single coordinate with strict geospatial rules
 *
 * @param coord - The coordinate to validate
 * @returns true if the coordinate is valid, false otherwise
 */
export function isValidRouteCoordinate(
  coord: RouteCoordinate | null | undefined
): boolean {
  // Check 1: Must exist
  if (!coord) {
    return false;
  }

  // Check 2: Must have defined lat/lon
  if (
    coord.latitude === undefined ||
    coord.longitude === undefined ||
    coord.latitude === null ||
    coord.longitude === null
  ) {
    return false;
  }

  // Check 3: Must be finite numbers (not NaN, not Infinity)
  if (
    !isFinite(coord.latitude) ||
    !isFinite(coord.longitude) ||
    isNaN(coord.latitude) ||
    isNaN(coord.longitude)
  ) {
    return false;
  }

  // Check 4: Reject EXACT (0,0) - Null Island
  if (coord.latitude === 0 && coord.longitude === 0) {
    return false;
  }

  // Check 5: Reject near-zero (within 1 meter of Null Island)
  const EPSILON = 0.00001; // ~1.1 meters
  if (
    Math.abs(coord.latitude) < EPSILON &&
    Math.abs(coord.longitude) < EPSILON
  ) {
    return false;
  }

  // Check 6: Must be within valid geographic bounds
  if (Math.abs(coord.latitude) > 90 || Math.abs(coord.longitude) > 180) {
    return false;
  }

  return true;
}

/**
 * Validates an entire route path with ZERO tolerance for invalid coordinates
 *
 * If ANY coordinate in the path is invalid, the ENTIRE route is rejected.
 * This prevents partial routes or routes with (0,0) coordinates from ever
 * being displayed.
 *
 * @param coordinates - Array of coordinates to validate
 * @param minCoordinates - Minimum number of coordinates required (default: 2)
 * @param routeId - Optional identifier for logging
 * @returns Validation result with reason if invalid
 */
export function validateRouteForRendering(
  coordinates: RouteCoordinate[] | null | undefined,
  minCoordinates: number = 2,
  routeId?: string
): RouteValidationResult {
  const logPrefix = routeId ? `[${routeId}]` : '';

  // Check 1: Path data must exist
  if (!coordinates) {
    const reason = `${logPrefix} Route is null or undefined`;
    if (__DEV__) {
      console.warn(`🚫 ROUTE VALIDATION FAILED: ${reason}`);
    }
    return { isValid: false, reason };
  }

  // Check 2: Path must not be empty
  if (!Array.isArray(coordinates) || coordinates.length === 0) {
    const reason = `${logPrefix} Route has zero length`;
    if (__DEV__) {
      console.warn(`🚫 ROUTE VALIDATION FAILED: ${reason}`);
    }
    return { isValid: false, reason };
  }

  // Check 3: Path must have minimum number of coordinates
  if (coordinates.length < minCoordinates) {
    const reason = `${logPrefix} Insufficient coordinates (${coordinates.length} < ${minCoordinates})`;
    if (__DEV__) {
      console.warn(`🚫 ROUTE VALIDATION FAILED: ${reason}`);
    }
    return { isValid: false, reason };
  }

  // Check 4: ALL coordinates must be valid (ZERO tolerance policy)
  const invalidCoordinates: number[] = [];
  for (let i = 0; i < coordinates.length; i++) {
    if (!isValidRouteCoordinate(coordinates[i])) {
      invalidCoordinates.push(i);
    }
  }

  if (invalidCoordinates.length > 0) {
    const reason = `${logPrefix} Contains ${invalidCoordinates.length} invalid coordinate(s) at indices: ${invalidCoordinates.join(', ')}`;
    if (__DEV__) {
      console.error(`🚫 ROUTE VALIDATION FAILED: ${reason}`);
      // Log first invalid coordinate for debugging
      const firstInvalidIdx = invalidCoordinates[0];
      console.error(`   First invalid coordinate [${firstInvalidIdx}]:`, coordinates[firstInvalidIdx]);
    }
    return { isValid: false, reason };
  }

  // ALL CHECKS PASSED - Route is safe to render
  if (__DEV__) {
    console.log(`✅ ROUTE VALIDATION PASSED ${logPrefix}: ${coordinates.length} valid coordinates`);
  }

  return {
    isValid: true,
    validCoordinates: coordinates,
  };
}

/**
 * Validates and filters a route path, removing invalid coordinates
 *
 * Unlike validateRouteForRendering, this function is PERMISSIVE and will
 * filter out invalid coordinates while keeping the valid ones.
 *
 * Use this for data sanitization, not for final rendering validation.
 *
 * @param coordinates - Array of coordinates to filter
 * @param minCoordinates - Minimum number of valid coordinates required
 * @param routeId - Optional identifier for logging
 * @returns Validation result with filtered coordinates
 */
export function filterAndValidateRoute(
  coordinates: RouteCoordinate[] | null | undefined,
  minCoordinates: number = 2,
  routeId?: string
): RouteValidationResult {
  const logPrefix = routeId ? `[${routeId}]` : '';

  if (!coordinates || !Array.isArray(coordinates) || coordinates.length === 0) {
    return { isValid: false, reason: `${logPrefix} No coordinates provided` };
  }

  // Filter out invalid coordinates
  const validCoordinates = coordinates.filter((coord, index) => {
    const isValid = isValidRouteCoordinate(coord);
    if (!isValid && __DEV__) {
      console.warn(`🚫 ${logPrefix} Filtered out invalid coordinate at index ${index}:`, coord);
    }
    return isValid;
  });

  // Check if we have enough valid coordinates after filtering
  if (validCoordinates.length < minCoordinates) {
    const reason = `${logPrefix} Insufficient valid coordinates after filtering (${validCoordinates.length} < ${minCoordinates})`;
    if (__DEV__) {
      console.error(`🚫 ROUTE FILTER FAILED: ${reason}`);
    }
    return { isValid: false, reason };
  }

  if (__DEV__ && validCoordinates.length < coordinates.length) {
    console.warn(
      `⚠️ ${logPrefix} Filtered ${coordinates.length - validCoordinates.length} invalid coordinates (${validCoordinates.length} valid remain)`
    );
  }

  return {
    isValid: true,
    validCoordinates,
  };
}

/**
 * Quick validation check for route existence and minimum length
 *
 * This is a lightweight check that can be used in render conditions
 * without detailed logging.
 *
 * @param coordinates - Array of coordinates to check
 * @param minCoordinates - Minimum number of coordinates required
 * @returns true if the route appears valid for rendering
 */
export function hasValidRouteData(
  coordinates: RouteCoordinate[] | null | undefined,
  minCoordinates: number = 2
): boolean {
  return (
    !!coordinates &&
    Array.isArray(coordinates) &&
    coordinates.length >= minCoordinates
  );
}
