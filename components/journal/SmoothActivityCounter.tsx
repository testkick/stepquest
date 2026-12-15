/**
 * Smooth Activity Counter
 * Animated counter that smoothly transitions between values
 * Prevents jarring "jumps" when data syncs
 */

import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';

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
  const animatedValue = useRef(new Animated.Value(value)).current;
  const displayValue = useRef(value);

  useEffect(() => {
    // Animate to new value
    Animated.timing(animatedValue, {
      toValue: value,
      duration,
      useNativeDriver: false, // We need to use the value in JS
    }).start();
  }, [value, duration, animatedValue]);

  // Set up listener to update display value
  useEffect(() => {
    const listenerId = animatedValue.addListener(({ value: newValue }) => {
      displayValue.current = newValue;
    });

    return () => {
      animatedValue.removeListener(listenerId);
    };
  }, [animatedValue]);

  return (
    <Animated.Text style={style}>
      {animatedValue.interpolate({
        inputRange: [0, value || 1],
        outputRange: ['0', formatter(value)],
      })}
    </Animated.Text>
  );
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
      <Animated.Text style={style}>
        {animatedValue.interpolate({
          inputRange: [0, value || 1],
          outputRange: ['0', formatter(value)],
        })}
      </Animated.Text>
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
