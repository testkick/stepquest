/**
 * ============================================================================
 * 🛤️ PATH STABILIZATION SYSTEM — Smooth, Consistent Route Recording
 * ============================================================================
 *
 * Processes walked path coordinates in real-time to produce clean, smooth trails.
 * Combines three techniques:
 *
 * 1. MINIMUM DISTANCE GATE: Only record points ≥ 4m apart
 * 2. VECTOR CONSISTENCY CHECK: Reject lateral GPS jumps when heading is stable
 * 3. REAL-TIME DOUGLAS-PEUCKER: Periodically simplify the recorded path
 *
 * The result is a path that follows the actual walked route without the "wavy"
 * artifacts caused by GPS oscillation in urban environments.
 */

import { calculateDistance } from '@/utils/pathDistance';

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Minimum distance (meters) between recorded points */
const MIN_RECORD_DISTANCE_M = 4;

/** Maximum distance (meters) before forcing a point (prevents gaps on long straight walks) */
const MAX_RECORD_DISTANCE_M = 30;

/** Number of recent points used to calculate travel heading */
const HEADING_WINDOW_SIZE = 4;

/** Maximum perpendicular deviation (meters) from the travel heading vector.
 *  Points that jump sideways more than this while heading is stable are rejected. */
const MAX_LATERAL_DEVIATION_M = 12;

/** Minimum speed (m/s) at which vector consistency filtering activates.
 *  Below this speed, the user may be turning/pivoting so we accept all points. */
const MIN_SPEED_FOR_VECTOR_CHECK = 0.3;

/** Heading stability threshold (0-1). Only filter lateral jumps when heading
 *  is this stable (prevents filtering during legitimate turns). */
const HEADING_STABILITY_THRESHOLD = 0.7;

/** Douglas-Peucker epsilon for real-time simplification (lat/lon degrees).
 *  ~4.5m at equator — removes zigzag while preserving actual turns. */
const REALTIME_RDP_EPSILON = 0.00004;

/** Trigger RDP simplification every N points added */
const RDP_SIMPLIFY_INTERVAL = 15;

// ============================================================================
// TYPES
// ============================================================================

export interface StabilizedPoint {
  latitude: number;
  longitude: number;
  timestamp: number;
}

// ============================================================================
// PATH STABILIZER CLASS
// ============================================================================

export class PathStabilizer {
  private points: StabilizedPoint[] = [];
  private rawPointCount: number = 0;
  private rejectedCount: number = 0;
  private lastRecordedPoint: StabilizedPoint | null = null;

  /**
   * Evaluate a new GPS coordinate for inclusion in the stabilized path.
   * Returns `true` if the point was accepted, `false` if rejected.
   */
  addPoint(
    latitude: number,
    longitude: number,
    timestamp?: number
  ): { accepted: boolean; points: StabilizedPoint[] } {
    const ts = timestamp ?? Date.now();
    this.rawPointCount++;

    // ── FIRST POINT: Always accept ────────────────────────────────────────
    if (!this.lastRecordedPoint) {
      const point: StabilizedPoint = { latitude, longitude, timestamp: ts };
      this.points.push(point);
      this.lastRecordedPoint = point;
      return { accepted: true, points: [...this.points] };
    }

    // ── DISTANCE GATE ─────────────────────────────────────────────────────
    const distFromLast = calculateDistance(
      this.lastRecordedPoint.latitude,
      this.lastRecordedPoint.longitude,
      latitude,
      longitude
    );

    // Too close — skip to avoid micro-jitter
    if (distFromLast < MIN_RECORD_DISTANCE_M) {
      return { accepted: false, points: [...this.points] };
    }

    // ── VECTOR CONSISTENCY CHECK ──────────────────────────────────────────
    // Only activate when we have enough history and there's meaningful movement
    if (this.points.length >= HEADING_WINDOW_SIZE && distFromLast < MAX_RECORD_DISTANCE_M) {
      const timeDelta = (ts - this.lastRecordedPoint.timestamp) / 1000;
      const speed = timeDelta > 0 ? distFromLast / timeDelta : 0;

      if (speed >= MIN_SPEED_FOR_VECTOR_CHECK) {
        const headingInfo = this.calculateTravelHeading();

        if (headingInfo.stability >= HEADING_STABILITY_THRESHOLD) {
          // Calculate lateral deviation from the travel heading vector
          const lateralDev = this.calculateLateralDeviation(
            latitude,
            longitude,
            headingInfo.bearing
          );

          if (lateralDev > MAX_LATERAL_DEVIATION_M) {
            // GPS jumped sideways while heading is stable — reject
            this.rejectedCount++;
            return { accepted: false, points: [...this.points] };
          }
        }
      }
    }

    // ── ACCEPT POINT ──────────────────────────────────────────────────────
    const point: StabilizedPoint = { latitude, longitude, timestamp: ts };
    this.points.push(point);
    this.lastRecordedPoint = point;

    // ── PERIODIC RDP SIMPLIFICATION ───────────────────────────────────────
    // Every N points, run Douglas-Peucker to remove accumulated micro-zigzags.
    // Always preserves first and last points.
    if (this.points.length > 0 && this.points.length % RDP_SIMPLIFY_INTERVAL === 0) {
      this.simplifyInPlace();
    }

    return { accepted: true, points: [...this.points] };
  }

