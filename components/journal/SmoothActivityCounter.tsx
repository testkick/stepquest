/**
 * Smooth Activity Counter
 * Animated counter that smoothly transitions between values
 * Prevents jarring "jumps" when data syncs
 */

import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';

interface SmoothActivityCounterProps {
  value: number;
  duration?: number; // Animation duration in ms
  formatter?: (value: number) => string;
  style?: any;
}

export const SmoothActivityCounter: React.FC<SmoothActivityCounterProps> = ({
  value,
  duration = 500,
  formatter = (v) => Math.round(v).toLocaleString(),
  style,
}) => {
  // Count up in JS and format each frame. (The old version interpolated the
  // formatted string, which breaks on thousands separators: "1,905" showed as "1".)
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const from = fromRef.current;
    if (from === value) { setShown(value); return; }
    let raf = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = from + (value - from) * eased;
      fromRef.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <Text style={style}>{formatter(shown)}</Text>;
};

/**
 * Enhanced version with visual feedback for changes
 */
interface EnhancedActivityCounterProps extends SmoothActivityCounterProps {
  showDelta?: boolean;
  deltaColor?: string;
}

export const EnhancedActivityCounter: React.FC<EnhancedActivityCounterProps> = ({
  value,
  duration = 500,
  formatter = (v) => Math.round(v).toLocaleString(),
  style,
  showDelta = false,
  deltaColor = '#4CAF50',
}) => {
  const animatedValue = useRef(new Animated.Value(value)).current;
  const previousValue = useRef(value);
  const deltaOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const delta = value - previousValue.current;

    if (Math.abs(delta) > 0 && showDelta) {
      // Show delta animation
      deltaOpacity.setValue(1);
      Animated.sequence([
        Animated.delay(300),
        Animated.timing(deltaOpacity, {
          toValue: 0,
          duration: 800,
          useNativeDriver: true,
        }),
      ]).start();
    }

    // Animate to new value
    Animated.timing(animatedValue, {
      toValue: value,
      duration,
      useNativeDriver: false,
    }).start();

    previousValue.current = value;
  }, [value, duration, animatedValue, deltaOpacity, showDelta]);

  const delta = value - previousValue.current;
  const deltaText = delta > 0 ? `+${delta}` : delta.toString();

  return (
    <>
      <Text style={style}>{formatter(value)}</Text>
      {showDelta && Math.abs(delta) > 0 && (
        <Animated.Text
          style={[
            styles.delta,
            { color: deltaColor, opacity: deltaOpacity },
          ]}
        >
          {deltaText}
        </Animated.Text>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  delta: {
    position: 'absolute',
    top: -20,
    right: 0,
    fontSize: 12,
    fontWeight: '700',
  },
});
