/**
 * ============================================================================
 * 🚪 ATOMIC TRANSACTION GATING
 * ============================================================================
 *
 * Provides exhaustive sanity checks for quest markers and route polylines.
 * Components must be HARD-UNMOUNTED (removed from JSX tree) unless
 * coordinates pass ALL gates. This prevents partial renders where one piece
 * of data updates before the other.
 */

const EPSILON = 0.00001; // ~1.1 meters
const NULL_ISLAND_RADIUS = 0.001; // ~111 meters

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface AtomicGateResult {
  /** Whether the gate is open (render allowed) */
  gateOpen: boolean;
  /** Reason for gate closure (if closed) */
  reason?: string;
  /** Gate number that failed */
  failedGate?: number;
}

/**
 * ============================================================================
 * ATOMIC GATE: Single Coordinate
 * ============================================================================
 * Exhaustive validation for a single coordinate.
 * Used for markers (user location, destinations, etc.)
 */
export function atomicGateSingleCoordinate(
  coord: Coordinate | null | undefined,
  componentName: string
): AtomicGateResult {
  // ========================================================================
  // GATE 1: Null/Undefined Check
  // ========================================================================
  if (!coord) {
    return {
      gateOpen: false,
      reason: `${componentName}: Coordinate is null/undefined`,
      failedGate: 1,
    };
  }

  if (coord.latitude === undefined || coord.longitude === undefined) {
    return {
      gateOpen: false,
      reason: `${componentName}: Coordinate missing lat/lon properties`,
      failedGate: 1,
    };
  }

  // ========================================================================
  // GATE 2: Type Validation
  // ========================================================================
  if (typeof coord.latitude !== 'number' || typeof coord.longitude !== 'number') {
    return {
      gateOpen: false,
      reason: `${componentName}: Coordinate lat/lon are not numbers`,
      failedGate: 2,
    };
  }

  // ========================================================================
  // GATE 3: NaN/Infinity Check
  // ========================================================================
  if (!Number.isFinite(coord.latitude) || !Number.isFinite(coord.longitude)) {
    return {
      gateOpen: false,
      reason: `${componentName}: Coordinate contains NaN/Infinity`,
      failedGate: 3,
    };
  }

  // ========================================================================
  // GATE 4: Exact Null Island (CRITICAL - Primary Defense)
  // ========================================================================
  if (coord.latitude === 0 && coord.longitude === 0) {
    if (__DEV__) {
      console.error(`🚫 ATOMIC GATE [${componentName}]: EXACT NULL ISLAND (0,0) DETECTED - GATE CLOSED`);
    }
    return {
      gateOpen: false,
      reason: `${componentName}: Exact Null Island (0,0)`,
      failedGate: 4,
    };
  }

  // ========================================================================
  // GATE 5: Null Island Radius Check (REFINED - Catches initialization bugs)
  // ========================================================================
  // This catches coordinates within ~111 meters of (0,0), which indicates
  // an initialization bug or GPS failure, NOT a legitimate location.
  // Note: Valid locations on the Prime Meridian or Equator will pass this test
  // because they're far from (0,0) - e.g., (0, 51.477) is London!
  const distanceFromNullIsland = Math.sqrt(
    coord.latitude * coord.latitude + coord.longitude * coord.longitude
  );
  if (distanceFromNullIsland < NULL_ISLAND_RADIUS) {
    if (__DEV__) {
      console.error(`🚫 ATOMIC GATE [${componentName}]: Within Null Island radius - GATE CLOSED`, {
        distance: distanceFromNullIsland.toFixed(6),
        threshold: NULL_ISLAND_RADIUS,
        coords: { lat: coord.latitude, lon: coord.longitude },
      });
    }
    return {
      gateOpen: false,
      reason: `${componentName}: Within Null Island radius`,
      failedGate: 5,
    };
  }

  // ========================================================================
  // GATE 6: Near-Zero Epsilon Check (REFINED - Both coordinates must be near-zero)
  // ========================================================================
  // IMPORTANT: This now only rejects if BOTH lat AND lon are near-zero.
  // This allows valid coordinates like:
  // - (0, 51.477) = Prime Meridian in London ✅
  // - (-23.5, 0) = Equator in Africa ✅
  // But still catches initialization bugs like:
  // - (0.000001, 0.000001) = Suspiciously close to Null Island ❌
  if (Math.abs(coord.latitude) < EPSILON && Math.abs(coord.longitude) < EPSILON) {
    if (__DEV__) {
      console.error(`🚫 ATOMIC GATE [${componentName}]: Both coordinates near-zero - GATE CLOSED`, {
        lat: coord.latitude,
        lon: coord.longitude,
        epsilon: EPSILON,
      });
    }
    return {
      gateOpen: false,
      reason: `${componentName}: Both coordinates near-zero (within epsilon)`,
      failedGate: 6,
    };
  }

  // ========================================================================
  // GATE 8: Geographic Bounds Check
  // ========================================================================
  if (Math.abs(coord.latitude) > 90 || Math.abs(coord.longitude) > 180) {
    console.error(`🚫 ATOMIC GATE [${componentName}]: Out of geographic bounds - GATE CLOSED`, {
      lat: coord.latitude,
      lon: coord.longitude,
    });
    return {
      gateOpen: false,
      reason: `${componentName}: Out of bounds (lat: ${coord.latitude}, lon: ${coord.longitude})`,
      failedGate: 8,
    };
  }

  // ========================================================================
  // ALL GATES PASSED
  // ========================================================================
  return {
    gateOpen: true,
  };
}

