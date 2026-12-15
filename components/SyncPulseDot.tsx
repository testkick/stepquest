/**
 * Pulsing Gold Sync Dot — Live Sync Visualization
 *
 * A premium, animated gold dot that provides real-time visual feedback
 * for cloud sync operations. Tied directly to the SyncEngine's background
 * operations, it shows:
 *
 * - IDLE: Subtle, low-opacity dot (data is synced)
 * - SYNCING: Pulsing gold glow with expanding ring (handshake in progress)
 * - SUCCESS: Bright gold flash with checkmark burst (data confirmed secure)
 * - OFFLINE: Dim amber with no pulse (no connectivity)
 * - ERROR: Brief red flash (sync failed, will retry)
 *
 * Gives the user confidence that their progress is being recorded.
 */

import React, { useEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, Animated, Platform } from 'react-native';

export type SyncDotStatus = 'idle' | 'syncing' | 'success' | 'error' | 'offline';

interface SyncPulseDotProps {
  /** Whether the dot is actively syncing */
  active: boolean;
  /** Current sync status for enhanced visualization */
  status?: SyncDotStatus;
  /** Whether a success flash should show */
  isSuccessFlash?: boolean;
  /** Dot size in pixels */
  size?: number;
  /** Primary color (gold) */
  color?: string;
  /** Success color (bright gold) */
  successColor?: string;
  /** Error color */
  errorColor?: string;
  /** Offline color */
  offlineColor?: string;
}

export const SyncPulseDot: React.FC<SyncPulseDotProps> = ({
  active,
  status = 'idle',
  isSuccessFlash = false,
  size = 8,
  color = '#D4A547',
  successColor = '#FFD700',
  errorColor = '#FF6B6B',
  offlineColor = '#A0845C',
}) => {
  const pulseScale = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(1)).current;
  const outerScale = useRef(new Animated.Value(1)).current;
  const outerOpacity = useRef(new Animated.Value(0)).current;
  const flashScale = useRef(new Animated.Value(0)).current;
  const flashOpacity = useRef(new Animated.Value(0)).current;

  // Active pulse animation
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const outerAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  // Determine effective color based on status
  const getEffectiveColor = useCallback((): string => {
    if (isSuccessFlash || status === 'success') return successColor;
    if (status === 'error') return errorColor;
    if (status === 'offline') return offlineColor;
    return color;
  }, [status, isSuccessFlash, color, successColor, errorColor, offlineColor]);

  // Success flash animation
  useEffect(() => {
    if (isSuccessFlash) {
      // Burst animation: scale up + fade out for the success ring
      Animated.sequence([
        Animated.parallel([
          Animated.spring(flashScale, {
            toValue: 3.5,
            tension: 40,
            friction: 6,
            useNativeDriver: true,
          }),
          Animated.timing(flashOpacity, {
            toValue: 0.8,
            duration: 150,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(flashOpacity, {
          toValue: 0,
          duration: 800,
          useNativeDriver: true,
        }),
      ]).start(() => {
        flashScale.setValue(0);
      });

      // Brief bright pulse on the dot itself
      Animated.sequence([
        Animated.timing(pulseScale, {
          toValue: 1.6,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(pulseScale, {
          toValue: 1,
          tension: 60,
          friction: 4,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isSuccessFlash, flashScale, flashOpacity, pulseScale]);

  // Main pulse animation
  useEffect(() => {
    if (active || status === 'syncing') {
      // Inner dot pulse
      activeAnimRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseScale, {
            toValue: 1.3,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseScale, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      );

      // Outer ring pulse
      outerAnimRef.current = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(outerScale, {
              toValue: 2.5,
              duration: 1500,
              useNativeDriver: true,
            }),
            Animated.timing(outerOpacity, {
              toValue: 0,
              duration: 1500,
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(outerScale, {
              toValue: 1,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(outerOpacity, {
              toValue: 0.5,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ])
      );

      activeAnimRef.current.start();
      outerAnimRef.current.start();

      return () => {
        activeAnimRef.current?.stop();
        outerAnimRef.current?.stop();
      };
    } else if (status === 'offline') {
      // Slow, very subtle pulse for offline state
      activeAnimRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseOpacity, {
            toValue: 0.2,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseOpacity, {
            toValue: 0.5,
            duration: 2000,
            useNativeDriver: true,
          }),
        ])
      );
      activeAnimRef.current.start();
      pulseScale.setValue(1);
      outerOpacity.setValue(0);

      return () => {
        activeAnimRef.current?.stop();
      };
    } else {
      // Idle state
      pulseScale.setValue(1);
      pulseOpacity.setValue(0.5);
      outerOpacity.setValue(0);
    }
  }, [active, status, pulseScale, pulseOpacity, outerScale, outerOpacity]);

  const half = size / 2;
  const effectiveColor = getEffectiveColor();
  const isActive = active || status === 'syncing';

  return (
    <View style={[styles.container, { width: size * 3, height: size * 3 }]}>
      {/* Success flash burst ring */}
      <Animated.View
        style={[
          styles.flashRing,
          {
            width: size,
            height: size,
            borderRadius: half,
            borderColor: successColor,
            opacity: flashOpacity,
            transform: [{ scale: flashScale }],
          },
        ]}
      />

      {/* Outer pulse ring */}
      <Animated.View
        style={[
          styles.outerRing,
          {
            width: size,
            height: size,
            borderRadius: half,
            borderColor: effectiveColor,
            opacity: outerOpacity,
            transform: [{ scale: outerScale }],
          },
        ]}
      />

      {/* Inner dot */}
      <Animated.View
        style={[
          styles.dot,
          {
            width: size,
            height: size,
            borderRadius: half,
            backgroundColor: effectiveColor,
            opacity: isActive ? pulseOpacity : (status === 'offline' ? pulseOpacity : 0.5),
            transform: [{ scale: pulseScale }],
            ...Platform.select({
              ios: {
                shadowColor: effectiveColor,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: isActive || isSuccessFlash ? 0.8 : 0,
                shadowRadius: isSuccessFlash ? 10 : 6,
              },
              android: {
                elevation: isActive || isSuccessFlash ? 4 : 0,
              },
            }),
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  outerRing: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  flashRing: {
    position: 'absolute',
    borderWidth: 2,
  },
  dot: {},
});

export default SyncPulseDot;
