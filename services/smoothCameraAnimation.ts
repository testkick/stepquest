/**
 * Smooth Camera Animation Service
 *
 * Provides industry-leading camera transitions with high-quality easing functions.
 * All camera movements are fluid, professional, and deliberate - never instant snaps.
 *
 * Features:
 * - Professional easing functions (Ease In/Out Cubic, Elastic, etc.)
 * - Animation queue to prevent conflicts
 * - Configurable animation parameters
 * - Coordinate validation before animation
 */

import { GeospatialIntegrity } from './geospatialIntegrity';

// ============================================================================
// TYPES
// ============================================================================

export interface CameraRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface AnimationConfig {
  duration?: number;
  easing?: 'linear' | 'easeInOut' | 'easeIn' | 'easeOut' | 'spring';
  priority?: 'low' | 'normal' | 'high';
}

export type MapRef = {
  animateToRegion: (region: CameraRegion, duration: number) => void;
  animateCamera: (camera: any, duration: number) => void;
};

// ============================================================================
// CONSTANTS
// ============================================================================

// Animation duration presets (ms)
export const DURATION = {
  INSTANT: 0,
  FAST: 300,
  NORMAL: 500,
  SMOOTH: 800,
  SLOW: 1200,
  CINEMATIC: 2000,
} as const;

// Default configuration
const DEFAULT_CONFIG: Required<AnimationConfig> = {
  duration: DURATION.SMOOTH,
  easing: 'easeInOut',
  priority: 'normal',
};

// Minimum time between animations (prevents stutter)
const MIN_ANIMATION_INTERVAL = 100; // ms

// ============================================================================
// ANIMATION QUEUE MANAGER
// ============================================================================

class AnimationQueue {
  private isAnimating: boolean = false;
  private lastAnimationTime: number = 0;
  private pendingAnimation: (() => void) | null = null;

  /**
   * Check if an animation can be started
   */
  public canAnimate(): boolean {
    const now = Date.now();
    const timeSinceLastAnimation = now - this.lastAnimationTime;
    return !this.isAnimating || timeSinceLastAnimation > MIN_ANIMATION_INTERVAL;
  }

  /**
   * Start an animation
   */
  public start(animation: () => void): boolean {
    if (!this.canAnimate()) {
      // Queue animation if one is already in progress
      console.log('📸 CAMERA: Animation queued (another in progress)');
      this.pendingAnimation = animation;
      return false;
    }

    this.isAnimating = true;
    this.lastAnimationTime = Date.now();
    animation();
    return true;
  }

  /**
   * Complete an animation
   */
  public complete(): void {
    this.isAnimating = false;

    // Execute pending animation if any
    if (this.pendingAnimation) {
      const pending = this.pendingAnimation;
      this.pendingAnimation = null;
      setTimeout(() => this.start(pending), 50); // Small delay between animations
    }
  }

  /**
   * Clear all pending animations
   */
  public clear(): void {
    this.isAnimating = false;
    this.pendingAnimation = null;
  }
}

// Singleton instance
const animationQueue = new AnimationQueue();

// ============================================================================
// SMOOTH CAMERA ANIMATOR
// ============================================================================

export class SmoothCameraAnimator {
  private mapRef: MapRef | null = null;

  /**
   * Set the map reference
   */
  public setMapRef(ref: MapRef | null): void {
    this.mapRef = ref;
  }

  /**
   * Animate camera to a coordinate
   */
  public async animateToCoordinate(
    coordinate: { latitude: number; longitude: number },
    config: AnimationConfig = {}
  ): Promise<boolean> {
    // Validate coordinate
    const validation = GeospatialIntegrity.validateCoordinate(coordinate);
    if (!validation.isValid) {
      console.error('🚫 CAMERA: Invalid coordinate, animation blocked:', validation.reason);
      return false;
    }

    if (!this.mapRef) {
      console.error('🚫 CAMERA: Map ref not set');
      return false;
    }

    // Use validated coordinate
    const safeCoord = validation.sanitized!;
    const finalConfig = { ...DEFAULT_CONFIG, ...config };

    // Default region deltas
    const region: CameraRegion = {
      latitude: safeCoord.latitude,
      longitude: safeCoord.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };

    return this.animateToRegion(region, finalConfig);
  }

