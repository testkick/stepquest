/**
 * ============================================================================
 * 📡 NETWORK TRANSITION HANDLER – Wi-Fi / Mobile Data Resilience
 * ============================================================================
 *
 * Handles GPS coordinate discontinuities that occur during network transitions
 * (Wi-Fi → Mobile Data, Cell Tower handoffs). When the device switches networks,
 * the GPS chip may produce:
 * - Large accuracy spikes (>100m)
 * - Sudden coordinate jumps
 * - Brief null readings
 *
 * This handler provides:
 * - Transition detection via accuracy spike monitoring
 * - Coordinate buffering during transitions
 * - Graceful recovery with exponential confidence ramp-up
 * - Signal loss/recovery event emission for journal narratives
 */

import { calculateDistance } from '@/utils/locationSmoothing';

// ============================================================================
// TYPES
// ============================================================================

export interface SignalEvent {
  type: 'signal_lost' | 'signal_recovered' | 'network_transition';
  timestamp: number;
  duration?: number; // How long signal was lost (ms)
  accuracyBefore?: number;
  accuracyAfter?: number;
  distanceJump?: number; // Meters jumped during transition
}

export type SignalEventCallback = (event: SignalEvent) => void;

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Accuracy threshold that indicates a transition is occurring */
const TRANSITION_ACCURACY_THRESHOLD = 50; // meters

/** Consecutive poor readings before declaring transition */
const TRANSITION_CONFIRMATION_COUNT = 3;

/** Maximum time to buffer during transition (ms) */
const MAX_TRANSITION_BUFFER_TIME = 15_000; // 15 seconds

/** Minimum time between signal events (debounce) */
const SIGNAL_EVENT_DEBOUNCE = 5_000; // 5 seconds

/** Distance jump that indicates a ghost reading during transition */
const GHOST_JUMP_THRESHOLD = 50; // meters

/** Number of good readings needed after transition to confirm recovery */
const RECOVERY_CONFIRMATION_COUNT = 3;

// ============================================================================
// NETWORK TRANSITION HANDLER
// ============================================================================

export class NetworkTransitionHandler {
  private isInTransition: boolean = false;
  private transitionStartTime: number = 0;
  private poorReadingCount: number = 0;
  private goodReadingCount: number = 0;
  private lastGoodCoordinate: { latitude: number; longitude: number } | null = null;
  private lastGoodAccuracy: number = 0;
  private lastSignalEventTime: number = 0;
  private eventCallbacks: SignalEventCallback[] = [];

  // GPS signal state tracking
  private hasSignal: boolean = true;
  private signalLostTime: number = 0;
  private consecutiveNullReadings: number = 0;

  /**
   * Register a callback for signal events (used for journal narratives).
   */
  onSignalEvent(callback: SignalEventCallback): () => void {
    this.eventCallbacks.push(callback);
    return () => {
      this.eventCallbacks = this.eventCallbacks.filter(cb => cb !== callback);
    };
  }

  /**
   * Process a new GPS reading.
   * Returns null if the reading should be discarded (during transition),
   * or the coordinate if it should be used.
   */
  processReading(
    latitude: number,
    longitude: number,
    accuracy: number | null,
    timestamp: number
  ): { latitude: number; longitude: number; isTransitioning: boolean; confidence: number } | null {
    const currentAccuracy = accuracy ?? 0;

    // ========================================================================
    // Signal Loss Detection
    // ========================================================================
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      this.consecutiveNullReadings++;
      if (this.consecutiveNullReadings >= 3 && this.hasSignal) {
        this.hasSignal = false;
        this.signalLostTime = Date.now();
        this.emitEvent({
          type: 'signal_lost',
          timestamp: Date.now(),
        });
      }
      return null;
    }

    // Signal recovered after null readings
    if (this.consecutiveNullReadings >= 3 && !this.hasSignal) {
      this.hasSignal = true;
      const duration = Date.now() - this.signalLostTime;
      this.emitEvent({
        type: 'signal_recovered',
        timestamp: Date.now(),
        duration,
      });
    }
    this.consecutiveNullReadings = 0;

