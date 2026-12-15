/**
 * ============================================================================
 * ⚙️ INERTIAL DAMPENING ENGINE — Uber-Smooth Movement & Camera Stability
 * ============================================================================
 *
 * Core systems:
 * 1. FlightController — Predictive pathing (Vector of Intent) + deep jitter scrubbing
 * 2. StabilityGates — Speed-based camera zoom/altitude gating with minimum hold
 * 3. HeadingAverager — 2-second directional rolling average (prevents map spinning)
 * 4. AnchorLogic — Network hand-off position anchoring
 * 5. Spring interpolation configs for cinematic camera transitions
 */

import { calculateDistance } from '@/utils/locationSmoothing';

// ============================================================================
// TYPES
// ============================================================================

export interface DampenedCoordinate {
  latitude: number;
  longitude: number;
  /** Whether the position was predicted (vs confirmed GPS) */
  isPredicted: boolean;
  /** Confidence 0-100 */
  confidence: number;
}

export interface VelocityVector {
  /** Latitude change per second */
  dlat: number;
  /** Longitude change per second */
  dlon: number;
  /** Speed in m/s */
  speed: number;
  /** Bearing in degrees (0-360) */
  bearing: number;
}

export interface StabilityGateState {
  /** Whether zoom changes are currently allowed */
  zoomAllowed: boolean;
  /** Whether altitude/pitch changes are currently allowed */
  pitchAllowed: boolean;
  /** Current speed tier */
  speedTier: 'stationary' | 'walking' | 'fast';
  /** Formal camera state (includes transition states) */
  cameraState: CameraState;
  /** Recommended zoom level for current speed */
  recommendedZoom: number;
  /** Recommended pitch for current speed */
  recommendedPitch: number;
  /** Time (ms) the current speed tier has been held */
  tierHoldDuration: number;
  /** Transition progress (0-1) during ACCELERATING/DECELERATING states */
  transitionProgress: number;
}

/** Formal camera state machine states */
export type CameraState = 'STATIONARY' | 'ACCELERATING' | 'WALKING' | 'DECELERATING' | 'FAST';

export interface AnchorState {
  /** Whether position is currently anchored */
  isAnchored: boolean;
  /** The anchor coordinate (null if not anchored) */
  anchorCoordinate: { latitude: number; longitude: number } | null;
  /** Reason for anchoring */
  reason: 'network_handoff' | 'accuracy_spike' | null;
  /** Number of stable readings since anchor was set */
  stableReadingCount: number;
}

export interface DampeningReport {
  type: 'jitter_scrubbed' | 'trajectory_corrected' | 'anchor_engaged' | 'anchor_released' | 'stability_gate_triggered';
  timestamp: number;
  details: string;
  severity: 'info' | 'warning';
}

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Consecutive pings required to confirm a trajectory change */
const JITTER_CONFIRMATION_COUNT = 3;

/** Maximum deviation angle (degrees) before treating as jitter */
const JITTER_ANGLE_THRESHOLD = 45;

/** Minimum speed (m/s) to calculate meaningful bearing */
const MIN_BEARING_SPEED = 0.3;

/** Rolling window for Vector of Intent (seconds) */
const VOI_WINDOW_SECONDS = 5;

/** Minimum speed change ratio to trigger stability gate evaluation */
const SPEED_CHANGE_RATIO = 0.3;

/** Minimum time (ms) a speed tier must be held before camera changes are allowed.
 * Raised from 4000ms → 8000ms to enforce a strict 'Stability Gate' that
 * eliminates all camera popping between stationary and walking views.
 * The camera must maintain its current state for 8 full seconds before
 * transitioning, creating a deliberate, cinematic feel. */
const STABILITY_GATE_HOLD_MS = 8000;

/** Extended hold (ms) required before the camera returns to the overhead
 *  (stationary / top-down) view.  This is deliberately much longer than the
 *  standard gate because the transition back to pitch 0 is visually jarring
 *  and should only happen when the user has genuinely stopped walking for a
 *  sustained period (15-20 seconds).  17 s sits in the middle of that band. */
const STABILITY_GATE_TO_STATIONARY_MS = 17000;

/** Duration (ms) of the cinematic glide transition between camera states.
 * After the stability gate confirms a tier change, the camera interpolates
 * zoom/pitch over this duration using a heavy inertial easing curve.
 * Raised from 3000ms → 4500ms so the onset of the glide is imperceptible
 * and the full transition feels deliberate rather than "popping". */
const CINEMATIC_GLIDE_DURATION_MS = 4500;

/** Heading average window (ms) */
const HEADING_AVERAGE_WINDOW_MS = 2000;

/** Number of stable readings to release anchor */
const ANCHOR_RELEASE_COUNT = 3;

/** Accuracy threshold for anchor trigger (meters) */
const ANCHOR_ACCURACY_THRESHOLD = 40;

/** Relaxed accuracy threshold for anchor release (meters) — more forgiving than engage */
const ANCHOR_RELEASE_ACCURACY_THRESHOLD = 30;

/** Maximum time (ms) an anchor can be held before forced release */
const ANCHOR_MAX_DURATION_MS = 15000;

