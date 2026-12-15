/**
 * Path Simplification Utilities
 * Optimizes polyline rendering by reducing coordinate density
 * Uses Ramer-Douglas-Peucker algorithm for intelligent point reduction
 */

interface Coordinate {
  latitude: number;
  longitude: number;
}

/**
 * Calculate perpendicular distance from point to line segment
 */
function perpendicularDistance(
  point: Coordinate,
  lineStart: Coordinate,
  lineEnd: Coordinate
): number {
  const x = point.latitude;
  const y = point.longitude;
  const x1 = lineStart.latitude;
  const y1 = lineStart.longitude;
  const x2 = lineEnd.latitude;
  const y2 = lineEnd.longitude;

  const A = x - x1;
  const B = y - y1;
  const C = x2 - x1;
  const D = y2 - y1;

  const dot = A * C + B * D;
  const lenSq = C * C + D * D;
  const param = lenSq !== 0 ? dot / lenSq : -1;

  let xx, yy;

  if (param < 0) {
    xx = x1;
    yy = y1;
  } else if (param > 1) {
    xx = x2;
    yy = y2;
  } else {
    xx = x1 + param * C;
    yy = y1 + param * D;
  }

  const dx = x - xx;
  const dy = y - yy;

  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Ramer-Douglas-Peucker algorithm for path simplification
 * Reduces number of points while preserving path shape
 *
 * @param points Array of coordinates
 * @param epsilon Tolerance threshold (higher = more simplification)
 * @returns Simplified array of coordinates
 */
export function simplifyPath(
  points: Coordinate[],
  epsilon: number = 0.00005 // ~5.5 meters at equator
): Coordinate[] {
  if (points.length <= 2) {
    return points;
  }

  // Find point with maximum distance from line
  let dmax = 0;
  let index = 0;
  const end = points.length - 1;

  for (let i = 1; i < end; i++) {
    const d = perpendicularDistance(points[i], points[0], points[end]);
    if (d > dmax) {
      index = i;
      dmax = d;
    }
  }

  // If max distance is greater than epsilon, recursively simplify
  if (dmax > epsilon) {
    const leftPart = simplifyPath(points.slice(0, index + 1), epsilon);
    const rightPart = simplifyPath(points.slice(index), epsilon);

    // Concatenate without duplicating the joining point
    return leftPart.slice(0, -1).concat(rightPart);
  }

  // If max distance is less than epsilon, remove all points between start and end
  return [points[0], points[end]];
}

// ─────────────────────────────────────────────────────────────────────────────
// HARD POINT CAPS
// ─────────────────────────────────────────────────────────────────────────────
// These are absolute ceilings on the number of points passed to the native
// map bridge.  The Ramer-Douglas-Peucker pass runs first (shape-aware), and if
// the result still exceeds the cap, we even-subsample down to the cap.  This
// prevents complex urban routes from creating 80-150 point arrays that flood
// the native Polyline component and contribute to bridge memory pressure.
const MAX_POINTS_AGGRESSIVE = 50; // Preview/carousel routes — lowest native pressure
const MAX_POINTS_CONSERVATIVE = 75; // Active-mission route — slight more detail allowed

/**
 * Even-subsampling fallback: produces exactly `maxPoints` points by picking
 * evenly-spaced indices from the input.  Always keeps first and last points so
 * the route never loses its start/end anchors.
 */
function evenlySubsample(points: Coordinate[], maxPoints: number): Coordinate[] {
  if (points.length <= maxPoints) return points;
  const result: Coordinate[] = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    result.push(points[Math.round(i * step)]);
  }
  result.push(points[points.length - 1]);
  return result;
}

/**
 * Simplify path with aggressive optimization for preview/carousel usage.
 * Uses higher epsilon for faster rendering during swipes, capped at
 * MAX_POINTS_AGGRESSIVE (50 pts) to guarantee low native memory pressure.
 */
export function simplifyPathAggressive(points: Coordinate[]): Coordinate[] {
  const simplified = simplifyPath(points, 0.0001); // ~11 meters - aggressive RDP
  return evenlySubsample(simplified, MAX_POINTS_AGGRESSIVE);
}

/**
 * Simplify path with conservative optimization for active mission.
 * Preserves more detail for navigation accuracy, capped at
 * MAX_POINTS_CONSERVATIVE (75 pts) to prevent bridge memory pressure.
 */
export function simplifyPathConservative(points: Coordinate[]): Coordinate[] {
  const simplified = simplifyPath(points, 0.00003); // ~3.3 meters - preserves detail
  return evenlySubsample(simplified, MAX_POINTS_CONSERVATIVE);
}

/**
 * Calculate total reduction percentage for logging
 */
export function getSimplificationStats(
  original: Coordinate[],
  simplified: Coordinate[]
): { originalCount: number; simplifiedCount: number; reductionPercent: number } {
  const originalCount = original.length;
  const simplifiedCount = simplified.length;
  const reductionPercent = ((originalCount - simplifiedCount) / originalCount) * 100;

  return {
    originalCount,
    simplifiedCount,
    reductionPercent,
  };
}
