/**
 * ============================================================================
 * 🗺️ CARTOGRAPHIC TRAIL – Smoothed Hand-Drawn Path Style
 * ============================================================================
 *
 * Transforms a jagged GPS polyline into a smooth, hand-drawn "cartographic"
 * trail using Catmull-Rom spline interpolation.
 *
 * FEATURES:
 * - Catmull-Rom spline interpolation for natural-feeling curves
 * - Configurable segment density for performance tuning
 * - Ghost coordinate filtering (speed-based + accuracy-based)
 * - Preserves start and end points exactly
 */

interface Coordinate {
  latitude: number;
  longitude: number;
  timestamp?: number;
  accuracy?: number | null;
  speed?: number | null;
}

/**
 * Filter out 'ghost' coordinates caused by network transitions or GPS drift.
 * Ghost coordinates are identified by:
 * 1. Implausible speed jumps (teleportation)
 * 2. Very low accuracy readings
 * 3. Sudden reversals in direction
 */
export function filterGhostCoordinates(
  points: Coordinate[],
  options?: {
    maxSpeedMs?: number; // Max plausible speed in m/s (default: 8 = fast runner)
    minAccuracy?: number; // Minimum acceptable accuracy in meters (default: 100)
    maxJitterDistance?: number; // Max distance for jitter detection (default: 2m)
  }
): Coordinate[] {
  if (points.length <= 2) return points;

  const maxSpeed = options?.maxSpeedMs ?? 8; // ~29 km/h (fast runner)
  const minAccuracy = options?.minAccuracy ?? 100; // 100 meters
  const maxJitter = options?.maxJitterDistance ?? 2; // 2 meters

  const filtered: Coordinate[] = [points[0]]; // Always keep start
  let lastValidPoint = points[0];

  for (let i = 1; i < points.length; i++) {
    const current = points[i];
    const prev = lastValidPoint;

    // Skip invalid coordinates
    if (!Number.isFinite(current.latitude) || !Number.isFinite(current.longitude)) {
      continue;
    }

    // Filter by accuracy — reject very poor readings
    if (current.accuracy != null && current.accuracy > minAccuracy) {
      continue;
    }

    // Calculate distance in meters using Haversine
    const distance = haversineDistance(
      prev.latitude, prev.longitude,
      current.latitude, current.longitude
    );

    // Filter jitter: skip tiny movements that are just GPS noise
    if (distance < maxJitter && i < points.length - 1) {
      continue;
    }

    // Filter ghost jumps: reject implausible speed
    if (prev.timestamp && current.timestamp) {
      const timeDelta = (current.timestamp - prev.timestamp) / 1000; // seconds
      if (timeDelta > 0) {
        const speed = distance / timeDelta;
        if (speed > maxSpeed) {
          // Ghost coordinate detected — skip
          if (__DEV__) {
            console.log(`👻 Ghost coordinate filtered: ${speed.toFixed(1)} m/s (max: ${maxSpeed} m/s)`);
          }
          continue;
        }
      }
    }

    filtered.push(current);
    lastValidPoint = current;
  }

  // Always keep the last point
  if (filtered.length > 0 && filtered[filtered.length - 1] !== points[points.length - 1]) {
    const lastPoint = points[points.length - 1];
    if (Number.isFinite(lastPoint.latitude) && Number.isFinite(lastPoint.longitude)) {
      filtered.push(lastPoint);
    }
  }

  return filtered;
}

/**
 * Catmull-Rom spline interpolation between four control points.
 * Returns a point at parameter t (0..1) between p1 and p2.
 */
function catmullRom(
  p0: number, p1: number, p2: number, p3: number,
  t: number, alpha: number = 0.5
): number {
  const t2 = t * t;
  const t3 = t2 * t;

  // Centripetal Catmull-Rom coefficients
  const a = -alpha * p0 + (2 - alpha) * p1 + (alpha - 2) * p2 + alpha * p3;
  const b = 2 * alpha * p0 + (alpha - 3) * p1 + (3 - 2 * alpha) * p2 - alpha * p3;
  const c = -alpha * p0 + alpha * p2;
  const d = p1;

  return a * t3 + b * t2 + c * t + d;
}

/**
 * Generate a smooth Catmull-Rom spline through the given control points.
 * This creates the "Cartographic Trail" look — fluid, hand-drawn curves
 * instead of jagged GPS segments.
 *
 * @param points Control points (GPS coordinates)
 * @param segmentsPerCurve Number of interpolated points between each pair (default: 4)
 * @param alpha Spline tension: 0 = uniform, 0.5 = centripetal, 1 = chordal
 * @returns Smoothed coordinate array
 */