/** Speed tiers for camera behavior */
const SPEED_TIERS = {
  stationary: { maxSpeed: 0.5, zoom: 17, pitch: 0 },
  walking: { maxSpeed: 2.5, zoom: 18, pitch: 45 },
  fast: { maxSpeed: Infinity, zoom: 16, pitch: 55 },
} as const;

/**
 * Hysteresis bands around tier boundaries to prevent rapid toggling.
 * A user must exceed the upper bound to move UP a tier, or drop below
 * the lower bound to move DOWN. The dead zone in between keeps the
 * current tier stable even with noisy GPS speed readings.
 */
const TIER_HYSTERESIS = {
  /** stationary → walking: must exceed 0.7 m/s (not 0.5) */
  stationaryToWalking: 0.7,
  /** walking → stationary: must drop below 0.3 m/s (not 0.5) */
  walkingToStationary: 0.3,
  /** walking → fast: must exceed 3.0 m/s (not 2.5) */
  walkingToFast: 3.0,
  /** fast → walking: must drop below 2.0 m/s (not 2.5) */
  fastToWalking: 2.0,
} as const;

// ============================================================================
// FLIGHT CONTROLLER — Vector of Intent + Deep Jitter Scrubbing
// ============================================================================

interface TimestampedPosition {
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracy: number;
  speed: number;
}

export class FlightController {
  private positions: TimestampedPosition[] = [];
  private currentVelocity: VelocityVector = { dlat: 0, dlon: 0, speed: 0, bearing: 0 };
  private pendingDirectionChange: {
    bearing: number;
    confirmationCount: number;
    firstPingTimestamp: number;
  } | null = null;
  private confirmedBearing: number = 0;
  private reports: DampeningReport[] = [];
  private lastJitterScrubTime: number = 0;

  /**
   * Process a new GPS reading through the Flight Controller.
   * Returns the dampened coordinate (may be predicted if jitter is detected).
   */
  process(
    latitude: number,
    longitude: number,
    accuracy: number,
    speed: number,
    timestamp: number
  ): DampenedCoordinate {
    const newPos: TimestampedPosition = { latitude, longitude, timestamp, accuracy, speed };

    // First position — accept as-is
    if (this.positions.length === 0) {
      this.positions.push(newPos);
      return { latitude, longitude, isPredicted: false, confidence: 100 };
    }

    // Trim positions outside the VOI window
    const cutoff = timestamp - VOI_WINDOW_SECONDS * 1000;
    this.positions = this.positions.filter(p => p.timestamp > cutoff);

    // If all positions were trimmed (GPS gap > VOI window), treat as fresh start
    if (this.positions.length === 0) {
      this.positions.push(newPos);
      this.pendingDirectionChange = null;
      return { latitude, longitude, isPredicted: false, confidence: 100 };
    }

    const lastPos = this.positions[this.positions.length - 1];
    if (!lastPos) {
      // Defensive: should not happen after length check, but guard anyway
      this.positions.push(newPos);
      return { latitude, longitude, isPredicted: false, confidence: 100 };
    }
    const timeDelta = (timestamp - lastPos.timestamp) / 1000;

    if (timeDelta <= 0) {
      return { latitude, longitude, isPredicted: false, confidence: 80 };
    }

    // Calculate instantaneous velocity
    const dlat = (latitude - lastPos.latitude) / timeDelta;
    const dlon = (longitude - lastPos.longitude) / timeDelta;
    const instantSpeed = speed > 0 ? speed : calculateDistance(
      lastPos.latitude, lastPos.longitude, latitude, longitude
    ) / timeDelta;
    const instantBearing = this.calculateBearing(lastPos.latitude, lastPos.longitude, latitude, longitude);

    // ========================================================================
    // DEEP JITTER SCRUBBING: 3-ping confirmation for trajectory changes
    // ========================================================================
    if (instantSpeed > MIN_BEARING_SPEED && this.positions.length >= 2) {
      const bearingDiff = this.angleDifference(instantBearing, this.confirmedBearing);

      if (Math.abs(bearingDiff) > JITTER_ANGLE_THRESHOLD) {
        // Potential direction change detected
        if (!this.pendingDirectionChange) {
          // First ping in new direction — start confirmation
          this.pendingDirectionChange = {
            bearing: instantBearing,
            confirmationCount: 1,
            firstPingTimestamp: timestamp,
          };

          // Use predicted position along confirmed trajectory instead
          const predicted = this.predictPosition(lastPos, timeDelta);
          this.addReport('jitter_scrubbed', `Deviation ${Math.abs(bearingDiff).toFixed(0)}° detected, awaiting confirmation (1/${JITTER_CONFIRMATION_COUNT})`);

          return {
            latitude: predicted.latitude,
            longitude: predicted.longitude,
            isPredicted: true,
            confidence: 70,
          };
        }

        // Check if this ping confirms the pending change
        const pendingBearingDiff = this.angleDifference(instantBearing, this.pendingDirectionChange.bearing);

        if (Math.abs(pendingBearingDiff) < JITTER_ANGLE_THRESHOLD) {
          // Confirms the new direction
          this.pendingDirectionChange.confirmationCount++;

          if (this.pendingDirectionChange.confirmationCount >= JITTER_CONFIRMATION_COUNT) {
            // Direction change CONFIRMED — accept new trajectory
            this.confirmedBearing = instantBearing;
            this.addReport('trajectory_corrected',
              `New heading ${instantBearing.toFixed(0)}° confirmed after ${JITTER_CONFIRMATION_COUNT} pings`);
            this.pendingDirectionChange = null;

            // Accept the new position
            this.currentVelocity = { dlat, dlon, speed: instantSpeed, bearing: instantBearing };
            this.positions.push(newPos);
            return { latitude, longitude, isPredicted: false, confidence: 90 };
          }

          // Still confirming — use predicted position
          const predicted = this.predictPosition(lastPos, timeDelta);
          return {
            latitude: predicted.latitude,
            longitude: predicted.longitude,
            isPredicted: true,
            confidence: 60,
          };
        } else {
          // This ping doesn't match the pending direction — reset
          this.pendingDirectionChange = null;
        }
      } else {
        // Movement is consistent with confirmed bearing — clear any pending change
        this.pendingDirectionChange = null;
      }
    }

    // ========================================================================
    // VECTOR OF INTENT: Update confirmed velocity
    // ========================================================================
    if (this.positions.length >= 2) {
      // Weighted average of recent velocities (more recent = higher weight)
      let weightedDlat = 0;
      let weightedDlon = 0;
      let totalWeight = 0;

      for (let i = 1; i < this.positions.length; i++) {
        const p0 = this.positions[i - 1];
        const p1 = this.positions[i];
        const dt = (p1.timestamp - p0.timestamp) / 1000;
        if (dt <= 0) continue;

        const weight = Math.pow(2, i); // Exponential recency weight
        const accuracyWeight = Math.max(0.1, 1 - (p1.accuracy / 100)); // Higher accuracy = higher weight
        const combinedWeight = weight * accuracyWeight;

        weightedDlat += ((p1.latitude - p0.latitude) / dt) * combinedWeight;
        weightedDlon += ((p1.longitude - p0.longitude) / dt) * combinedWeight;
        totalWeight += combinedWeight;
      }

      // Include current reading
      const currentWeight = Math.pow(2, this.positions.length) * Math.max(0.1, 1 - (accuracy / 100));
      weightedDlat += dlat * currentWeight;
      weightedDlon += dlon * currentWeight;
      totalWeight += currentWeight;

      if (totalWeight > 0) {
        this.currentVelocity = {
          dlat: weightedDlat / totalWeight,
          dlon: weightedDlon / totalWeight,
          speed: instantSpeed,
          bearing: instantBearing,
        };
      }
    } else {
      this.currentVelocity = { dlat, dlon, speed: instantSpeed, bearing: instantBearing };
    }

    this.confirmedBearing = instantBearing;
    this.positions.push(newPos);
    return { latitude, longitude, isPredicted: false, confidence: 95 };
  }