  /**
   * Get the current stabilized path
   */
  getPath(): StabilizedPoint[] {
    return [...this.points];
  }

  /**
   * Get statistics about path stabilization effectiveness
   */
  getStats(): {
    rawPoints: number;
    stabilizedPoints: number;
    rejectedPoints: number;
    reductionPercent: number;
  } {
    const stabilizedPoints = this.points.length;
    const reductionPercent = this.rawPointCount > 0
      ? ((this.rawPointCount - stabilizedPoints) / this.rawPointCount) * 100
      : 0;

    return {
      rawPoints: this.rawPointCount,
      stabilizedPoints,
      rejectedPoints: this.rejectedCount,
      reductionPercent,
    };
  }

  /**
   * Reset the stabilizer (e.g., when starting a new mission)
   */
  reset(): void {
    this.points = [];
    this.rawPointCount = 0;
    this.rejectedCount = 0;
    this.lastRecordedPoint = null;
  }

  // ════════════════════════════════════════════════════════════════════════════
  // PRIVATE METHODS
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Calculate the dominant travel heading from the last N recorded points.
   * Uses vector averaging to handle the 0°/360° wraparound correctly.
   * Returns bearing (0-360°) and stability (0-1).
   */
  private calculateTravelHeading(): { bearing: number; stability: number } {
    const windowSize = Math.min(HEADING_WINDOW_SIZE, this.points.length - 1);
    if (windowSize < 2) return { bearing: 0, stability: 0 };

    const startIdx = this.points.length - windowSize - 1;
    let sinSum = 0;
    let cosSum = 0;

    for (let i = startIdx; i < this.points.length - 1; i++) {
      const p1 = this.points[i];
      const p2 = this.points[i + 1];
      const bearing = this.calculateBearing(p1.latitude, p1.longitude, p2.latitude, p2.longitude);
      const rad = (bearing * Math.PI) / 180;
      // Weight recent segments more heavily
      const weight = 1 + (i - startIdx) * 0.5;
      sinSum += Math.sin(rad) * weight;
      cosSum += Math.cos(rad) * weight;
    }

    const avgBearing = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;

    // Stability: resultant vector length (1 = all bearings aligned, 0 = scattered)
    const totalWeight = windowSize + (windowSize * (windowSize - 1)) / 4;
    const stability = Math.min(1, Math.sqrt(sinSum * sinSum + cosSum * cosSum) / totalWeight);

    return { bearing: avgBearing, stability };
  }

  /**
   * Calculate the perpendicular (lateral) distance of a point from the travel
   * heading vector projected from the last recorded point.
   */
  private calculateLateralDeviation(
    lat: number,
    lon: number,
    headingBearing: number
  ): number {
    if (!this.lastRecordedPoint) return 0;

    // Calculate bearing from last point to new point
    const actualBearing = this.calculateBearing(
      this.lastRecordedPoint.latitude,
      this.lastRecordedPoint.longitude,
      lat,
      lon
    );

    // Angular difference between travel heading and actual bearing
    let angleDiff = actualBearing - headingBearing;
    while (angleDiff > 180) angleDiff -= 360;
    while (angleDiff < -180) angleDiff += 360;

    // Lateral deviation = distance × sin(angle difference)
    const distance = calculateDistance(
      this.lastRecordedPoint.latitude,
      this.lastRecordedPoint.longitude,
      lat,
      lon
    );

    return Math.abs(distance * Math.sin((angleDiff * Math.PI) / 180));
  }

  /**
   * Calculate bearing between two coordinates (degrees, 0-360)
   */
  private calculateBearing(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number {
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
    const x =
      Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
      Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  /**
   * Run Douglas-Peucker simplification in-place on the accumulated path.
   * Preserves timestamps by mapping simplified points back to originals.
   */
  private simplifyInPlace(): void {
    if (this.points.length <= 3) return;

    const simplified = this.douglasPeucker(this.points, REALTIME_RDP_EPSILON);

    // Only apply if meaningful reduction occurred
    if (simplified.length < this.points.length * 0.9) {
      this.points = simplified;
    }
  }

  /**
   * Ramer-Douglas-Peucker algorithm for timestamped points.
   */
  private douglasPeucker(
    points: StabilizedPoint[],
    epsilon: number
  ): StabilizedPoint[] {
    if (points.length <= 2) return [...points];

    let dmax = 0;
    let index = 0;
    const end = points.length - 1;

    for (let i = 1; i < end; i++) {
      const d = this.perpendicularDistanceDeg(points[i], points[0], points[end]);
      if (d > dmax) {
        dmax = d;
        index = i;
      }
    }

    if (dmax > epsilon) {
      const left = this.douglasPeucker(points.slice(0, index + 1), epsilon);
      const right = this.douglasPeucker(points.slice(index), epsilon);
      return left.slice(0, -1).concat(right);
    }

    return [points[0], points[end]];
  }

  /**
   * Perpendicular distance in lat/lon degree space (fast approximation for RDP).
   */
  private perpendicularDistanceDeg(
    point: StabilizedPoint,
    lineStart: StabilizedPoint,
    lineEnd: StabilizedPoint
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

    let xx: number, yy: number;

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
}