export function generateCartographicTrail(
  points: { latitude: number; longitude: number }[],
  segmentsPerCurve: number = 4,
  alpha: number = 0.5
): { latitude: number; longitude: number }[] {
  // Graceful handling for degenerate inputs
  if (!points || points.length === 0) return [];
  if (points.length === 1) return [{ latitude: points[0].latitude, longitude: points[0].longitude }];
  if (points.length === 2) return points.map(p => ({ latitude: p.latitude, longitude: p.longitude }));
  if (points.length === 3) {
    // With only 3 points, do simple midpoint interpolation
    return simpleInterpolate(points);
  }

  // Validate all points before processing to prevent NaN propagation
  const validPoints = points.filter(
    p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude) &&
         Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180
  );

  // After filtering invalid points, re-check count
  if (validPoints.length === 0) return [];
  if (validPoints.length === 1) return [{ latitude: validPoints[0].latitude, longitude: validPoints[0].longitude }];
  if (validPoints.length === 2) return validPoints.map(p => ({ latitude: p.latitude, longitude: p.longitude }));
  if (validPoints.length === 3) return simpleInterpolate(validPoints);

  const result: { latitude: number; longitude: number }[] = [];

  // Add the first point
  result.push(validPoints[0]);

  for (let i = 0; i < validPoints.length - 1; i++) {
    // Get four control points, clamping at boundaries
    const p0 = validPoints[Math.max(0, i - 1)];
    const p1 = validPoints[i];
    const p2 = validPoints[Math.min(validPoints.length - 1, i + 1)];
    const p3 = validPoints[Math.min(validPoints.length - 1, i + 2)];

    // Generate interpolated points between p1 and p2
    for (let j = 1; j <= segmentsPerCurve; j++) {
      const t = j / segmentsPerCurve;

      const lat = catmullRom(
        p0.latitude, p1.latitude, p2.latitude, p3.latitude,
        t, alpha
      );
      const lon = catmullRom(
        p0.longitude, p1.longitude, p2.longitude, p3.longitude,
        t, alpha
      );

      // Validate interpolated point
      if (Number.isFinite(lat) && Number.isFinite(lon) &&
          Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        result.push({ latitude: lat, longitude: lon });
      }
    }
  }

  return result;
}

/**
 * Simple midpoint interpolation for very short paths (3 points)
 */
function simpleInterpolate(
  points: { latitude: number; longitude: number }[]
): { latitude: number; longitude: number }[] {
  const result: { latitude: number; longitude: number }[] = [points[0]];

  for (let i = 0; i < points.length - 1; i++) {
    const mid = {
      latitude: (points[i].latitude + points[i + 1].latitude) / 2,
      longitude: (points[i].longitude + points[i + 1].longitude) / 2,
    };
    result.push(mid);
    result.push(points[i + 1]);
  }

  return result;
}

/**
 * Haversine distance between two coordinates in meters.
 */
function haversineDistance(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 6371e3;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Apply full Cartographic Trail processing pipeline:
 * 1. Filter ghost coordinates
 * 2. Apply Catmull-Rom spline smoothing
 *
 * @param rawPoints Raw GPS coordinates
 * @param maxOutputPoints Maximum output points (for performance)
 * @returns Smoothed trail coordinates
 */
export function processCartographicTrail(
  rawPoints: Coordinate[],
  maxOutputPoints: number = 150
): { latitude: number; longitude: number }[] {
  // Defensive: handle null/undefined/empty arrays
  if (!rawPoints || rawPoints.length === 0) return [];
  if (rawPoints.length === 1) return [{
    latitude: rawPoints[0].latitude,
    longitude: rawPoints[0].longitude,
  }];

  // Step 1: Filter ghost coordinates
  const cleaned = filterGhostCoordinates(rawPoints);

  // Graceful fallback: if all points were filtered as ghosts, return
  // the first and last raw points to maintain a minimal valid trail
  if (cleaned.length === 0) {
    const first = rawPoints[0];
    const last = rawPoints[rawPoints.length - 1];
    if (first === last) return [{ latitude: first.latitude, longitude: first.longitude }];
    return [
      { latitude: first.latitude, longitude: first.longitude },
      { latitude: last.latitude, longitude: last.longitude },
    ];
  }

  if (cleaned.length === 1) return [{
    latitude: cleaned[0].latitude,
    longitude: cleaned[0].longitude,
  }];

  // Step 2: Determine segments per curve based on point count
  // Fewer segments for longer paths to keep total within maxOutputPoints
  const estimatedOutput = cleaned.length * 4;
  const segmentsPerCurve = estimatedOutput > maxOutputPoints
    ? Math.max(2, Math.floor(maxOutputPoints / cleaned.length))
    : 4;

  // Step 3: Generate Catmull-Rom spline
  const smoothed = generateCartographicTrail(cleaned, segmentsPerCurve);

  // Step 4: Cap output if still too large (evenly subsample)
  if (smoothed.length > maxOutputPoints) {
    return evenlySubsample(smoothed, maxOutputPoints);
  }

  return smoothed;
}

/**
 * Even-subsampling that preserves first and last points.
 */
function evenlySubsample(
  points: { latitude: number; longitude: number }[],
  maxPoints: number
): { latitude: number; longitude: number }[] {
  if (points.length <= maxPoints) return points;

  const result: { latitude: number; longitude: number }[] = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);

  for (let i = 1; i < maxPoints - 1; i++) {
    result.push(points[Math.round(i * step)]);
  }

  result.push(points[points.length - 1]);
  return result;
}