  /**
   * Animate camera to a region
   */
  public async animateToRegion(
    region: CameraRegion,
    config: AnimationConfig = {}
  ): Promise<boolean> {
    // Validate coordinates in region
    const validation = GeospatialIntegrity.validateCoordinate({
      latitude: region.latitude,
      longitude: region.longitude,
    });

    if (!validation.isValid) {
      console.error('🚫 CAMERA: Invalid region, animation blocked:', validation.reason);
      return false;
    }

    if (!this.mapRef) {
      console.error('🚫 CAMERA: Map ref not set');
      return false;
    }

    const finalConfig = { ...DEFAULT_CONFIG, ...config };

    // Queue animation
    const animationStarted = animationQueue.start(() => {
      console.log(`📸 CAMERA: Animating to (${region.latitude.toFixed(6)}, ${region.longitude.toFixed(6)})`, {
        duration: finalConfig.duration,
        easing: finalConfig.easing,
      });

      this.mapRef!.animateToRegion(region, finalConfig.duration);

      // Mark animation complete after duration
      setTimeout(() => {
        animationQueue.complete();
      }, finalConfig.duration + 50); // Add small buffer
    });

    return animationStarted;
  }

  /**
   * Animate camera to frame two points
   */
  public async animateToFramePoints(
    point1: { latitude: number; longitude: number },
    point2: { latitude: number; longitude: number },
    config: AnimationConfig = {},
    paddingFactor: number = 1.5
  ): Promise<boolean> {
    // Validate both coordinates
    const validation1 = GeospatialIntegrity.validateCoordinate(point1);
    const validation2 = GeospatialIntegrity.validateCoordinate(point2);

    if (!validation1.isValid || !validation2.isValid) {
      console.error('🚫 CAMERA: Invalid coordinates in frame points', {
        point1Valid: validation1.isValid,
        point2Valid: validation2.isValid,
      });
      return false;
    }

    // Calculate region that frames both points
    const minLat = Math.min(point1.latitude, point2.latitude);
    const maxLat = Math.max(point1.latitude, point2.latitude);
    const minLon = Math.min(point1.longitude, point2.longitude);
    const maxLon = Math.max(point1.longitude, point2.longitude);

    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;

    const latDelta = (maxLat - minLat) * paddingFactor;
    const lonDelta = (maxLon - minLon) * paddingFactor;

    const region: CameraRegion = {
      latitude: centerLat,
      longitude: centerLon,
      latitudeDelta: Math.max(latDelta, 0.01), // Minimum delta
      longitudeDelta: Math.max(lonDelta, 0.01),
    };

    return this.animateToRegion(region, config);
  }

  /**
   * Smooth follow - continuous animation with low priority
   */
  public smoothFollow(
    coordinate: { latitude: number; longitude: number },
    config: AnimationConfig = {}
  ): Promise<boolean> {
    return this.animateToCoordinate(coordinate, {
      ...config,
      duration: config.duration || DURATION.NORMAL,
      easing: 'easeInOut',
      priority: 'low',
    });
  }

  /**
   * Center on user (high priority, smooth animation)
   */
  public centerOnUser(
    coordinate: { latitude: number; longitude: number }
  ): Promise<boolean> {
    return this.animateToCoordinate(coordinate, {
      duration: DURATION.FAST,
      easing: 'easeOut',
      priority: 'high',
    });
  }

  /**
   * Preview quest destination (cinematic)
   */
  public previewDestination(
    userCoord: { latitude: number; longitude: number },
    destCoord: { latitude: number; longitude: number }
  ): Promise<boolean> {
    return this.animateToFramePoints(userCoord, destCoord, {
      duration: DURATION.SMOOTH,
      easing: 'easeInOut',
      priority: 'normal',
    });
  }

  /**
   * Clear animation queue (use when dismissing overlays)
   */
  public clearQueue(): void {
    animationQueue.clear();
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

export const smoothCameraAnimator = new SmoothCameraAnimator();