/**
 * ============================================================================
 * ATOMIC GATE: Coordinate Pair (Start + End)
 * ============================================================================
 * Exhaustive validation for a pair of coordinates (e.g., route start/end).
 * Used for polylines and route rendering.
 * BOTH coordinates must pass ALL gates for the gate to open.
 */
export function atomicGateCoordinatePair(
  start: Coordinate | null | undefined,
  end: Coordinate | null | undefined,
  componentName: string
): AtomicGateResult {
  // Validate start coordinate
  const startResult = atomicGateSingleCoordinate(start, `${componentName} [START]`);
  if (!startResult.gateOpen) {
    return startResult;
  }

  // Validate end coordinate
  const endResult = atomicGateSingleCoordinate(end, `${componentName} [END]`);
  if (!endResult.gateOpen) {
    return endResult;
  }

  // Additional validation: start and end should not be identical (suspicious)
  if (start && end) {
    const sameCoordinate =
      Math.abs(start.latitude - end.latitude) < EPSILON &&
      Math.abs(start.longitude - end.longitude) < EPSILON;

    if (sameCoordinate) {
      console.warn(`⚠️ ATOMIC GATE [${componentName}]: Start and end coordinates are identical`, {
        start,
        end,
      });
      // Still allow render, but log warning
    }
  }

  return {
    gateOpen: true,
  };
}

/**
 * ============================================================================
 * ATOMIC GATE: Coordinate Array
 * ============================================================================
 * Purges invalid coordinates from an array and validates the result.
 * Returns only valid coordinates and a gate status.
 */
export function atomicGateCoordinateArray(
  coords: Coordinate[] | null | undefined,
  componentName: string,
  minRequired: number = 2
): { gateOpen: boolean; validCoords: Coordinate[]; reason?: string } {
  // ========================================================================
  // GATE 1: Array Existence
  // ========================================================================
  if (!coords || !Array.isArray(coords)) {
    return {
      gateOpen: false,
      validCoords: [],
      reason: `${componentName}: Coordinate array is null/undefined or not an array`,
    };
  }

  // ========================================================================
  // GATE 2: Purge Invalid Coordinates
  // ========================================================================
  const validCoords = coords.filter((coord, index) => {
    const result = atomicGateSingleCoordinate(coord, `${componentName}[${index}]`);
    if (!result.gateOpen) {
      console.warn(`🚫 ATOMIC GATE [${componentName}]: Removed invalid coordinate at index ${index}`, {
        coord,
        reason: result.reason,
      });
      return false;
    }
    return true;
  });

  // ========================================================================
  // GATE 3: Minimum Count Check
  // ========================================================================
  if (validCoords.length < minRequired) {
    return {
      gateOpen: false,
      validCoords,
      reason: `${componentName}: Not enough valid coordinates (${validCoords.length}/${minRequired})`,
    };
  }

  return {
    gateOpen: true,
    validCoords,
  };
}

/**
 * ============================================================================
 * PROP-LEVEL KILL SWITCH (REFINED)
 * ============================================================================
 * Final firewall for component props. Use this as a last-resort check
 * directly in render logic. Now uses the same refined logic as atomic gates.
 */
export function propLevelKillSwitch(
  coord: Coordinate | null | undefined,
  componentName: string
): boolean {
  // Hard kill if coordinate is null
  if (!coord) {
    if (__DEV__) {
      console.error(`🔴 PROP KILL SWITCH [${componentName}]: Coordinate is null`);
    }
    return true; // Kill render
  }

  // Hard kill if exactly (0,0) - Null Island
  if (coord.latitude === 0 && coord.longitude === 0) {
    if (__DEV__) {
      console.error(`🔴 PROP KILL SWITCH [${componentName}]: Exact Null Island detected - RENDER KILLED`);
    }
    return true; // Kill render
  }

  // Hard kill if within Null Island radius (~111 meters of 0,0)
  const distanceFromNullIsland = Math.sqrt(
    coord.latitude * coord.latitude + coord.longitude * coord.longitude
  );
  if (distanceFromNullIsland < NULL_ISLAND_RADIUS) {
    if (__DEV__) {
      console.error(`🔴 PROP KILL SWITCH [${componentName}]: Within Null Island radius - RENDER KILLED`, {
        distance: distanceFromNullIsland.toFixed(6),
        coords: { lat: coord.latitude, lon: coord.longitude },
      });
    }
    return true; // Kill render
  }

  // Hard kill if both coordinates are near-zero (but not exactly zero)
  if (Math.abs(coord.latitude) < EPSILON && Math.abs(coord.longitude) < EPSILON) {
    if (__DEV__) {
      console.error(`🔴 PROP KILL SWITCH [${componentName}]: Both coordinates near-zero - RENDER KILLED`, {
        lat: coord.latitude,
        lon: coord.longitude,
      });
    }
    return true; // Kill render
  }

  return false; // Allow render
}