    // ========================================================================
    // Network Transition Detection
    // ========================================================================
    const isPoorAccuracy = currentAccuracy > TRANSITION_ACCURACY_THRESHOLD;

    if (isPoorAccuracy) {
      this.poorReadingCount++;
      this.goodReadingCount = 0;

      // Check for ghost jump during poor accuracy
      if (this.lastGoodCoordinate) {
        const jumpDistance = calculateDistance(
          this.lastGoodCoordinate.latitude,
          this.lastGoodCoordinate.longitude,
          latitude,
          longitude
        );

        if (jumpDistance > GHOST_JUMP_THRESHOLD) {
          // Ghost coordinate detected during transition
          if (__DEV__) {
            console.log(`📡 Ghost jump detected: ${jumpDistance.toFixed(0)}m during transition`);
          }
          return null; // Discard ghost coordinate
        }
      }

      // Enter transition state after consecutive poor readings
      if (this.poorReadingCount >= TRANSITION_CONFIRMATION_COUNT && !this.isInTransition) {
        this.isInTransition = true;
        this.transitionStartTime = Date.now();

        this.emitEvent({
          type: 'network_transition',
          timestamp: Date.now(),
          accuracyBefore: this.lastGoodAccuracy,
          accuracyAfter: currentAccuracy,
        });

        if (__DEV__) {
          console.log(`📡 Network transition detected (accuracy: ${currentAccuracy.toFixed(0)}m)`);
        }
      }

      // During transition: return buffered (last good) coordinate
      if (this.isInTransition) {
        // Safety: Don't buffer indefinitely
        if (Date.now() - this.transitionStartTime > MAX_TRANSITION_BUFFER_TIME) {
          if (__DEV__) {
            console.log('📡 Transition timeout — accepting current reading');
          }
          this.exitTransition(latitude, longitude, currentAccuracy);
          return {
            latitude,
            longitude,
            isTransitioning: false,
            confidence: 40,
          };
        }

        // Return last good coordinate (buffer)
        if (this.lastGoodCoordinate) {
          return {
            latitude: this.lastGoodCoordinate.latitude,
            longitude: this.lastGoodCoordinate.longitude,
            isTransitioning: true,
            confidence: 30,
          };
        }

        return null; // No good coordinate to buffer
      }
    } else {
      // Good reading
      this.goodReadingCount++;
      this.poorReadingCount = 0;

      // Exit transition after enough good readings
      if (this.isInTransition && this.goodReadingCount >= RECOVERY_CONFIRMATION_COUNT) {
        const transitionDuration = Date.now() - this.transitionStartTime;
        if (__DEV__) {
          console.log(`📡 Network transition recovered after ${(transitionDuration / 1000).toFixed(1)}s`);
        }

        // Check for distance jump during recovery
        const jumpDistance = this.lastGoodCoordinate
          ? calculateDistance(
              this.lastGoodCoordinate.latitude,
              this.lastGoodCoordinate.longitude,
              latitude,
              longitude
            )
          : 0;

        if (jumpDistance > GHOST_JUMP_THRESHOLD) {
          this.emitEvent({
            type: 'signal_recovered',
            timestamp: Date.now(),
            duration: transitionDuration,
            distanceJump: jumpDistance,
          });
        }

        this.exitTransition(latitude, longitude, currentAccuracy);
      }

      // Update last good coordinate
      this.lastGoodCoordinate = { latitude, longitude };
      this.lastGoodAccuracy = currentAccuracy;
    }

    // Calculate confidence based on accuracy
    let confidence = 100;
    if (currentAccuracy > 0) {
      if (currentAccuracy <= 5) confidence = 100;
      else if (currentAccuracy <= 10) confidence = 90;
      else if (currentAccuracy <= 20) confidence = 80;
      else if (currentAccuracy <= 50) confidence = 60;
      else confidence = Math.max(20, 100 - currentAccuracy);
    }