  /** Get current velocity vector */
  getVelocity(): VelocityVector {
    return { ...this.currentVelocity };
  }

  /** Get and clear pending reports */
  drainReports(): DampeningReport[] {
    const reports = [...this.reports];
    this.reports = [];
    return reports;
  }

  /** Reset the flight controller */
  reset(): void {
    this.positions = [];
    this.currentVelocity = { dlat: 0, dlon: 0, speed: 0, bearing: 0 };
    this.pendingDirectionChange = null;
    this.confirmedBearing = 0;
    this.reports = [];
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────────────────────────────────

  private predictPosition(fromPos: TimestampedPosition, timeDelta: number): { latitude: number; longitude: number } {
    return {
      latitude: fromPos.latitude + this.currentVelocity.dlat * timeDelta,
      longitude: fromPos.longitude + this.currentVelocity.dlon * timeDelta,
    };
  }

  private calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
    const x = Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
              Math.sin((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.cos(dLon);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  /** Signed angular difference (handles 0/360 wraparound) */
  private angleDifference(a: number, b: number): number {
    let diff = a - b;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return diff;
  }

  private addReport(type: DampeningReport['type'], details: string): void {
    const now = Date.now();
    // Throttle reports
    if (type === 'jitter_scrubbed' && now - this.lastJitterScrubTime < 2000) return;
    if (type === 'jitter_scrubbed') this.lastJitterScrubTime = now;

    this.reports.push({
      type,
      timestamp: now,
      details,
      severity: type === 'jitter_scrubbed' ? 'info' : 'warning',
    });

    // Keep max 20 reports
    if (this.reports.length > 20) this.reports.shift();
  }
}

// ============================================================================
// STABILITY GATES — Speed-Based Camera Zoom/Altitude Gating
// ============================================================================

export class StabilityGates {
  /**
   * committedTier: The tier whose zoom/pitch recommendations are actively used.
   * Only changes AFTER the gate hold duration is met, preventing camera pops.
   */
  private committedTier: StabilityGateState['speedTier'] = 'stationary';
  /**
   * pendingTier: The tier the speed is currently in. May differ from committed
   * while waiting for the gate hold to confirm the transition.
   */
  private pendingTier: StabilityGateState['speedTier'] = 'stationary';
  private tierEntryTime: number = 0;
  private lastSpeed: number = 0;
  private speedHistory: { speed: number; timestamp: number }[] = [];
  private gatesLocked: boolean = true; // Start locked
  private initialized: boolean = false;

  // ── SETTLED STATE MINIMUM DURATION LOCK ─────────────────────────────────
  // After a cinematic glide completes and the camera enters a settled state
  // (WALKING or STATIONARY), prevent any tier re-evaluation for a mandatory
  // minimum duration. This eliminates the "pop" when a user briefly pauses
  // then resumes walking (or vice versa).
  private settledStateEntryTime: number = 0;
  private settledStateLocked: boolean = false;

  // ── FORMAL CAMERA STATE MACHINE ──────────────────────────────────────────
  // States: STATIONARY → ACCELERATING → WALKING → DECELERATING → STATIONARY
  // Transition states (ACCELERATING, DECELERATING) interpolate zoom/pitch
  // with a heavy inertial easing curve for cinematic glide transitions.
  private cameraState: CameraState = 'STATIONARY';
  private transitionStartTime: number = 0;
  private transitionFromZoom: number = SPEED_TIERS.stationary.zoom;
  private transitionFromPitch: number = SPEED_TIERS.stationary.pitch;
  private transitionToZoom: number = SPEED_TIERS.stationary.zoom;
  private transitionToPitch: number = SPEED_TIERS.stationary.pitch;

  /**
   * Process a speed update and evaluate stability gates.
   * Implements a formal 4-state camera state machine:
   *   STATIONARY → ACCELERATING → WALKING → DECELERATING → STATIONARY
   *
   * The 8-second stability gate prevents premature transitions, and when
   * a transition IS confirmed, zoom/pitch interpolate using a heavy
   * inertial easing curve for a cinematic glide effect.
   */
  evaluate(speed: number, timestamp: number): StabilityGateState {
    // Initialize tierEntryTime on first call to avoid instant unlock
    if (!this.initialized) {
      this.tierEntryTime = timestamp;
      this.initialized = true;
    }

    // Update speed history — 20-second window covers the full 17s asymmetric
    // stationary gate plus a small buffer for consistency checking.
    this.speedHistory.push({ speed, timestamp });
    const cutoff = timestamp - 20000;
    this.speedHistory = this.speedHistory.filter(s => s.timestamp > cutoff);

    // Use averaged speed (5-second window) instead of instantaneous to dampen GPS noise
    const avgSpeed = this.getAverageSpeed();

    // ── SETTLED STATE MINIMUM DURATION LOCK ──────────────────────────────
    // After a cinematic glide completes and the camera settles into WALKING
    // or STATIONARY, refuse to re-evaluate tier changes for a mandatory
    // minimum duration. This prevents the "pop" when a user briefly pauses
    // then resumes walking.
    //   WALKING minimum:    10 seconds
    //   STATIONARY minimum:  8 seconds
    if (this.settledStateLocked) {
      const settledDuration = timestamp - this.settledStateEntryTime;
      const minDuration = this.committedTier === 'stationary' ? 8000 : 10000;
      if (settledDuration < minDuration) {
        // Return current state unchanged — camera is locked in settled state
        const tierConfig = SPEED_TIERS[this.committedTier];
        this.lastSpeed = speed;
        return {
          zoomAllowed: false,
          pitchAllowed: false,
          speedTier: this.committedTier,
          cameraState: this.cameraState,
          recommendedZoom: tierConfig.zoom,
          recommendedPitch: tierConfig.pitch,
          tierHoldDuration: timestamp - this.tierEntryTime,
          transitionProgress: this.committedTier === 'stationary' ? 0 : 1,
        };
      }
      // Minimum duration met — unlock settled state
      this.settledStateLocked = false;
    }

    // Determine speed tier using HYSTERESIS BANDS relative to the pending tier.
    // This prevents rapid toggling when speed fluctuates near a boundary.
    let newTier: StabilityGateState['speedTier'] = this.pendingTier;

    if (this.pendingTier === 'stationary') {
      if (avgSpeed >= TIER_HYSTERESIS.stationaryToWalking) newTier = 'walking';
    } else if (this.pendingTier === 'walking') {
      if (avgSpeed <= TIER_HYSTERESIS.walkingToStationary) newTier = 'stationary';
      else if (avgSpeed >= TIER_HYSTERESIS.walkingToFast) newTier = 'fast';
    } else {
      // fast
      if (avgSpeed <= TIER_HYSTERESIS.fastToWalking) newTier = 'walking';
    }

    // Check for tier change (compare against PENDING tier, not committed)
    if (newTier !== this.pendingTier) {
      this.pendingTier = newTier;
      this.tierEntryTime = timestamp;
      this.gatesLocked = true; // Lock until hold duration is met
    }

    const holdDuration = timestamp - this.tierEntryTime;

    // Unlock gates AND commit the pending tier after minimum hold duration,
    // BUT only if speed readings have been consistently within the target
    // tier for the entire gate window. This prevents false transitions from
    // GPS speed noise that oscillates near tier boundaries.
    //
    // ASYMMETRIC GATE: Returning to stationary (top-down) view requires a
    // much longer hold (17 s) than transitioning away from it (8 s). This
    // prevents the camera from "popping" back to the overhead view during
    // brief pauses (waiting at a crosswalk, checking your phone, etc.).
    const requiredHold = this.pendingTier === 'stationary'
      ? STABILITY_GATE_TO_STATIONARY_MS
      : STABILITY_GATE_HOLD_MS;

    if (holdDuration >= requiredHold && this.gatesLocked && this.isSpeedConsistentForTier(this.pendingTier, timestamp)) {
      this.gatesLocked = false;
      const previousTier = this.committedTier;
      this.committedTier = this.pendingTier;

      // ── CAMERA STATE MACHINE TRANSITION ──────────────────────────────
      // When tier changes, enter a transition state with interpolation
      if (previousTier !== this.committedTier) {
        const prevConfig = SPEED_TIERS[previousTier];
        const newConfig = SPEED_TIERS[this.committedTier];

        this.transitionStartTime = timestamp;
        this.transitionFromZoom = prevConfig.zoom;
        this.transitionFromPitch = prevConfig.pitch;
        this.transitionToZoom = newConfig.zoom;
        this.transitionToPitch = newConfig.pitch;

        // Determine transition direction
        const isSpeedingUp = this.getSpeedTierOrder(this.committedTier) >
          this.getSpeedTierOrder(previousTier);
        this.cameraState = isSpeedingUp ? 'ACCELERATING' : 'DECELERATING';
      }
    }

    // ── CAMERA STATE MACHINE: Process transition states ──────────────────
    let transitionProgress = 0;
    let interpolatedZoom: number;
    let interpolatedPitch: number;

    if (this.cameraState === 'ACCELERATING' || this.cameraState === 'DECELERATING') {
      const elapsed = timestamp - this.transitionStartTime;
      const rawProgress = Math.min(1, elapsed / CINEMATIC_GLIDE_DURATION_MS);

      // Heavy inertial easing curve (cubic ease-in-out with extra weight)
      // Creates a "cinematic glide" feel instead of linear interpolation
      transitionProgress = this.heavyInertialEase(rawProgress);

      interpolatedZoom = this.transitionFromZoom +
        (this.transitionToZoom - this.transitionFromZoom) * transitionProgress;
      interpolatedPitch = this.transitionFromPitch +
        (this.transitionToPitch - this.transitionFromPitch) * transitionProgress;

      // Transition complete — settle into final state
      if (rawProgress >= 1) {
        if (this.committedTier === 'stationary') {
          this.cameraState = 'STATIONARY';
        } else if (this.committedTier === 'fast') {
          this.cameraState = 'FAST';
        } else {
          this.cameraState = 'WALKING';
        }
        transitionProgress = 1;
        interpolatedZoom = this.transitionToZoom;
        interpolatedPitch = this.transitionToPitch;

        // Lock the settled state — prevent tier re-evaluation for minimum duration
        this.settledStateEntryTime = timestamp;
        this.settledStateLocked = true;
      }
    } else {
      // Settled state — use committed tier values directly
      const tierConfig = SPEED_TIERS[this.committedTier];
      interpolatedZoom = tierConfig.zoom;
      interpolatedPitch = tierConfig.pitch;
      transitionProgress = this.committedTier === 'stationary' ? 0 : 1;

      // Ensure camera state matches committed tier
      if (this.committedTier === 'stationary') {
        this.cameraState = 'STATIONARY';
      } else if (this.committedTier === 'fast') {
        this.cameraState = 'FAST';
      } else {
        this.cameraState = 'WALKING';
      }
    }

    this.lastSpeed = speed;

    return {
      zoomAllowed: !this.gatesLocked,
      pitchAllowed: !this.gatesLocked,
      speedTier: this.committedTier,
      cameraState: this.cameraState,
      recommendedZoom: interpolatedZoom,
      recommendedPitch: interpolatedPitch,
      tierHoldDuration: holdDuration,
      transitionProgress,
    };
  }

  /**
   * Get the current interpolated zoom/pitch based on real time.
   * Unlike the values cached in the last `evaluate()` return, this method
   * recomputes the cinematic glide progress using Date.now(), providing
   * frame-accurate values for camera effects that fire between GPS ticks.
   *
   * This eliminates "step-wise" zoom/pitch jumps that occurred because the
   * heading-only camera effect read stale interpolation values that were
   * only refreshed on GPS updates (every 1-5 seconds).
   */
  getCurrentInterpolatedValues(): { zoom: number; pitch: number; isTransitioning: boolean } {
    if (this.cameraState === 'ACCELERATING' || this.cameraState === 'DECELERATING') {
      const elapsed = Date.now() - this.transitionStartTime;
      const rawProgress = Math.min(1, elapsed / CINEMATIC_GLIDE_DURATION_MS);
      const easedProgress = this.heavyInertialEase(rawProgress);

      return {
        zoom: this.transitionFromZoom + (this.transitionToZoom - this.transitionFromZoom) * easedProgress,
        pitch: this.transitionFromPitch + (this.transitionToPitch - this.transitionFromPitch) * easedProgress,
        isTransitioning: rawProgress < 1,
      };
    }

    // Settled state — return committed tier values
    const tierConfig = SPEED_TIERS[this.committedTier];
    return {
      zoom: tierConfig.zoom,
      pitch: tierConfig.pitch,
      isTransitioning: false,
    };
  }

  /** Get average speed over the recent window */
  getAverageSpeed(): number {
    if (this.speedHistory.length === 0) return 0;
    const sum = this.speedHistory.reduce((acc, s) => acc + s.speed, 0);
    return sum / this.speedHistory.length;
  }

  /** Reset gates */
  reset(): void {
    this.committedTier = 'stationary';
    this.pendingTier = 'stationary';
    this.tierEntryTime = 0;
    this.lastSpeed = 0;
    this.speedHistory = [];
    this.gatesLocked = true;
    this.initialized = false;
    this.settledStateEntryTime = 0;
    this.settledStateLocked = false;
    this.cameraState = 'STATIONARY';
    this.transitionStartTime = 0;
    this.transitionFromZoom = SPEED_TIERS.stationary.zoom;
    this.transitionFromPitch = SPEED_TIERS.stationary.pitch;
    this.transitionToZoom = SPEED_TIERS.stationary.zoom;
    this.transitionToPitch = SPEED_TIERS.stationary.pitch;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ──────────────────────────────────────────────────────────────────────────

  /** Heavy inertial easing curve for cinematic camera transitions.
   *  Uses a septic (7th-power) ease-in-out that is virtually imperceptible
   *  at the onset — the first ~30% of the duration produces < 1.5% of the
   *  total change. Combined with the 4.5s glide duration, the first ~1.3s
   *  after a gate unlock are invisible, eliminating any perceived "pop". */
  private heavyInertialEase(t: number): number {
    // Septic ease-in-out (7th power) — much heavier than quintic
    if (t < 0.5) {
      return 64 * t * t * t * t * t * t * t;
    }
    const p = 2 * t - 2;
    return 0.5 * p * p * p * p * p * p * p + 1;
  }

  /** Get numeric order of speed tier for comparison */
  private getSpeedTierOrder(tier: StabilityGateState['speedTier']): number {
    switch (tier) {
      case 'stationary': return 0;
      case 'walking': return 1;
      case 'fast': return 2;
    }
  }

  /**
   * Verify that speed readings have been consistently within a tier's
   * hysteresis bounds for the entire stability gate window.
   * Requires ≥80% of readings to be in-tier, with a minimum of 4 readings
   * for statistical confidence. This prevents false camera transitions from
   * GPS speed noise that briefly crosses a tier boundary but doesn't
   * represent a real, sustained speed change.
   *
   * The consistency window matches the asymmetric gate duration: the longer
   * STABILITY_GATE_TO_STATIONARY_MS for returning to stationary, and the
   * standard STABILITY_GATE_HOLD_MS for all other transitions.
   */
  private isSpeedConsistentForTier(tier: StabilityGateState['speedTier'], timestamp: number): boolean {
    const gateWindow = tier === 'stationary'
      ? STABILITY_GATE_TO_STATIONARY_MS
      : STABILITY_GATE_HOLD_MS;
    const windowCutoff = timestamp - gateWindow;
    const gateWindowReadings = this.speedHistory.filter(s => s.timestamp > windowCutoff);

    // Need a minimum number of readings for confidence
    if (gateWindowReadings.length < 4) return false;

    let inTierCount = 0;
    for (const entry of gateWindowReadings) {
      if (this.isSpeedInTier(entry.speed, tier)) {
        inTierCount++;
      }
    }

    return inTierCount / gateWindowReadings.length >= 0.8;
  }

  /** Check whether a speed value falls within a tier's hysteresis bounds */
  private isSpeedInTier(speed: number, tier: StabilityGateState['speedTier']): boolean {
    switch (tier) {
      case 'stationary':
        return speed < TIER_HYSTERESIS.stationaryToWalking;
      case 'walking':
        return speed > TIER_HYSTERESIS.walkingToStationary &&
               speed < TIER_HYSTERESIS.walkingToFast;
      case 'fast':
        return speed > TIER_HYSTERESIS.fastToWalking;
    }
  }
}

// ============================================================================
// HEADING AVERAGER — 2-Second Directional Rolling Average
// ============================================================================

export class HeadingAverager {
  private readings: { heading: number; timestamp: number; weight: number }[] = [];

  /**
   * Add a heading reading and return the 2-second weighted circular average.
   * Properly handles the 0°/360° wraparound.
   */
  addReading(heading: number, timestamp: number = Date.now()): number {
    this.readings.push({ heading, timestamp, weight: 1 });

    // Trim readings outside the window
    const cutoff = timestamp - HEADING_AVERAGE_WINDOW_MS;
    this.readings = this.readings.filter(r => r.timestamp > cutoff);

    return this.getAverage();
  }

  /**
   * Compute the weighted circular mean of recent headings.
   * Uses vector averaging to correctly handle the 0°/360° discontinuity.
   */
  getAverage(): number {
    if (this.readings.length === 0) return 0;
    if (this.readings.length === 1) return this.readings[0].heading;

    const now = this.readings[this.readings.length - 1].timestamp;
    let sinSum = 0;
    let cosSum = 0;
    let totalWeight = 0;

    for (const reading of this.readings) {
      // Recency weight: more recent = higher weight (exponential decay)
      const age = (now - reading.timestamp) / 1000; // seconds
      const recencyWeight = Math.exp(-age * 1.5); // Half-life ~0.46s
      const weight = recencyWeight * reading.weight;

      const rad = (reading.heading * Math.PI) / 180;
      sinSum += Math.sin(rad) * weight;
      cosSum += Math.cos(rad) * weight;
      totalWeight += weight;
    }

    if (totalWeight === 0) return this.readings[this.readings.length - 1].heading;

    const avgRad = Math.atan2(sinSum / totalWeight, cosSum / totalWeight);
    return ((avgRad * 180) / Math.PI + 360) % 360;
  }

  /** Get the directional stability (0-1, where 1 = perfectly stable heading) */
  getStability(): number {
    if (this.readings.length < 2) return 1;

    const now = this.readings[this.readings.length - 1].timestamp;
    let sinSum = 0;
    let cosSum = 0;
    let totalWeight = 0;

    for (const reading of this.readings) {
      const age = (now - reading.timestamp) / 1000;
      const weight = Math.exp(-age * 1.5);
      const rad = (reading.heading * Math.PI) / 180;
      sinSum += Math.sin(rad) * weight;
      cosSum += Math.cos(rad) * weight;
      totalWeight += weight;
    }

    if (totalWeight === 0) return 1;

    // Resultant vector length: 1 = all headings aligned, 0 = completely scattered
    return Math.sqrt(
      Math.pow(sinSum / totalWeight, 2) + Math.pow(cosSum / totalWeight, 2)
    );
  }

  /** Reset the averager */
  reset(): void {
    this.readings = [];
  }
}

// ============================================================================
// ANCHOR LOGIC — Network Hand-off Position Anchoring
// ============================================================================

export class AnchorController {
  private state: AnchorState = {
    isAnchored: false,
    anchorCoordinate: null,
    reason: null,
    stableReadingCount: 0,
  };
  private lastHighAccuracyCoordinate: { latitude: number; longitude: number } | null = null;
  private lastHighAccuracyTimestamp: number = 0;
  private anchorEngageTimestamp: number = 0;
  private reports: DampeningReport[] = [];

  /**
   * Evaluate whether to anchor or release based on accuracy and network state.
   * Uses a relaxed release threshold (30m vs 20m engage) and a maximum anchor
   * duration (15s) to prevent the controller from getting permanently stuck
   * when GPS accuracy fluctuates during walking.
   */
  evaluate(
    latitude: number,
    longitude: number,
    accuracy: number,
    isNetworkTransitioning: boolean,
    timestamp: number
  ): AnchorState {
    // Track high-accuracy coordinates
    if (accuracy < 20 && !isNetworkTransitioning) {
      this.lastHighAccuracyCoordinate = { latitude, longitude };
      this.lastHighAccuracyTimestamp = timestamp;
    }

    // ========================================================================
    // ENGAGE ANCHOR: Network transition or accuracy spike detected
    // ========================================================================
    if (!this.state.isAnchored) {
      const shouldAnchor = isNetworkTransitioning ||
        (accuracy > ANCHOR_ACCURACY_THRESHOLD && this.lastHighAccuracyCoordinate);

      if (shouldAnchor && this.lastHighAccuracyCoordinate) {
        this.anchorEngageTimestamp = timestamp;
        this.state = {
          isAnchored: true,
          anchorCoordinate: { ...this.lastHighAccuracyCoordinate },
          reason: isNetworkTransitioning ? 'network_handoff' : 'accuracy_spike',
          stableReadingCount: 0,
        };
        this.addReport('anchor_engaged',
          `Position anchored at (${this.lastHighAccuracyCoordinate.latitude.toFixed(6)}, ${this.lastHighAccuracyCoordinate.longitude.toFixed(6)}) — ${this.state.reason}`);
      }
    }

    // ========================================================================
    // RELEASE ANCHOR: Stable signal confirmed OR max duration exceeded
    // ========================================================================
    if (this.state.isAnchored) {
      const anchorAge = timestamp - this.anchorEngageTimestamp;

      // Force release if anchor has been held too long (prevents stuck state)
      if (anchorAge >= ANCHOR_MAX_DURATION_MS) {
        this.addReport('anchor_released',
          `Anchor force-released after ${(anchorAge / 1000).toFixed(1)}s max duration`);
        this.state = {
          isAnchored: false,
          anchorCoordinate: null,
          reason: null,
          stableReadingCount: 0,
        };
        // Accept current position as the new baseline
        if (accuracy < ANCHOR_RELEASE_ACCURACY_THRESHOLD) {
          this.lastHighAccuracyCoordinate = { latitude, longitude };
          this.lastHighAccuracyTimestamp = timestamp;
        }
      } else if (accuracy < ANCHOR_RELEASE_ACCURACY_THRESHOLD && !isNetworkTransitioning) {
        // Use relaxed threshold (30m) for release — walking GPS typically 15-25m
        this.state.stableReadingCount++;

        if (this.state.stableReadingCount >= ANCHOR_RELEASE_COUNT) {
          this.addReport('anchor_released',
            `Anchor released after ${this.state.stableReadingCount} stable readings`);
          this.state = {
            isAnchored: false,
            anchorCoordinate: null,
            reason: null,
            stableReadingCount: 0,
          };
          // Update high-accuracy coordinate
          this.lastHighAccuracyCoordinate = { latitude, longitude };
          this.lastHighAccuracyTimestamp = timestamp;
        }
      } else {
        // Still unstable — reset counter but DON'T reset to 0 if partially stable.
        // Decrement by 1 instead to allow recovery from intermittent spikes.
        this.state.stableReadingCount = Math.max(0, this.state.stableReadingCount - 1);
      }
    }

    return { ...this.state };
  }

  /** Get the effective coordinate (anchored or pass-through) */
  getEffectiveCoordinate(
    latitude: number,
    longitude: number
  ): { latitude: number; longitude: number } {
    if (this.state.isAnchored && this.state.anchorCoordinate) {
      return { ...this.state.anchorCoordinate };
    }
    return { latitude, longitude };
  }

  /** Get and clear pending reports */
  drainReports(): DampeningReport[] {
    const reports = [...this.reports];
    this.reports = [];
    return reports;
  }

  /**
   * Force-release the anchor immediately.
   * Called when a network transition is explicitly cleared (e.g., after
   * returning from background or after clearStaleTransition). This prevents
   * the anchor from being stuck waiting for ANCHOR_RELEASE_COUNT good
   * readings when the transition is known to be over.
   *
   * Preserves lastHighAccuracyCoordinate so subsequent GPS readings are
   * correctly evaluated relative to the last known-good position.
   */
  forceRelease(): void {
    if (!this.state.isAnchored) return;

    const anchorAge = Date.now() - this.anchorEngageTimestamp;
    this.addReport('anchor_released',
      `Anchor force-released (transition cleared, was held for ${(anchorAge / 1000).toFixed(1)}s)`);

    this.state = {
      isAnchored: false,
      anchorCoordinate: null,
      reason: null,
      stableReadingCount: 0,
    };
    this.anchorEngageTimestamp = 0;
    // Keep lastHighAccuracyCoordinate and lastHighAccuracyTimestamp — still valid
  }

  /** Whether the anchor is currently engaged */
  isCurrentlyAnchored(): boolean {
    return this.state.isAnchored;
  }

  /** Reset the anchor controller */
  reset(): void {
    this.state = {
      isAnchored: false,
      anchorCoordinate: null,
      reason: null,
      stableReadingCount: 0,
    };
    this.lastHighAccuracyCoordinate = null;
    this.lastHighAccuracyTimestamp = 0;
    this.anchorEngageTimestamp = 0;
    this.reports = [];
  }

  private addReport(type: DampeningReport['type'], details: string): void {
    this.reports.push({
      type,
      timestamp: Date.now(),
      details,
      severity: 'warning',
    });
    if (this.reports.length > 10) this.reports.shift();
  }
}

// ============================================================================
// SPRING INTERPOLATION CONFIG — Cinematic Drone Camera
// ============================================================================

export const CinematicSpringConfig = {
  /** Camera following during walking — smooth, slightly lagging.
   * Duration raised from 1400ms → 2200ms for heavy, cinematic tracking. */
  followWalking: {
    stiffness: 2.5,
    damping: 8.0,
    mass: 1.8,
    /** Animation duration (ms) for native map camera */
    nativeDuration: 2200,
  },
  /** Camera following during fast movement */
  followFast: {
    stiffness: 4.0,
    damping: 8.0,
    mass: 1.2,
    nativeDuration: 1200,
  },
  /** Camera zoom/pitch transitions — heavy cinematic glide matching
   *  the formal state machine's CINEMATIC_GLIDE_DURATION_MS (4500ms).
   *  Very high mass and damping create a "camera rig on a dolly" feel. */
  zoomTransition: {
    stiffness: 0.8,
    damping: 16.0,
    mass: 3.5,
    nativeDuration: 4500,
  },
  /** Camera re-center after pan */
  recenter: {
    stiffness: 4.0,
    damping: 5.5,
    mass: 1.0,
    nativeDuration: 800,
  },
} as const;

// ============================================================================
// MAGNETIC GLIDE INTERPOLATION — 60fps Smooth Position Updates
// ============================================================================

/**
 * Adaptive lerp factor based on distance and speed.
 * - Stationary/near: gentle pull (0.06)
 * - Walking: moderate pull (0.10)
 * - Far/fast: responsive pull (0.18)
 */
export function getAdaptiveLerpFactor(
  distanceMeters: number,
  speedMps: number
): number {
  if (distanceMeters < 1 && speedMps < 0.3) return 0.06;
  if (distanceMeters < 5 && speedMps < 1.5) return 0.10;
  if (distanceMeters < 15) return 0.14;
  return 0.18;
}

/**
 * Lerp between two coordinates with adaptive factor.
 * Returns the interpolated position.
 */
export function lerpCoordinate(
  current: { latitude: number; longitude: number },
  target: { latitude: number; longitude: number },
  factor: number
): { latitude: number; longitude: number } {
  return {
    latitude: current.latitude + (target.latitude - current.latitude) * factor,
    longitude: current.longitude + (target.longitude - current.longitude) * factor,
  };
}

/**
 * Check if two coordinates are close enough to be considered "arrived"
 * (within ~0.01 meters at the equator).
 */
export function hasConverged(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
  threshold: number = 0.0000001
): boolean {
  return Math.abs(a.latitude - b.latitude) < threshold &&
         Math.abs(a.longitude - b.longitude) < threshold;
}
