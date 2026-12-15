/**
 * Performance Monitor
 * Tracks and logs performance metrics for animations and transitions
 */

import { logger } from './logger';

/**
 * Performance thresholds (milliseconds)
 */
const THRESHOLDS = {
  /** 60fps target = 16.67ms per frame */
  frame60fps: 16.67,
  /** 30fps threshold = 33.33ms per frame */
  frame30fps: 33.33,
  /** Fast operation (< 100ms) */
  fast: 100,
  /** Moderate operation (< 300ms) */
  moderate: 300,
  /** Slow operation (> 300ms) */
  slow: 300,
} as const;

/**
 * Performance timer for measuring operation duration
 */
export class PerformanceTimer {
  private startTime: number;
  private endTime: number | null = null;
  private label: string;

  constructor(label: string) {
    this.label = label;
    this.startTime = performance.now();
    if (__DEV__) {
      logger.debug(`⏱️ PERF: Starting timer for "${label}"`);
    }
  }

  /**
   * Stop the timer and log the duration
   */
  stop(): number {
    this.endTime = performance.now();
    const duration = this.endTime - this.startTime;

    if (__DEV__) {
      logger.debug(`⏱️ PERF: "${this.label}" completed in ${duration.toFixed(2)}ms`);

      // Warn if operation was slow
      if (duration > THRESHOLDS.slow) {
        logger.warn(
          `SLOW OPERATION: "${this.label}" took ${duration.toFixed(2)}ms (threshold: ${THRESHOLDS.slow}ms)`
        );
      }
    }

    return duration;
  }

  /**
   * Get current duration without stopping the timer
   */
  peek(): number {
    return performance.now() - this.startTime;
  }
}

/**
 * Track frame rate for animations
 */
export class FrameRateMonitor {
  private frameTimestamps: number[] = [];
  private readonly maxSamples: number = 60; // Track last 60 frames
  private isMonitoring: boolean = false;
  private rafId: number | null = null;

  /**
   * Start monitoring frame rate
   */
  start(): void {
    if (this.isMonitoring) return;

    this.isMonitoring = true;
    this.frameTimestamps = [];
    this.track();

    if (__DEV__) {
      logger.debug('📊 Frame rate monitoring started');
    }
  }

  /**
   * Stop monitoring and log results
   */
  stop(): void {
    if (!this.isMonitoring) return;

    this.isMonitoring = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const avgFps = this.getAverageFps();
    if (__DEV__) {
      logger.debug(`📊 Frame rate monitoring stopped. Average FPS: ${avgFps.toFixed(2)}`);

      if (avgFps < 30) {
        logger.warn(`LOW FPS: Average ${avgFps.toFixed(2)} fps (target: 60 fps)`);
      }
    }
  }

  /**
   * Track frame timestamps
   */
  private track = (): void => {
    if (!this.isMonitoring) return;

    this.frameTimestamps.push(performance.now());

    // Keep only the most recent samples
    if (this.frameTimestamps.length > this.maxSamples) {
      this.frameTimestamps.shift();
    }

    this.rafId = requestAnimationFrame(this.track);
  };

  /**
   * Calculate average FPS from recent frames
   */
  getAverageFps(): number {
    if (this.frameTimestamps.length < 2) return 0;

    const duration = this.frameTimestamps[this.frameTimestamps.length - 1] - this.frameTimestamps[0];
    const frameCount = this.frameTimestamps.length - 1;

    return (frameCount / duration) * 1000;
  }

  /**
   * Get current instantaneous FPS
   */
  getCurrentFps(): number {
    if (this.frameTimestamps.length < 2) return 0;

    const lastTwo = this.frameTimestamps.slice(-2);
    const frameDuration = lastTwo[1] - lastTwo[0];

    return 1000 / frameDuration;
  }
}

/**
 * Quick performance measurement utility
 */
export async function measureAsync<T>(
  label: string,
  operation: () => Promise<T>
): Promise<T> {
  const timer = new PerformanceTimer(label);
  try {
    const result = await operation();
    timer.stop();
    return result;
  } catch (error) {
    timer.stop();
    throw error;
  }
}

/**
 * Measure synchronous operations
 */
export function measureSync<T>(
  label: string,
  operation: () => T
): T {
  const timer = new PerformanceTimer(label);
  try {
    const result = operation();
    timer.stop();
    return result;
  } catch (error) {
    timer.stop();
    throw error;
  }
}

/**
 * Check if device is running smoothly
 */
export function isPerformant(): boolean {
  // In production, always assume performant to avoid overhead
  if (!__DEV__) return true;

  // In development, could check various metrics
  // For now, just return true - extend as needed
  return true;
}