    return {
      latitude,
      longitude,
      isTransitioning: this.isInTransition,
      confidence: this.isInTransition ? Math.min(confidence, 50) : confidence,
    };
  }

  /**
   * Get current signal quality level.
   * Returns 'high', 'medium', 'low', or 'searching'.
   */
  getSignalQuality(): 'high' | 'medium' | 'low' | 'searching' {
    if (!this.hasSignal) return 'searching';
    if (this.isInTransition) return 'low';
    if (this.lastGoodAccuracy <= 10) return 'high';
    if (this.lastGoodAccuracy <= 30) return 'medium';
    return 'low';
  }

  /**
   * Whether we're currently in a network transition.
   */
  isTransitioning(): boolean {
    return this.isInTransition;
  }

  /**
   * Whether we have GPS signal.
   */
  hasGPSSignal(): boolean {
    return this.hasSignal;
  }

  /**
   * Get the current GPS accuracy.
   */
  getCurrentAccuracy(): number {
    return this.lastGoodAccuracy;
  }

  /**
   * Clear a stale network transition without fully resetting the handler.
   * Called when the app returns from background and the transition state
   * may be outdated (e.g., the network switch completed while backgrounded).
   * Preserves the last good coordinate so fresh readings are correctly
   * evaluated relative to the last known position.
   *
   * @returns true if a stale transition was actually cleared, false if
   *          there was no active transition (idempotent / safe to call multiple times).
   */
  clearStaleTransition(): boolean {
    if (!this.isInTransition) return false;

    const staleDuration = Date.now() - this.transitionStartTime;

    if (__DEV__) {
      console.log(`📡 Clearing stale transition (was active for ${(staleDuration / 1000).toFixed(1)}s)`);
    }

    this.isInTransition = false;
    this.transitionStartTime = 0;
    this.poorReadingCount = 0;
    this.goodReadingCount = 0;
    // Keep lastGoodCoordinate and lastGoodAccuracy — still valid reference points
    // Reset null reading counter since we're resuming fresh
    this.consecutiveNullReadings = 0;

    // Emit a recovery event so listeners (e.g., journal system) can react
    // to the transition being resolved.
    this.emitEvent({
      type: 'signal_recovered',
      timestamp: Date.now(),
      duration: staleDuration,
    });

    // Restore signal state in case it was lost during transition
    if (!this.hasSignal) {
      this.hasSignal = true;
      this.signalLostTime = 0;
    }

    return true;
  }

  /**
   * Reset the handler (e.g., on mission start).
   */
  reset(): void {
    this.isInTransition = false;
    this.transitionStartTime = 0;
    this.poorReadingCount = 0;
    this.goodReadingCount = 0;
    this.lastGoodCoordinate = null;
    this.lastGoodAccuracy = 0;
    this.hasSignal = true;
    this.signalLostTime = 0;
    this.consecutiveNullReadings = 0;
  }

  // ========================================================================
  // PRIVATE HELPERS
  // ========================================================================

  private exitTransition(lat: number, lon: number, accuracy: number): void {
    this.isInTransition = false;
    this.poorReadingCount = 0;
    this.lastGoodCoordinate = { latitude: lat, longitude: lon };
    this.lastGoodAccuracy = accuracy;
  }

  private emitEvent(event: SignalEvent): void {
    const now = Date.now();
    if (now - this.lastSignalEventTime < SIGNAL_EVENT_DEBOUNCE) {
      return; // Debounce
    }
    this.lastSignalEventTime = now;

    for (const callback of this.eventCallbacks) {
      try {
        callback(event);
      } catch (error) {
        console.error('Signal event callback error:', error);
      }
    }
  }
}

/** Singleton for the active tracking session */
export const networkTransitionHandler = new NetworkTransitionHandler();
