/**
 * ============================================================================
 * 🎬 2-FRAME SETTLEMENT BUFFER HOOK
 * ============================================================================
 *
 * Delays visibility by exactly 2 animation frames during transitions.
 * This allows the native bridge to 'settle' on new coordinates before
 * the user sees the marker, preventing momentary (0,0) flashes.
 *
 * Use this hook whenever:
 * - Transitioning between quests (carousel swiping)
 * - Entering/exiting scanning mode
 * - Mounting markers after coordinate changes
 */

import { useState, useEffect, useRef } from 'react';

export interface SettlementBufferOptions {
  /** Trigger value - when this changes, buffer resets */
  trigger: any;
  /** Whether the buffer should be active */
  enabled: boolean;
  /** Additional delay in ms after settlement (optional) */
  additionalDelay?: number;
}

export interface SettlementBufferResult {
  /** Whether rendering should be allowed */
  isSettled: boolean;
  /** Current frame count */
  frameCount: number;
  /** Reset the buffer manually */
  reset: () => void;
}

const FRAMES_TO_SETTLE = 2;

/**
 * Hook that provides a 2-frame settlement buffer
 *
 * @example
 * const { isSettled } = useSettlementBuffer({
 *   trigger: activeMissionId,
 *   enabled: isTransitioning,
 * });
 *
 * if (!isSettled) return null; // Don't render during settlement
 */
export const useSettlementBuffer = (
  options: SettlementBufferOptions
): SettlementBufferResult => {
  const { trigger, enabled, additionalDelay = 0 } = options;

  const [isSettled, setIsSettled] = useState(!enabled);
  const [frameCount, setFrameCount] = useState(0);
  const rafIdRef = useRef<number[]>([]);
  const timeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = () => {
    setIsSettled(false);
    setFrameCount(0);
  };

  useEffect(() => {
    // If buffer is disabled, immediately settle
    if (!enabled) {
      setIsSettled(true);
      setFrameCount(FRAMES_TO_SETTLE);
      return;
    }

    // Clear any existing animation frames and timeouts
    rafIdRef.current.forEach(id => cancelAnimationFrame(id));
    rafIdRef.current = [];
    if (timeoutIdRef.current) {
      clearTimeout(timeoutIdRef.current);
      timeoutIdRef.current = null;
    }

    setIsSettled(false);
    setFrameCount(0);

    if (__DEV__) {
      console.log('🎬 SETTLEMENT BUFFER: Starting 2-frame delay...');
    }

    // ========================================================================
    // CROSS-PLATFORM FRAME SETTLEMENT
    // ========================================================================
    // Using requestAnimationFrame for both iOS and Android ensures consistent
    // behavior. The native bridge needs at least 2 frames to settle coordinates.

    // Frame 1: Native bridge begins coordinate handshake
    const raf1 = requestAnimationFrame(() => {
      setFrameCount(1);
      if (__DEV__) {
        console.log('🎬 SETTLEMENT BUFFER: Frame 1/2 complete');
      }

      // Frame 2: Native bridge completes coordinate commitment
      const raf2 = requestAnimationFrame(() => {
        setFrameCount(2);
        if (__DEV__) {
          console.log('🎬 SETTLEMENT BUFFER: Frame 2/2 complete');
        }

        // If additional delay is specified, wait before settling
        // This is useful for more complex transitions (e.g., carousel + camera moves)
        if (additionalDelay > 0) {
          if (__DEV__) {
            console.log(`🎬 SETTLEMENT BUFFER: Additional ${additionalDelay}ms delay...`);
          }
          timeoutIdRef.current = setTimeout(() => {
            setIsSettled(true);
            if (__DEV__) {
              console.log('✅ SETTLEMENT BUFFER: Settled after additional delay');
            }
          }, additionalDelay);
        } else {
          // Immediate settlement after 2 frames - this is the most common path
          setIsSettled(true);
          if (__DEV__) {
            console.log('✅ SETTLEMENT BUFFER: Settled');
          }
        }
      });
      rafIdRef.current.push(raf2);
    });
    rafIdRef.current.push(raf1);

    // Cleanup: Cancel all pending frame requests and timeouts
    return () => {
      rafIdRef.current.forEach(id => cancelAnimationFrame(id));
      rafIdRef.current = [];
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
        timeoutIdRef.current = null;
      }
    };
  }, [trigger, enabled, additionalDelay]);

  return {
    isSettled,
    frameCount,
    reset,
  };
};

/**
 * Simplified version for common use cases
 */
export const useTransitionSettlement = (isTransitioning: boolean): boolean => {
  const { isSettled } = useSettlementBuffer({
    trigger: isTransitioning,
    enabled: isTransitioning,
  });
  return isSettled;
};
