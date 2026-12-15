/**
 * ============================================================================
 * 🧹 BACKGROUND PATH SIMPLIFIER – Memory-Efficient Long Walk Support
 * ============================================================================
 *
 * Incrementally simplifies the walked route during long walks to prevent
 * memory growth. Uses a ring-buffer approach:
 * - Recent points (last N) are kept at full detail
 * - Older points are progressively simplified using RDP
 * - Total point count is capped to prevent native bridge pressure
 *
 * Heavy RDP calculations are deferred via InteractionManager.runAfterInteractions
 * so they never block touch handling or animations on the UI thread.
 */

import { InteractionManager } from 'react-native';

interface Coordinate {
  latitude: number;
  longitude: number;
  timestamp?: number;
}

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Maximum total points before simplification kicks in */
const SIMPLIFICATION_THRESHOLD = 200;

/** Number of recent points to keep at full detail */
const RECENT_POINTS_WINDOW = 40;

/** Target point count after simplification */
const TARGET_AFTER_SIMPLIFICATION = 100;

/** Minimum time between simplification passes (ms) */
const MIN_SIMPLIFICATION_INTERVAL = 10_000; // 10 seconds

// ============================================================================
// PERPENDICULAR DISTANCE (for RDP)
// ============================================================================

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
 * Ramer-Douglas-Peucker simplification (non-recursive iterative version
 * to avoid stack overflow on very long paths).
 */
function rdpSimplify(points: Coordinate[], epsilon: number): Coordinate[] {
  if (points.length <= 2) return points;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  // Iterative stack-based RDP
  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let maxIndex = 0;

    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistance(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        maxIndex = i;
      }
    }

    if (maxDist > epsilon) {
      keep[maxIndex] = 1;
      if (maxIndex - start > 1) stack.push([start, maxIndex]);
      if (end - maxIndex > 1) stack.push([maxIndex, end]);
    }
  }

  const result: Coordinate[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) result.push(points[i]);
  }
  return result;
}

// ============================================================================
// BACKGROUND PATH SIMPLIFIER CLASS
// ============================================================================

export class BackgroundPathSimplifier {
  private lastSimplificationTime: number = 0;
  private simplifiedHistory: Coordinate[] = [];
  private recentPoints: Coordinate[] = [];
  private isProcessing: boolean = false;
  private interactionHandle: ReturnType<typeof InteractionManager.runAfterInteractions> | null = null;

  /**
   * Add a new coordinate to the path.
   * Returns the current displayable path (simplified history + recent full-detail).
   */
  addPoint(point: Coordinate): Coordinate[] {
    this.recentPoints.push(point);

    // Check if we need to simplify
    const totalPoints = this.simplifiedHistory.length + this.recentPoints.length;

    if (totalPoints > SIMPLIFICATION_THRESHOLD && !this.isProcessing) {
      const now = Date.now();
      if (now - this.lastSimplificationTime > MIN_SIMPLIFICATION_INTERVAL) {
        this.scheduleSimplification();
      }
    }

    return this.getDisplayPath();
  }

  /**
   * Get the current displayable path.
   */
  getDisplayPath(): Coordinate[] {
    return [...this.simplifiedHistory, ...this.recentPoints];
  }

  /**
   * Get total point count (for diagnostics).
   */
  getTotalPoints(): number {
    return this.simplifiedHistory.length + this.recentPoints.length;
  }

  /**
   * Schedule simplification after current interactions complete.
   * This prevents heavy RDP calculations from blocking touch handling
   * or running animations during long-distance walks.
   */
  private scheduleSimplification(): void {
    if (this.isProcessing) return;

    this.isProcessing = true;
    this.lastSimplificationTime = Date.now();

    // Defer heavy computation until after interactions (touches, animations) are done
    this.interactionHandle = InteractionManager.runAfterInteractions(() => {
      try {
        this.executeSimplification();
      } catch (error) {
        if (__DEV__) {
          console.error('🧹 Simplification error:', error);
        }
      } finally {
        this.isProcessing = false;
        this.interactionHandle = null;
      }
    });
  }

  /**
   * Execute the actual simplification pass (runs off the interaction queue).
   * Moves old points from recentPoints into simplifiedHistory with RDP.
   */
  private executeSimplification(): void {
    // Split recent points: keep last RECENT_POINTS_WINDOW at full detail
    const splitIndex = Math.max(0, this.recentPoints.length - RECENT_POINTS_WINDOW);
    const toSimplify = this.recentPoints.slice(0, splitIndex);
    this.recentPoints = this.recentPoints.slice(splitIndex);

    if (toSimplify.length === 0) {
      return;
    }

    // Merge with existing simplified history
    const allOldPoints = [...this.simplifiedHistory, ...toSimplify];

    // Calculate target count for the old section
    const targetOldPoints = TARGET_AFTER_SIMPLIFICATION - RECENT_POINTS_WINDOW;

    if (allOldPoints.length <= targetOldPoints) {
      this.simplifiedHistory = allOldPoints;
    } else {
      // Progressive epsilon: start with fine detail, increase until we hit target
      let epsilon = 0.00002; // ~2.2 meters
      let simplified = rdpSimplify(allOldPoints, epsilon);

      // Increase epsilon until we're under target (max 5 iterations)
      let iterations = 0;
      while (simplified.length > targetOldPoints && iterations < 5) {
        epsilon *= 2;
        simplified = rdpSimplify(allOldPoints, epsilon);
        iterations++;
      }

      // Final cap: evenly subsample if still over target
      if (simplified.length > targetOldPoints) {
        const step = (simplified.length - 1) / (targetOldPoints - 1);
        const final: Coordinate[] = [simplified[0]];
        for (let i = 1; i < targetOldPoints - 1; i++) {
          final.push(simplified[Math.round(i * step)]);
        }
        final.push(simplified[simplified.length - 1]);
        simplified = final;
      }

      this.simplifiedHistory = simplified;
    }

    if (__DEV__) {
      console.log(`🧹 Path simplified: ${allOldPoints.length} → ${this.simplifiedHistory.length} (recent: ${this.recentPoints.length})`);
    }
  }

  /**
   * Reset the simplifier (e.g., when starting a new mission).
   */
  reset(): void {
    // Cancel any pending simplification
    if (this.interactionHandle) {
      this.interactionHandle.cancel();
      this.interactionHandle = null;
    }
    this.simplifiedHistory = [];
    this.recentPoints = [];
    this.lastSimplificationTime = 0;
    this.isProcessing = false;
  }

  /**
   * Get memory stats for diagnostics.
   */
  getStats(): {
    simplifiedCount: number;
    recentCount: number;
    totalCount: number;
    isProcessing: boolean;
  } {
    return {
      simplifiedCount: this.simplifiedHistory.length,
      recentCount: this.recentPoints.length,
      totalCount: this.simplifiedHistory.length + this.recentPoints.length,
      isProcessing: this.isProcessing,
    };
  }
}

/** Singleton instance for the active mission */
export const activePathSimplifier = new BackgroundPathSimplifier();
